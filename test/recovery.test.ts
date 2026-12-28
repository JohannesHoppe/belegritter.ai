import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { generateText } from 'ai';
import type { Page } from 'playwright-core';
import { NoAnswer } from '../src/agent/ledger.ts';
import { thinkingWith } from '../src/agent/providers.ts';
import { assistantWith } from '../src/agent/assistant.ts';
import { Aliases } from '../src/core/aliases.ts';
import { NotSignedIn } from '../src/lexware/transactions.ts';
import { certainlyNot, NotSent, PublicApi } from '../src/lexware/publicApi.ts';
import { Live, watchedApi, type Pace } from '../src/server/live.ts';
import { LexwareWindow } from '../src/server/lexwareWindow.ts';
import { settle, type SettleTools } from '../src/flow/settle.ts';
import { Refused, Workbench, type Tools } from '../src/server/workbench.ts';
import { Logbook } from '../src/storage/logbook.ts';

const quick: Pace = { firstMs: 5, mostMs: 10, tellMs: 0, tryMs: 5, patienceMs: { offline: 5000, lexware: 5000, cloud: 5000 } };
const until = async (done: () => boolean) => { for (const end = Date.now() + 5000; !done();) { if (Date.now() > end) throw new Error('Das kam nie.'); await new Promise((r) => setTimeout(r, 2)); } };

/** Ein kleines Lexware mit Kontakten. `trouble` entscheidet bei jedem Anlegen, was schiefgeht. */
async function setUp(t: TestContext, trouble: (nth: number, save: () => void, req: IncomingMessage, res: ServerResponse) => boolean, giveUpMs = 40) {
  const contacts: { id: string; name: string }[] = [], told: string[] = [];
  let posts = 0;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; }).on('end', () => {
      if (req.method === 'POST') {
        const save = () => { contacts.push({ id: `k${contacts.length + 1}`, name: (JSON.parse(body) as { company: { name: string } }).company.name }); };
        if (trouble(++posts, save, req, res)) return;
        save();
        return res.end(JSON.stringify({ id: contacts.at(-1)!.id }));
      }
      const card = (c: { id: string; name: string }) => ({ id: c.id, version: 1, archived: false, roles: { customer: { number: 10_001 } }, company: { name: c.name } });
      const one = contacts.find((c) => req.url === `/contacts/${c.id}`);
      res.end(JSON.stringify(one ? card(one) : { content: contacts.map(card), last: true, totalPages: 1 }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const live = new Live(undefined, { pace: quick }), logbook = new Logbook(':memory:');
  t.after(() => { logbook.close(); });
  logbook.beforeWriting = () => live.mayContinue();
  live.tell = (text) => { told.push(text); };
  const { port } = server.address() as AddressInfo, api = new PublicApi('erfunden', { baseUrl: `http://127.0.0.1:${port}`, pauseMs: 0, backoffMs: 1, signal: () => live.signal });
  const workbench = new Workbench({ live, logbook, api: watchedApi(api, live), inbox: '', permissions: { mayWork: () => true }, recovery: { pausesMs: [5], giveUpMs } } as unknown as Tools);
  const add = () => workbench.saveContact({ name: 'Burg Zinne GmbH', changes: [], hints: [], body: { version: 0, roles: { customer: {} }, company: { name: 'Burg Zinne GmbH' } } });
  return { live, logbook, workbench, contacts, told, add, posts: () => posts, server, port };
}

test('bricht die Verbindung nach dem Absenden ab, sieht er nach und legt nichts doppelt an', async (t) => {
  const { add, contacts, posts, logbook } = await setUp(t, (_n, save, req) => { save(); req.socket.destroy(); return true; });
  assert.equal(await add(), 'k1');
  assert.deepEqual([contacts.length, posts(), logbook.list().map((e) => e.outcome)], [1, 1, ['done']]);
});

test('kommt die Anfrage nie hinaus, wartet er auf das Internet und wiederholt sie von selbst', async () => {
  let ways = 0;
  const live = new Live(undefined, { pace: quick }), told: string[] = [];
  live.tell = (text) => { told.push(text); };
  const gone = () => new NotSent(new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'ENOTFOUND' }) }));
  const api = watchedApi({ post: async () => { if (++ways < 4) throw gone(); return { id: 'k1' }; } } as unknown as PublicApi, live);
  assert.deepEqual(await live.exclusive('answer', () => api.post('/contacts', {})), { id: 'k1' });
  assert.equal(ways, 4);
  assert.match(told.join(' '), /Internet ist gerade weg.*Internet ist wieder da/);
  assert.deepEqual(live.problems, [], 'überstanden ist kein Problem');
  // War die Anfrage unterwegs, wiederholt die Verbindung nichts.
  let sent = 0;
  const lost = watchedApi({ post: async () => { sent++; throw new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'ECONNRESET' }) }); } } as unknown as PublicApi, live);
  await assert.rejects(live.exclusive('answer', () => lost.post('/contacts', {})));
  assert.equal(sent, 1);
});

