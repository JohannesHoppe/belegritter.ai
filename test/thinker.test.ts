import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LimitReached } from '../src/agent/ledger.ts';
import { MockLanguageModelV4 } from 'ai/test';
import type { TestContext } from 'node:test';
import { costOf, gistOf, legible, messagesIn, newSince } from '../src/agent/ledger.ts';
import { SignedOut } from '../src/agent/chatGptSignIn.ts';
import { openRouterModels } from '../src/agent/openRouterModels.ts';
import { KeyRefused, providers, type Ledger, type Mind } from '../src/agent/providers.ts';
import type { Access } from '../src/server/connection.ts';
import { Thinker } from '../src/server/thinker.ts';
import { OwnStore } from '../src/storage/ownStore.ts';
import { RequestStore } from '../src/storage/requestStore.ts';

const claude = { provider: 'anthropic', model: 'claude-sonnet-5-6', key: 'sk-1' } as const;
const { price } = providers.anthropic.models.find((m) => m.id === claude.model)!, used = (output: number) => ({ inputTokens: { total: 13_000, noCache: 1000, cacheRead: 10_000, cacheWrite: 2000 }, outputTokens: { total: output, text: output, reasoning: 0 } });

function setUp(t: TestContext, stored: Access | undefined = { key: 'lexware', organizationId: 'o', mail: { refresh: 'm' } }, fixed?: Mind, more: Partial<ConstructorParameters<typeof Thinker>[0]> = {}) {
  const state = { stored, today: '2026-12-26', locked: false }, ledgers: Ledger[] = [], requests = new RequestStore(':memory:'), prompts = new OwnStore(':memory:', 'prompt');
  t.after(() => { requests.close(); prompts.close(); });
  const make = () => new Thinker({
    requests, prompts, today: () => state.today, changed: () => {}, check: async () => {}, fixed,
    local: { choices: async () => [{ id: 'qwen3:8b', name: 'qwen3:8b', at: 'http://127.0.0.1:11434/v1' }], withRoom: async (m) => `belegritter-${m.id}` },
    access: { read: async () => state.stored, write: async (value) => { if (state.locked) throw new Error('kein sicherer Speicher'); state.stored = value; } },
    build: (_mind, ledger) => { ledgers.push(ledger('Gespräch')); return { helper: new MockLanguageModelV4(), assistant: async () => '', reader: async () => ({ kind: 'invoice', ibans: [], positions: [] }) }; },
    ...more,
  });
  return { state, prompts, requests, ledgers, make, thinker: make() };
}

test('Assistent: Schlüssel liegt neben den anderen, gilt nach dem Neustart weiter und ist nach dem Trennen weg', async (t) => {
  const { state, thinker, ledgers, make } = setUp(t);
  await thinker.open();
  assert.equal(thinker.assistant, undefined);
  await thinker.connect(claude);
  assert.deepEqual(state.stored, { key: 'lexware', organizationId: 'o', mail: { refresh: 'm' }, ai: { ...claude, agreedOn: '2026-12-26' } });
  const later = make();
  await later.open();
  assert.ok(later.assistant);
  assert.equal(JSON.stringify(later.setup).includes('sk-1'), false, 'der Schlüssel geht nie an die Oberfläche');
  await thinker.disconnect();
  assert.deepEqual([state.stored, thinker.assistant, thinker.setup], [{ key: 'lexware', organizationId: 'o', mail: { refresh: 'm' } }, undefined, { state: 'off' }]);
  assert.throws(() => ledgers[0]!.begin(['Hallo']), /ausgeschaltet/, 'auch eine laufende Arbeit fragt nichts mehr');
});

test('Startprompt: der eigene bleibt, und wer den mitgelieferten speichert, behält keine alte Fassung davon', (t) => {
  const { thinker, prompts, make } = setUp(t), { usual } = thinker.prompt;
  assert.equal(thinker.prompt.text, usual);
  assert.deepEqual(thinker.instruct('Sprich wie ein Ritter.'), { text: 'Sprich wie ein Ritter.', usual });
  assert.equal(make().prompt.text, 'Sprich wie ein Ritter.');
  for (const back of [usual, '']) {
    thinker.instruct('Etwas Eigenes.');
    assert.equal(thinker.instruct(back).text, usual);
    assert.equal(prompts.own, undefined);
  }
});

