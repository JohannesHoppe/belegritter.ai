import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadModels } from '../src/documents/ocr/loadModels.ts';
import type { KeyStep, Terms } from '../src/lexware/createKey.ts';
import { LexwareError, Stopped } from '../src/lexware/publicApi.ts';
import { askForFolder, fileStore, shellStore, type FromShell, type Shell, type ToShell } from '../src/server/accessStore.ts';
import { Connection, type Access } from '../src/server/connection.ts';
import { Refused } from '../src/server/workbench.ts';

function setUp({ stored, fail, owner, write = async () => {} }: { stored?: Access; owner?: string; fail?: (key: string) => Error | undefined; write?: () => Promise<void> } = {}) {
  let saved = stored, key = '', starts = 0;
  const practice: string[] = [], window = { report: (_: KeyStep, _terms?: Terms) => {}, agreed: (_: Terms): boolean => false, created: (_: string) => {}, closed: (_: Error) => {} };
  const owned = { owner, own(id: string) { this.owner ??= id; } };
  const problem = { of: fail ?? (() => undefined) };
  const connection = new Connection(
    { read: async () => saved, write: async (access) => { await write(); saved = access; } },
    {
      useKey: (k) => { key = k; },
      get: async <T>() => {
        const error = problem.of(key);
        if (error) throw error;
        return { organizationId: key.startsWith('fremd') ? 'anderer' : 'eigener' } as T;
      },
    },
    async () => {
      const error = problem.of(key);
      if (error) throw error;
      starts++;
    },
    { begin: async () => { practice.push('auf'); }, end: async () => { practice.push('zu'); } },
    owned,
    { create: (report, agreed) => new Promise((resolve, reject) => { window.report = report; window.agreed = agreed; window.created = resolve; window.closed = reject; }), stop: () => { window.closed(new Stopped()); } },
  );
  return { connection, owned, practice, problem, window, saved: () => saved, starts: () => starts };
}
const refusal = (pattern: RegExp) => (error: unknown) => error instanceof Refused && pattern.test(error.message);

test('erster Start: ohne Schlüssel fragt er, mit einem gültigen merkt er ihn sich', async () => {
  const { connection, saved, starts } = setUp();
  assert.deepEqual(await connection.open(), { state: 'missing' });
  assert.equal(connection.ready, false);
  assert.deepEqual(await connection.open('neu'), { state: 'ready' });
  assert.deepEqual([saved(), starts()], [{ key: 'neu', organizationId: 'eigener' }, 1]);
  await assert.rejects(connection.open('noch-einer'), refusal(/schon mit Lexware verbunden/));
});

test('die Daten gehören zu einem Betrieb, auch wenn kein Schlüssel gespeichert ist', async () => {
  const first = setUp();
  await first.connection.open('neu');
  assert.equal(first.owned.owner, 'eigener');
  const other = setUp({ owner: 'eigener' });
  await assert.rejects(other.connection.open('fremd'), refusal(/anderen Betrieb/));
  assert.deepEqual([other.starts(), other.saved()], [0, undefined]);
  const file = setUp({ owner: 'eigener', stored: { key: 'fremd', organizationId: '' } });
  assert.match((await file.connection.open()).message!, /anderen Betrieb/);
  assert.equal(file.starts(), 0);
  const failed = setUp({ fail: () => new TypeError('fetch failed') });
  await assert.rejects(failed.connection.open('neu'), refusal(/erreiche Lexware gerade nicht/));
  assert.equal(failed.owned.owner, undefined, 'erst eine gelungene Verbindung legt den Betrieb fest');
});

test('ohne Schlüsseldatei gibt es noch keinen Schlüssel', async () => {
  assert.equal(await fileStore().read(), undefined);
  assert.equal(await fileStore(join(tmpdir(), 'belegritter-gibt-es-nicht')).read(), undefined);
});