test('was diesen Rechner nie verließ, ist sicher nicht geschehen', async (t) => {
  const { server, port } = await setUp(t, () => false);
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  const refused = await new PublicApi('x', { baseUrl: `http://127.0.0.1:${port}`, pauseMs: 0 }).post('/contacts', {}).catch((e: unknown) => e);
  assert.ok(refused instanceof NotSent && certainlyNot(refused));
});

test('Stopp bricht mitten in der Anfrage ab. Nach Weiter sieht er erst nach, was ankam', async (t) => {
  for (const arrived of [true, false]) {
    const { add, live, contacts, posts, told, logbook } = await setUp(t, (n, save) => { if (n > 1) return false; if (arrived) save(); return true; });
    const saved = add();
    await until(() => posts() === 1);
    live.pause();
    assert.equal(live.wasCut, true);
    await until(() => logbook.list()[0]?.outcome === 'unclear');
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(posts(), 1, 'solange angehalten ist, geschieht nichts');
    live.resume();
    assert.equal(await saved, 'k1');
    assert.deepEqual([contacts.length, posts()], [1, arrived ? 1 : 2]);
    assert.equal(told.some((s) => /ist in Lexware angekommen/.test(s)), arrived);
  }
});

test('Verwerfen wiederholt nichts und sagt, was offen ist', async (t) => {
  const { add, live, posts } = await setUp(t, (_n, save) => { save(); return true; });
  const saved = assert.rejects(add(), (e) => e instanceof Refused && e.code === 'halted' && /Unklar ist.*Burg Zinne/.test(e.message));
  await until(() => posts() === 1);
  live.stop();
  await saved;
  assert.deepEqual([posts(), live.busy], [1, false]);
});

test('ist die Anmeldung abgelaufen, bittet er darum und macht danach weiter', async (t) => {
  const live = new Live(undefined, { pace: quick }), logbook = new Logbook(':memory:'), told: string[] = [];
  t.after(() => { logbook.close(); });
  live.tell = (text) => { told.push(text); };
  let tries = 0, looks = 0;
  const heading = { filter: () => heading, first: () => heading, isVisible: async () => true };
  const page = { goto: async () => {}, locator: () => heading, url: () => (++looks > 2 ? 'https://app.lexware.de/dashboard/' : 'https://app.lexware.de/login'), waitForTimeout: async () => {} } as unknown as Page;
  const workbench = new Workbench({ live, logbook, page: async () => page, checkReading: () => {}, loadReading: async () => { if (++tries === 1) throw new NotSignedIn('Abgemeldet.'); } } as unknown as Tools);
  const outcome = await workbench.begin({ job: 'loadReading' }).catch((e: unknown) => e);
  assert.match(told[0]!, /anmeldest/);
  assert.ok(looks > 2, JSON.stringify(outcome));
});