test('Assistent: ohne sicheren Speicher gilt der Schlüssel bis zum Beenden, und ein misslungenes Löschen bleibt nicht still', async (t) => {
  const { state, thinker } = setUp(t);
  await thinker.connect(claude);
  state.locked = true;
  await assert.rejects(thinker.disconnect(), /kein sicherer Speicher/);
  assert.equal(thinker.assistant, undefined);
  const loose = setUp(t);
  Object.assign(loose.state, { stored: undefined, locked: true });
  const setup = await loose.thinker.connect(claude);
  assert.match(setup.message!, /kein sicherer Speicher/);
  assert.equal(setup.state, 'on');
  assert.deepEqual((await loose.thinker.disconnect()), { state: 'off' });
});

test('Assistent: ein Schlüssel aus der Umgebung wird weder gespeichert noch geändert', async (t) => {
  const { state, thinker } = setUp(t, undefined, { ...claude, key: 'sk-umgebung' });
  assert.equal(thinker.setup.state === 'on' && thinker.setup.fixed, true);
  await assert.rejects(thinker.connect(claude), /Umgebung/);
  await assert.rejects(thinker.disconnect(), /Umgebung/);
  assert.equal(JSON.stringify(state.stored)?.includes('umgebung') ?? false, false);
});

test('Protokoll: jede Anfrage steht da, bevor sie hinausgeht, und läuft etwas außer Kontrolle, hält er an', async (t) => {
  const { state, thinker, requests, ledgers } = setUp(t);
  await thinker.connect(claude);
  const ledger = ledgers[0]!, first = ledger.begin(['Du: Buch den Beleg']);
  assert.deepEqual([requests.list()[0]!.cost, thinker.sent(first)], [undefined, 'Du: Buch den Beleg']);
  ledger.finish(first, 11_000);
  assert.deepEqual([thinker.requests()[0]!.cost, thinker.requests()[0]!.host], [11_000, 'api.anthropic.com']);
  const second = ledger.begin(['Du: Buch den Beleg', 'Assistent: Welchen?', 'Du: Den von Turmfunk']);
  assert.equal(thinker.sent(second), 'Noch einmal die Nachricht von eben, dazu:\n\nAssistent: Welchen?\n\nDu: Den von Turmfunk');
  ledger.finish(second, 60_000_000);
  ledger.finish(ledger.begin(['Weiter']), 40_000_000);
  assert.throws(() => ledger.begin(['Weiter']), (error) => error instanceof LimitReached && /angehalten: Heute hat er schon etwa 100 Dollar gekostet/.test(error.message));
  thinker.goOn();
  ledger.finish(ledger.begin(['Weiter']), 100_000_000);
  assert.throws(() => ledger.begin(['Weiter']), LimitReached, 'nach weiteren 100 Dollar hält er wieder an');
  assert.equal(requests.list().length, 4);
  state.today = '2026-12-27';
  ledger.begin(['Guten Morgen']);
});

test('Assistent: ein anderes Modell beim selben Anbieter braucht keinen neuen Schlüssel, ein anderer Anbieter schon', async (t) => {
  const { state, thinker, ledgers } = setUp(t);
  await thinker.connect(claude);
  assert.deepEqual(await thinker.connect({ provider: 'anthropic', model: 'claude-opus-5-6' }), { state: 'on', provider: 'anthropic', modelId: 'claude-opus-5-6', model: 'Claude Opus 5.6', company: 'Anthropic', contract: 'https://www.anthropic.com/legal/data-processing-addendum', spent: 0 });
  assert.equal(state.stored?.ai && 'key' in state.stored.ai && state.stored.ai.key, 'sk-1');
  assert.throws(() => ledgers[0]!.begin(['Hallo']), /ausgeschaltet/, 'mit dem vorigen Modell geht nichts mehr hinaus');
  ledgers[1]!.begin(['Hallo']);
  await assert.rejects(thinker.connect({ provider: 'openai', model: 'gpt-6.2-sol' }), /fehlt mir noch dein Schlüssel/);
  assert.equal(thinker.name?.company, 'Anthropic', 'die bisherige Wahl gilt weiter');
});