test('Übungsbetrieb: ohne Schlüssel hinein und zurück, verbunden nicht', async () => {
  const { connection, practice, saved, starts } = setUp();
  await connection.open();
  const before = connection.left;
  assert.deepEqual(await connection.practise(true), { state: 'ready', practice: true });
  await assert.rejects(connection.open('neu'), refusal(/Übungsbetrieb/));
  assert.deepEqual([connection.left === before, before.aborted], [true, false], 'solange er im selben Betrieb bleibt, endet nichts');
  assert.deepEqual(await connection.practise(false), { state: 'missing' });
  assert.deepEqual([before.aborted, connection.left.aborted], [true, false]);
  assert.deepEqual([practice, saved(), starts()], [['auf', 'zu'], undefined, 0]);
  await connection.open('neu');
  await assert.rejects(connection.practise(true), refusal(/schon mit Lexware verbunden/));
});

test('ein falscher oder zu schwacher Schlüssel wird nicht gespeichert', async () => {
  for (const [status, words] of [[401, /kennt diesen Schlüssel nicht/], [403, /fehlen Berechtigungen/]] as const) {
    const { connection, saved } = setUp({ fail: () => new LexwareError('nein', status) });
    await assert.rejects(connection.open('falsch'), refusal(words));
    assert.deepEqual([saved(), connection.ready], [undefined, false]);
  }
});

test('ohne Internet bleibt der gespeicherte Schlüssel, und ein neuer Versuch genügt', async () => {
  const stored = { key: 'alt', organizationId: 'eigener' };
  const { connection, problem, saved } = setUp({ stored, fail: () => new TypeError('fetch failed') });
  const first = await connection.open();
  assert.equal(first.state, 'failed');
  assert.match(first.message!, /Internetverbindung/);
  problem.of = () => undefined;
  assert.deepEqual([await connection.open(), saved()], [{ state: 'ready' }, stored]);
});

test('ist Lexware gestört, bleibt der gespeicherte Schlüssel, und niemand muss einen neuen eingeben', async () => {
  const stored = { key: 'alt', organizationId: 'eigener' };
  for (const status of [404, 429, 500, 503]) {
    const { connection, problem, saved } = setUp({ stored, fail: () => new LexwareError('nein', status) });
    const { state, message } = await connection.open();
    assert.equal(state, 'failed', String(status));
    assert.match(message!, /in ein paar Minuten noch einmal/);
    problem.of = () => undefined;
    assert.deepEqual([await connection.open(), saved()], [{ state: 'ready' }, stored]);
  }
});

test('ein abgelaufener Schlüssel führt zur Eingabe eines neuen', async () => {
  const { connection } = setUp({ stored: { key: 'alt', organizationId: 'eigener' }, fail: (key) => key === 'alt' ? new LexwareError('nein', 401) : undefined });
  assert.equal((await connection.open()).state, 'missing');
  assert.equal((await connection.open('neu')).state, 'ready');
});

test('ein zweiter Betrieb kommt nicht in dieselben Bücher', async () => {
  const { connection, saved, starts } = setUp({ stored: { key: 'alt', organizationId: 'eigener' }, fail: (key) => key === 'alt' ? new TypeError('fetch failed') : undefined });
  await connection.open();
  await assert.rejects(connection.open('fremd'), refusal(/anderen Betrieb/));
  assert.deepEqual([saved()!.key, starts()], ['alt', 0]);
});

test('lässt sich der Schlüssel nicht sicher ablegen, arbeitet er weiter und sagt es', async () => {
  const { connection, saved } = setUp({ write: () => Promise.reject(new Error('Kein sicherer Speicher.')) });
  assert.deepEqual(await connection.open('neu'), { state: 'ready', message: 'Kein sicherer Speicher.' });
  assert.equal(saved(), undefined);
});