test('ein überlasteter KI-Anbieter hält den Assistenten nur auf, und kein Werkzeug läuft zweimal', async (t) => {
  const answers: (() => Response)[] = [], json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const said = (content: unknown[], stop: string) => json({ id: 'm', type: 'message', role: 'assistant', model: 'x', content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
  const busy = json({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, 529);
  answers.push(busy, said([{ type: 'tool_use', id: 't1', name: 'zeigen', input: { was: 'hilfe', nurNachsehen: false } }], 'tool_use'),
    () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'ENOTFOUND' }) }); }, busy, said([{ type: 'text', text: 'Fertig gedacht.' }], 'end_turn'));
  t.mock.method(globalThis, 'fetch', async () => answers.shift()!());
  const live = new Live(undefined, { pace: quick }), told: string[] = [], ran: string[] = [];
  live.tell = (text) => { told.push(text); };
  const assistant = assistantWith(thinkingWith({ provider: 'anthropic', key: 'erfunden', model: 'x' }, { steadily: (ask, troubleOf) => live.steadily(ask, troubleOf) }));
  const text = await live.agent('Denkt nach', undefined, (signal) => assistant({
    today: '2026-12-26', before: [{ by: 'user', text: 'Hilfe' }], aliases: new Aliases(), relearn: async () => {}, run: async ({ command }) => { ran.push(command); return [{ text: 'Das geht.', waiting: false }]; }, said: () => '', drafts: async () => ({ drafts: [], more: 0 }), pitfalls: async () => [], categories: async () => ['Porto', 'Telekommunikation'], rules: () => [], search: () => [], questions: { left: () => [], list: () => [], book: async () => [], bookUsual: async () => [], tell: async () => [], askAgain: () => 0, show: () => {}, leave: async () => 0, send: async () => [] },
    results: () => [], plan: { keep: (steps) => steps, finish: () => [] }, works: { list: () => [], withdraw: () => '', accept: async () => [], goOn: () => '' }, followUps: { list: () => [], add: () => {}, remove: () => false }, signal,
  }));
  assert.deepEqual([text, ran, answers.length], ['Fertig gedacht.', ['help'], 0]);
  assert.match(told.join(' '), /überlastet.*Ich mache weiter/);
});

test('OpenRouter fragt er dreimal, auch wenn der Fehler hinter einer 200 steckt, und dabei steht, der wievielte Versuch es ist', async (t) => {
  const answers: { body: unknown; status?: number }[] = [], live = new Live(undefined, { pace: quick }), told: string[] = [];
  live.tell = (text) => { told.push(text); };
  let asked = 0;
  const tries = new Set<string>();
  live.subscribe((event) => { if (event.type === 'activity') for (const s of event.activity.steps) if (s.waits) tries.add(s.text.match(/Versuch.*/)![0]); });
  t.mock.method(globalThis, 'fetch', async () => { asked++; const { body, status = 200 } = answers.shift()!; return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }); });
  const ask = () => live.agent('Denkt nach', undefined, async () => (await generateText({ model: thinkingWith({ provider: 'openrouter', key: 'erfunden', model: 'nvidia/nemotron-3.5-super-vl:free' }, { steadily: (work, troubleOf, waitOf, tries) => live.steadily(work, troubleOf, waitOf, tries) }), prompt: 'Hallo', maxRetries: 0 })).text);
  const crowded = { body: { error: { code: 429, message: 'x is temporarily rate-limited upstream' } }, status: 429 }, choice = (more: object) => ({ body: { id: 'c', created: 1, model: 'x', choices: [{ index: 0, message: { role: 'assistant', content: 'Gern.' }, finish_reason: 'stop', ...more }] } });
  answers.push(crowded, { body: { error: { code: 502, message: 'Provider returned error' } } }, choice({}));
  assert.equal(await ask(), 'Gern.');
  assert.deepEqual([...tries], ['Versuch 2 von 3.', 'Versuch 3 von 3.']);
  assert.deepEqual(live.activity.steps, [], 'danach steht kein vergeblicher Versuch mehr da');
  assert.deepEqual(told, [], 'das Gespräch bleibt davon frei');
  asked = 0;
  answers.push(crowded, choice({ finish_reason: 'error' }), crowded);
  await assert.rejects(ask(), (error) => error instanceof NoAnswer && /gerade überlaufen/.test(error.message));
  assert.equal(asked, 3);
  // Hier hilft kein zweiter Versuch.
  asked = 0;
  answers.push({ body: { error: { code: 402, message: 'Insufficient credits' } } });
  await assert.rejects(ask(), (error) => !(error instanceof NoAnswer) && /fehlt Guthaben/.test(String(error)));
  assert.equal(asked, 1);
});