test('Assistent: ein Modell auf diesem Rechner braucht keinen Schlüssel, kostet nichts und steht nicht unter Gesendetem', async (t) => {
  const { thinker, requests, ledgers } = setUp(t);
  const setup = await thinker.connect({ provider: 'local', model: 'qwen3:8b' });
  assert.deepEqual([setup.state === 'on' && setup.model, setup.state === 'on' && setup.local], ['qwen3:8b', true]);
  requests.finish(requests.begin('2026-12-26', { host: 'h', model: 'm', purpose: 'p', sent: 's' }), 9_000_000);
  ledgers[0]!.finish(ledgers[0]!.begin(['Hallo']), 0);
  assert.equal(requests.list().length, 1);
  await assert.rejects(thinker.connect({ provider: 'local', model: 'weg' }), /finde ich auf deinem Rechner gerade nicht/);
});

test('Protokoll: Werkzeuge und Ergebnisse sind lesbar, und Unbekanntes kostet eher zu viel', () => {
  const messages = messagesIn([{ role: 'system', content: 'Anleitung' }, { role: 'assistant', content: [{ type: 'reasoning', text: '' }, { type: 'tool-call', toolCallId: '1', toolName: 'rechnen', input: { a: 1 } }] }, { role: 'tool', content: [{ type: 'tool-result', toolCallId: '1', toolName: 'rechnen', output: { type: 'json', value: { ergebnis: 2 } } }] }]);
  assert.deepEqual(messages, ['Assistent: Seine eigenen Gedanken von eben.\nBenutzt „rechnen“: {"a":1}', 'Du und der Belegritter: Ergebnis: {"ergebnis":2}']);
  const call = 'Assistent: Benutzt „beleg_weiterfuehren“: {"kunde":"Turmfunk","aendern":[{"menge":50,"preisJeEinheit":null},{"menge":0}],"neu":[],"sofort":false}';
  assert.equal(legible(`${call}\n\nDu und der Belegritter: Ergebnis: {"ergebnis":[{"text":"Soll ich?","zeilen":["Eins","Zwei"]}]}`), 'Assistent: Benutzt „beleg_weiterfuehren“:\nKunde: Turmfunk\nAendern:\n  - Menge: 50\n  - Menge: 0\nSofort: nein\n\nDu und der Belegritter: Ergebnis:\nText: Soll ich?\nZeilen:\n  Eins\n  Zwei');
  assert.equal(legible('Ergebnis: {"preisJeEinheit":3}'), 'Ergebnis:\nPreis je Einheit: 3');
  assert.equal(legible('Du und der Belegritter: Ergebnis: [siehe Anlage]\nHallo {"a":1}'), 'Du und der Belegritter: Ergebnis: [siehe Anlage]\nHallo {"a":1}');
  assert.equal(legible('Benutzt „belege_suchen“: {}'), 'Benutzt „belege_suchen“: keine Angaben');
  assert.equal(newSince(['a', 'b'], ['b', 'c']), 'b\n\nc');
  assert.equal(gistOf('Du und der Belegritter: Hallo\n\nAssistent: Ja?\n\nDu und der Belegritter: Buch den Beleg\n\nvon Turmfunk'), 'Buch den Beleg von Turmfunk');
  assert.equal(gistOf('Assistent: Benutzt „belege_suchen“: {}\n\nDu und der Belegritter: Ergebnis: {"zeilen":[]}'), 'Ergebnis von „belege_suchen“');
  assert.equal(gistOf(`Du und der Belegritter: ${'Wort '.repeat(40)}`).length <= 90, true);
  assert.equal(costOf(price, used(300)), 14_000);
  // Bei Haiku kostet eine lange Anfrage durchgehend das Fünffache, auch was aus dem Zwischenspeicher kommt.
  const haiku = providers.anthropic.models[0].price, prompt = (cacheRead: number) => ({ inputTokens: { total: cacheRead + 1000, noCache: 1000, cacheRead, cacheWrite: 0 }, outputTokens: { total: 1000, text: 1000, reasoning: 0 } });
  assert.deepEqual([costOf(haiku, prompt(99_000)), costOf(haiku, prompt(99_100))], [1590, 7955]);
  for (const { models } of Object.values(providers)) for (const m of models) assert.ok(costOf(undefined, used(300)) > costOf(m.price, used(300)), m.name);
});