test('der Server fragt die Hülle nach dem Schlüssel und reicht deren Fehler weiter', async () => {
  const listeners = new Set<(event: { data: FromShell }) => void>();
  const answers = [{ access: { key: 'k', organizationId: 'o' } }, {}, { problem: 'Nicht lesbar.' }];
  const asked: ToShell[] = [];
  const shell: Shell = {
    on: (_event, listener) => { listeners.add(listener); }, off: (_event, listener) => { listeners.delete(listener); },
    postMessage: (message) => {
      asked.push(message);
      assert.ok('access' in message);
      const answer = { ...answers[asked.length - 1]!, id: message.id };
      setImmediate(() => { for (const listener of [...listeners]) { listener({ data: 'end' }); listener({ data: answer }); } });
    },
  };
  const store = shellStore(shell);
  assert.deepEqual(await store.read(), { key: 'k', organizationId: 'o' });
  await store.write({ key: 'n', organizationId: 'o' });
  await assert.rejects(store.read(), /Nicht lesbar/);
  const [, second] = asked;
  assert.ok(second && 'access' in second);
  assert.deepEqual([second, listeners.size], [{ access: 'write', id: second.id, value: { key: 'n', organizationId: 'o' } }, 0]);
});

test('Texterkennung: behalten wird nur Geprüftes, und Stopp lässt nichts Halbes zurück', async (t) => {
  const content = Buffer.alloc(300_000, 'modell');
  let requests = 0;
  const server = createServer((_req, res) => { requests++; res.end(content); });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-modelle-'));
  t.after(async () => { server.close(); await rm(directory, { recursive: true, force: true }); });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const good = { url, file: 'gut', sha256: createHash('sha256').update(content).digest('hex') };

  let looks = 0;
  await assert.rejects(loadModels(directory, { files: [good], mayContinue: () => { if (++looks === 3) throw new Error('Angehalten.'); } }), /Angehalten/);
  await assert.rejects(loadModels(directory, { files: [{ ...good, file: 'falsch', sha256: '0' }] }), /geprüften Stand/);
  assert.deepEqual(await readdir(directory), []);
  await loadModels(directory, { files: [good] });
  const before = requests;
  await loadModels(directory, { files: [good] });
  assert.deepEqual([await readdir(directory), requests], [['gut'], before]);
});

test('eine Schlüsseldatei nennt keinen Betrieb, dann gilt der neue Schlüssel trotzdem', async () => {
  const { connection, problem } = setUp({ stored: { key: 'alt', organizationId: '' }, fail: (key) => (key === 'alt' ? new LexwareError('401', 401) : undefined) });
  assert.equal((await connection.open()).state, 'missing');
  assert.deepEqual(await connection.open('neu'), { state: 'ready' });
  assert.ok(problem);
});

test('zwei Schlüssel zugleich: der zweite wartet, bis der erste fertig ist', async () => {
  const { connection, saved, starts } = setUp();
  const [, first, second] = await Promise.allSettled([connection.open(), connection.open('eins'), connection.open('zwei')]);
  assert.equal(first!.status, 'fulfilled');
  assert.ok(second!.status === 'rejected' && refusal(/schon mit Lexware verbunden/)(second!.reason));
  assert.deepEqual([saved()?.key, starts()], ['eins', 1]);
});

test('beim Verlassen der Übung ist nichts verbunden, bis der eigene Betrieb geprüft ist', async () => {
  const { connection, problem } = setUp({ stored: { key: 'eigen', organizationId: 'eigener' }, fail: () => new TypeError('fetch failed') });
  await connection.open();
  await connection.practise(true);
  const ready: boolean[] = [];
  problem.of = () => { ready.push(connection.ready); return undefined; };
  assert.deepEqual(await connection.practise(false), { state: 'ready' });
  assert.deepEqual([...new Set(ready)], [false]);
});

test('nach einer Rücksicherung zählt der Betrieb der Daten, nicht der des alten Schlüssels', async () => {
  const { connection } = setUp({ owner: 'eigener', stored: { key: 'fremd', organizationId: 'anderer' } });
  assert.equal((await connection.open()).state, 'failed');
  assert.deepEqual(await connection.open('neu'), { state: 'ready' });
});