test('nennt die Gegenseite eine Wartezeit, fragt er nicht früher nach', async () => {
  const live = new Live(undefined, { pace: quick }), at: number[] = [];
  const answer = await live.agent('Denkt nach', undefined, () => live.steadily(async () => { at.push(Date.now()); if (at.length === 1) throw new Error('voll'); return 'da'; }, () => 'cloud', () => 300));
  assert.equal(answer, 'da');
  assert.ok(at[1]! - at[0]! >= 290, `nach ${at[1]! - at[0]!} ms`);
  // Einen Tag wartet niemand vor dem Bildschirm.
  await assert.rejects(live.agent('Denkt nach', undefined, () => live.steadily(async () => { throw new Error('voll'); }, () => 'cloud', () => 86_400_000)), /voll/);
});

test('Stopp lässt das Fenster los: Ein wartender Klick geschieht nicht mehr, und das Fenster bleibt, wie es ist', { timeout: 60_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), live = new Live();
  const window = new LexwareWindow({ visible: false, profileDir: join(dir, 'profil') }, live);
  t.after(async () => { await window.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const page = await window.page();
  await page.setContent('<input id="feld"><button disabled onclick="document.title=\'gedrückt\'">Buchen</button>');
  await page.locator('#feld').fill('halb ausgefüllt');
  const work = live.exclusive('bookReceipts', () => live.step('browser', 'Ich buche.', () => page.getByRole('button').click({ timeout: 20_000 })));
  await new Promise((r) => setTimeout(r, 300));
  const began = Date.now(), ended = assert.rejects(work);
  live.pause();
  await ended;
  assert.ok(Date.now() - began < 2000, 'sofort und nicht erst nach der Wartezeit des Klicks');
  live.resume();
  const again = await window.page();
  assert.equal(await again.locator('#feld').inputValue(), 'halb ausgefüllt');
  await again.evaluate(() => { document.querySelector('button')!.disabled = false; });
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual([await again.title(), again.context().pages().length], ['', 1]);
  assert.ok(live.activity.steps.every((s) => s.state !== 'failed'));
});

test('zwei Stopps kurz hintereinander: Ein neues Fenster geht erst auf, wenn das alte zu ist', { timeout: 60_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), live = new Live();
  const window = new LexwareWindow({ visible: false, profileDir: join(dir, 'profil') }, live, undefined, { ours: true });
  t.after(async () => { await window.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const old = (await window.page()).context().browser()!;
  const stillOpen: boolean[] = [];
  live.subscribe((event) => { if (event.type === 'activity' && event.activity.steps.at(-1)?.text.startsWith('Ich öffne') && event.activity.steps.at(-1)?.state === 'running') stillOpen.push(old.isConnected()); });
  for (let stops = 0; stops < 2; stops++) {
    const work = assert.rejects(live.exclusive('bookReceipts', () => new Promise((_, reject) => { live.signal!.addEventListener('abort', () => { reject(new Error('unterbrochen')); }); })));
    live.stop();
    await work;
  }
  assert.equal(await (await window.page()).evaluate(() => 1 + 1), 2);
  assert.ok(stillOpen.length > 0 && !stillOpen.includes(true), JSON.stringify(stillOpen));
});

test('ein verlorener Entwurf gilt nicht als angekommen, nur weil kurz davor ein anderer entstand', async (t) => {
  const logbook = new Logbook(':memory:'), made: { id: string; contactId: string; totalAmount: number; createdDate: string }[] = [];
  t.after(() => logbook.close());
  const tools = { api: { get: async () => ({ content: made }) }, logbook, inbox: '', page: async () => { throw new Error('unnötig'); } } as unknown as SettleTools;
  const intend = (salesKind: 'deliveryNote' | 'creditNote', grossCents: number) => logbook.entry(logbook.intend({ salesKind, contactId: 'k1', grossCents, subject: 'x', trigger: { kind: 'user', device: 'desktop' }, reason: '' }))!;
  const appears = (id: string, cents: number) => made.unshift({ id, contactId: 'k1', totalAmount: cents / 100, createdDate: new Date().toISOString() });
  const later = Date.now() + 3_600_000;

  const first = intend('deliveryNote', 0);
  appears('l1', 0);
  logbook.conclude(first.id, 'done');
  const second = intend('deliveryNote', 0);
  assert.equal((await settle(second, tools))!.outcome, 'unclear', 'der erste gehört zum ersten Eintrag');
  appears('l2', 0);
  assert.deepEqual(await settle(second, tools), { outcome: 'done', detail: 'Nachträglich geprüft.', id: 'l2' });

  made.length = 0;
  const credit = intend('creditNote', 1500);
  appears('g1', 1501);
  assert.equal(await settle(credit, tools, later), undefined, 'mit anderer Summe angelegt heißt nicht: nicht angelegt');
  made.length = 0;
  assert.equal((await settle(credit, tools, later))!.outcome, 'failed');
});

test('nach einem Stopp behauptet er nicht, die Änderung sei gebucht', async (t) => {
  const { live, logbook, workbench } = await setUp(t, () => false);
  t.mock.method(PublicApi.prototype, 'get', async () => { throw new Error('Lexware schweigt.'); });
  await assert.rejects(workbench.cancelCash({ id: 'x', date: '2026-12-01', name: 'Porto', purpose: '', cents: -100 } as never, 'Vertan'));
  const said = () => live.activity.steps.map((s) => s.text).join('\n');
  assert.match(said(), /Den neuen Stand konnte ich nicht holen/);
  assert.doesNotMatch(said(), /Die Änderung ist gebucht/);
  assert.equal(logbook.list().length, 0);
});

test('antwortet Lexware auf eine Änderung mit einer Störung, sieht er nach, ob sie ankam, und wiederholt nur, was fehlt', async (t) => {
  for (const arrived of [true, false]) {
    const { add, contacts, posts, logbook } = await setUp(t, (n, save, _req, res) => { if (n > 1) return false; if (arrived) save(); res.statusCode = 503; res.end('{}'); return true; });
    assert.equal(await add(), 'k1');
    assert.deepEqual([contacts.length, posts(), logbook.list().map((e) => e.outcome)], [1, arrived ? 1 : 2, arrived ? ['done'] : ['failed', 'done']]);
  }
});

test('hält der Nutzer an, während er auf die Anmeldung wartet, geht der Auftrag nach Weiter von vorn los', async (t) => {
  for (const goOn of [true, false]) {
    const live = new Live(undefined, { pace: quick });
    let tries = 0, signedIn = false;
    const heading = { filter: () => heading, first: () => heading, isVisible: async () => true };
    const page = { goto: async () => {}, locator: () => heading, url: () => (signedIn ? 'https://app.lexware.de/dashboard/' : 'https://app.lexware.de/login'), waitForTimeout: async () => { await new Promise((r) => setTimeout(r, 2)); } } as unknown as Page;
    const tools = { live, logbook: new Logbook(':memory:'), page: async () => page, checkReading: () => {}, loadReading: async () => { tries++; if (!signedIn) throw new NotSignedIn('Abgemeldet.'); } } as unknown as Tools;
    t.after(() => { tools.logbook.close(); });
    const job = new Workbench(tools).begin({ job: 'loadReading' });
    await until(() => live.activity.steps.some((s) => /melde dich/.test(s.text)));
    live.pause();
    signedIn = true;
    if (goOn) live.resume(); else live.stop();
    const { ok, stopped } = await job;
    assert.deepEqual([tries, stopped, ok], goOn ? [2, false, true] : [1, true, true]);
  }
});