test('Protokoll: nach 30 Tagen verschwindet der Wortlaut', (t) => {
  let now = new Date('2026-11-01T10:00:00Z');
  const requests = new RequestStore(':memory:', () => now);
  t.after(() => { requests.close(); });
  const entry = { host: 'h', model: 'm', purpose: 'Gespräch', sent: 'x' };
  requests.begin('2026-11-01', entry);
  now = new Date('2026-12-02T10:00:00Z');
  requests.begin('2026-12-02', entry);
  assert.deepEqual(requests.list().map((r) => r.at.slice(0, 10)), ['2026-12-02']);
  for (let n = 0; n < 150; n++) requests.begin('2026-12-02', entry);
  const first = requests.list(), rest = requests.list(first.at(-1)!.id);
  assert.deepEqual([first.length, rest.length, requests.list(rest.at(-1)!.id).length], [100, 51, 0], 'Älteres kommt seitenweise');
});

test('Protokoll: Altes verschwindet auch beim Öffnen, und Sicherungen davon nach 30 Tagen', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), path = join(dir, 'b.db');
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const old = new RequestStore(path, () => new Date('2026-11-01T10:00:00Z'));
  old.begin('2026-11-01', { host: 'h', model: 'm', purpose: 'Gespräch', sent: 'x' });
  old.close();
  for (const [name, days] of [['b.db.stand-3', 40], ['b.db.stand-4', 5], ['anderes.stand-3', 40]] as const) { await writeFile(join(dir, name), ''); const at = Date.now() / 1000 - days * 86_400; await utimes(join(dir, name), at, at); }
  const now = new RequestStore(path, () => new Date('2026-12-02T10:00:00Z'));
  assert.deepEqual(now.list(), []);
  now.close();
  assert.deepEqual((await readdir(dir)).filter((n) => n.includes('.stand-')).sort(), ['anderes.stand-3', 'b.db.stand-4']);
});

test('die KI lässt sich vor Lexware einrichten und bleibt gemerkt', async (t) => {
  const { state, thinker, make } = setUp(t);
  state.stored = {};
  assert.equal((await thinker.connect(claude)).message, undefined);
  assert.deepEqual(Object.keys(state.stored ?? {}), ['ai']);
  const later = make();
  await later.open();
  assert.ok(later.assistant);
});

test('bei besonders heiklen Daten rät er zu Europa oder zum eigenen Rechner, sonst schweigt er', async (t) => {
  const { thinker } = setUp(t);
  assert.match((await thinker.choices(true)).advice!, /empfehlen dringend .* auf deinem Rechner oder einen Anbieter aus Europa/);
  assert.equal((await thinker.choices()).advice, undefined);
  assert.equal(thinker.setupFor(true).advice, undefined, 'ohne gewählte KI steht der Rat bei der Auswahl');
  for (const [mind, warns] of [[claude, true], [{ provider: 'openai', model: 'm', key: 'k' }, true], [{ provider: 'google', model: 'm', key: 'k' }, true], [{ provider: 'openrouter', model: 'm', key: 'k' }, true], [{ provider: 'mistral', model: 'm', key: 'k' }, false], [{ provider: 'scaleway', model: 'm', key: 'k' }, false], [{ provider: 'local', model: 'qwen3:8b' }, false]] as const) {
    await thinker.connect(mind);
    assert.deepEqual([thinker.setupFor(true).advice !== undefined, thinker.setupFor(false).advice], [warns, undefined], mind.provider);
  }
});