test('Anmelden statt Schlüssel einfügen: er sagt, worauf es ankommt, und verbindet sich von selbst', async () => {
  const { connection, window, saved } = setUp({ stored: { ai: { provider: 'mistral', model: 'm', key: 'k', agreedOn: '2026-12-26' } } });
  assert.deepEqual(await connection.open(), { state: 'missing' }, 'nur die KI ist eingerichtet');
  assert.deepEqual(await connection.signIn(), { state: 'missing', waiting: 'signIn' });
  const terms = { text: 'Hiermit stimme ich zu.', url: 'https://agb.lexware.de/erfunden' }, asking = { state: 'missing', waiting: 'agree', terms };
  assert.throws(() => connection.agree(terms.url), refusal(/nichts zu entscheiden/));
  window.report('agree', terms);
  assert.deepEqual([await connection.setup(), await connection.signIn()], [asking, asking], 'ein zweiter Klick öffnet nichts Zweites');
  assert.throws(() => connection.agree('https://agb.lexware.de/anders'), refusal(/nichts zu entscheiden/));
  assert.equal(window.agreed(terms), false);
  assert.deepEqual(connection.agree(terms.url), { state: 'missing', waiting: 'create' });
  assert.deepEqual([window.agreed(terms), window.agreed({ ...terms, url: 'https://agb.lexware.de/anders' })], [true, false]);
  window.created('neu');
  while (!connection.ready) await new Promise((r) => setImmediate(r));
  assert.deepEqual(await connection.setup(), { state: 'ready' });
  assert.deepEqual([saved()?.key, saved()?.ai?.provider], ['neu', 'mistral']);
  await assert.rejects(connection.signIn(), refusal(/schon mit Lexware verbunden/));
});

test('beim Anmelden abgebrochen, gescheitert oder den Schlüssel doch selbst eingefügt', async () => {
  const { connection, window, problem, saved } = setUp();
  await connection.signIn();
  window.report('agree', { text: 'Ja', url: 'https://agb.lexware.de/erfunden' });
  connection.agree('https://agb.lexware.de/erfunden');
  assert.deepEqual(await connection.cancel(), { state: 'missing' }, 'wer selbst abbricht, braucht keine Fehlermeldung');
  await connection.signIn();
  assert.equal(window.agreed({ text: 'Ja', url: 'https://agb.lexware.de/erfunden' }), false, 'ein Ja gilt nur für einen Anlauf');
  window.closed(new Error('page.goto: Target page, context or browser has been closed'));
  await connection.cancel();
  assert.match((await connection.setup()).message!, /Fenster ging zu/);
  problem.of = () => new LexwareError('nein', 401);
  await connection.signIn();
  window.created('falsch');
  await new Promise((r) => setTimeout(r, 5));
  assert.match((await connection.setup()).message!, /kennt diesen Schlüssel nicht/);
  problem.of = () => undefined;
  await connection.signIn();
  assert.deepEqual(await connection.open('selbst'), { state: 'ready' });
  window.report('create');
  assert.deepEqual([await connection.setup(), saved()], [{ state: 'ready' }, { key: 'selbst', organizationId: 'eigener' }]);
});

test('den Belegordner sucht der Nutzer in der Hülle aus', async () => {
  const listeners = new Set<(event: { data: FromShell }) => void>(), asked: ToShell[] = [];
  const shell: Shell = { postMessage: (m) => { asked.push(m); }, on: (_, l) => { listeners.add(l); }, off: (_, l) => { listeners.delete(l); } };
  const answer = (data: FromShell) => { for (const l of [...listeners]) l({ data }); };
  const stored = shellStore(shell).read(), chosen = askForFolder(shell, '/Dokumente/Belegritter');
  answer({ chosen: '/Belege' });
  assert.ok(asked[0] && 'access' in asked[0]);
  answer({ id: asked[0].id, access: { key: 'k', organizationId: 'o' } });
  assert.deepEqual([await chosen, await stored, asked[1], listeners.size], ['/Belege', { key: 'k', organizationId: 'o' }, { choose: '/Dokumente/Belegritter' }, 0]);
  const none = askForFolder(shell, '/x');
  answer({ chosen: '' });
  assert.equal(await none, undefined);
});