test('Anmelden statt Schlüssel: Der Zugang gilt nach der Zustimmung, und wer dort den Schlüssel löscht, meldet sich neu an', async (t) => {
  const answers: { yes: (key: string) => void; no: (error: Error) => void; signal: AbortSignal }[] = [], gone = new Set<string>();
  const { state, thinker } = setUp(t, undefined, undefined, {
    check: async (mind) => { if ('key' in mind && gone.has(mind.key)) throw new KeyRefused('unbekannt'); },
    signIns: { openrouter: { enter: (open, { signal }) => new Promise((yes, no) => { answers.push({ yes, no, signal: signal! }); void open(`https://openrouter.ai/auth?${answers.length}`); }) } },
  });
  const choice = { provider: 'openrouter', model: openRouterModels.free } as const;
  assert.deepEqual(await thinker.connect(choice), { state: 'off', waiting: 'https://openrouter.ai/auth?1' });
  answers[0]!.yes('k1');
  assert.equal((await thinker.signedIn()).state, 'on');
  assert.deepEqual(state.stored?.ai, { ...choice, key: 'k1', agreedOn: '2026-12-26' });
  // Ein anderes Modell braucht keine neue Anmeldung.
  assert.equal((await thinker.connect({ ...choice, model: 'openai/gpt-6-luna' })).waiting, undefined);
  gone.add('k1');
  assert.equal((await thinker.connect(choice)).waiting, 'https://openrouter.ai/auth?2');
  answers[1]!.no(new Error('Du hast den Zugriff bei OpenRouter nicht erlaubt.'));
  await assert.rejects(thinker.signedIn(), /nicht erlaubt/);
  // Wer sich währenddessen anders entscheidet, bekommt nicht hinterher doch OpenRouter.
  await thinker.connect(choice);
  await thinker.connect(claude);
  assert.equal(answers[2]!.signal.aborted, true);
  answers[2]!.yes('k3');
  await assert.rejects(thinker.signedIn(), /etwas anderes gewählt/);
  assert.equal(state.stored?.ai?.provider, 'anthropic');
});

test('ein Zugang, der abläuft, wird vor der Anfrage einmal erneuert und gespeichert, und beim Trennen abgemeldet', async (t) => {
  const left: string[] = [], renewed: string[] = [], known = { host: 'urn:uuid:1', client: 'c', subject: 's' }, asked: unknown[] = [];
  let next = async (key: string) => `${key}+`;
  const { state, thinker, ledgers } = setUp(t, undefined, undefined, {
    check: async () => 'gpt-6-luna',
    signIns: { chatgpt: { enter: async (open, { known: before }) => { asked.push(before); void open('https://auth.openai.com/'); return 'alt'; }, lasting: { isStale: (key) => key.endsWith('alt'), renew: (key) => { renewed.push(key); return next(key); }, leave: async (key) => { left.push(key); if (left.length > 1) throw new Error('offline'); }, known: () => known } } },
  });
  const choice = { provider: 'chatgpt', model: 'gpt-6.2-sol' } as const;
  await thinker.connect(choice);
  assert.partialDeepStrictEqual(await thinker.signedIn(), { state: 'on', modelId: 'gpt-6-luna', usage: 'https://chatgpt.com/settings/usage' });
  assert.deepEqual(await Promise.all([ledgers[0]!.key!(), ledgers[0]!.key!()]), ['alt+', 'alt+']);
  assert.deepEqual(renewed, ['alt'], 'zwei Anfragen zugleich erneuern nur einmal');
  assert.deepEqual([state.stored?.ai && 'key' in state.stored.ai && state.stored.ai.key, state.stored?.openai], ['alt+', known]);
  await thinker.disconnect();
  await assert.rejects(ledgers[0]!.key!(), /ausgeschaltet/);
  assert.deepEqual([left, state.stored?.ai, state.stored?.openai], [['alt+'], undefined, known]);
  // Beim nächsten Mal erkennt OpenAI den Belegritter wieder. Klappt das Abmelden dort nicht, sagt er es.
  await thinker.connect(choice);
  await thinker.signedIn();
  await thinker.connect(claude);
  await new Promise(setImmediate);
  assert.deepEqual(asked, [undefined, known]);
  assert.match(thinker.setup.message!, /Dort konnte ich mich nicht abmelden/);
  // Hat der Nutzer die Verbindung in ChatGPT getrennt, führt die Wahl zurück zur Anmeldung.
  await thinker.connect(choice);
  await thinker.signedIn();
  next = async () => { throw new SignedOut('weg'); };
  assert.equal((await thinker.connect(choice)).waiting, 'https://auth.openai.com/');
});

test('scheitert die Anmeldung bei ChatGPT, trägt er sich beim nächsten Mal neu ein, damit auch ein anderes Konto geht', async (t) => {
  const asked: unknown[] = [], known = { host: 'urn:uuid:1', client: 'c', subject: 's' };
  let enter = async () => 'alt';
  const { thinker } = setUp(t, undefined, undefined, {
    check: async () => 'gpt-6-luna',
    signIns: { chatgpt: { enter: async (open, { known: before }) => { asked.push(before); void open('https://auth.openai.com/'); return enter(); }, lasting: { isStale: () => false, renew: async (key) => key, leave: async () => {}, known: () => known } } },
  });
  const choice = { provider: 'chatgpt', model: 'gpt-6.2-sol' } as const, signIn = async () => { await thinker.connect(choice); await thinker.signedIn(); await thinker.disconnect(); };
  await signIn();
  enter = async () => { throw new Error('anderes Konto'); };
  await assert.rejects(signIn(), /anderes Konto/);
  enter = async () => 'neu';
  await signIn();
  await signIn();
  assert.deepEqual(asked, [undefined, known, { host: known.host }, known]);
});

test('wer trennt, während die Anmeldung bei ChatGPT noch vorbereitet wird, wird dort nicht mehr angemeldet', async (t) => {
  let entered = 0, ready = () => {};
  const { thinker } = setUp(t, undefined, undefined, {
    access: { read: () => new Promise((yes) => { ready = () => yes({ key: 'lexware', organizationId: 'o' }); }), write: async () => {} },
    signIns: { chatgpt: { enter: async (open) => { entered++; void open('https://auth.openai.com/'); return 'alt'; } } },
  });
  const signingIn = thinker.connect({ provider: 'chatgpt', model: 'gpt-6.2-sol' }), prepared = ready;
  const gone = thinker.disconnect();
  prepared();
  await assert.rejects(signingIn, /etwas anderes gewählt/);
  ready();
  await gone;
  assert.deepEqual([entered, thinker.setup], [0, { state: 'off' }]);
});

test('antwortet der Anbieter erst, nachdem der Nutzer anders gewählt oder getrennt hat, gilt die ältere Wahl nicht mehr', async (t) => {
  let answer = () => {};
  const { state, thinker, ledgers } = setUp(t, undefined, undefined, { check: (mind) => (mind.provider === 'mistral' ? new Promise((yes) => { answer = yes; }) : Promise.resolve()) });
  const slow = () => thinker.connect({ provider: 'mistral', model: 'm', key: 'sk-m' });
  const first = slow();
  await thinker.connect({ provider: 'local', model: 'qwen3:8b' });
  answer();
  await assert.rejects(first, /etwas anderes gewählt/);
  assert.equal(state.stored?.ai?.provider, 'local');
  const second = slow();
  await thinker.disconnect();
  answer();
  await assert.rejects(second, /etwas anderes gewählt/);
  assert.deepEqual([thinker.setup.state, state.stored?.ai], ['off', undefined]);

  await thinker.connect(claude);
  const { signal } = ledgers.at(-1)!;
  assert.equal(signal?.aborted, false);
  await thinker.connect({ ...claude, model: 'claude-haiku-5-5' });
  assert.equal(signal?.aborted, true);
  const now = ledgers.at(-1)!.signal;
  await thinker.disconnect();
  assert.equal(now?.aborted, true);
});
