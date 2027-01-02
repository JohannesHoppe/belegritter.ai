import assert from 'node:assert/strict';
import { PaperStore } from '../src/storage/paperStore.ts';
import { mkdir, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { Server, type AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { MockLanguageModelV4 } from 'ai/test';
import type { Rule } from '../src/core/rules.ts';
import { Chat } from '../src/server/chat.ts';
import { serve } from '../src/server/http.ts';
import { Live, watchedApi } from '../src/server/live.ts';
import { Postbox } from '../src/server/postbox.ts';
import type { AiChoices, Prompt, BusinessInfo, TaxInfo } from '../src/server/protocol.ts';
import { Thinker } from '../src/server/thinker.ts';
import { OwnStore } from '../src/storage/ownStore.ts';
import { AboutStore } from '../src/server/aboutStore.ts';
import { RequestStore } from '../src/storage/requestStore.ts';
import type { ApiError, ChatPage, Inbox, Job, LiveEvent, LogRow, Mode, Overview, QuestionRow, ReceiptRow, Reports, RuleRow, SuggestionRow } from '../src/server/protocol.ts';
import type { PublicApi } from '../src/lexware/publicApi.ts';
import type { RebookPlan } from '../src/flow/rebook.ts';
import type { Template } from '../src/lexware/salesDraft.ts';
import type { DraftChange } from '../src/lexware/changeDraft.ts';
import type { ReceiptPair } from '../src/core/doubledReceipts.ts';
import type { DoubledReceipt } from '../src/lexware/deleteReceipt.ts';
import type { DraftView } from '../src/lexware/finishDraft.ts';
import type { InvoiceView } from '../src/lexware/correctInvoice.ts';
import type { MailPreview } from '../src/lexware/sendSales.ts';
import type { StandingPlan } from '../src/lexware/standingDraft.ts';
import { phonePath, phoneRoutes } from '../src/remote/host.ts';
import { readOnlyText, Workbench, type Tools } from '../src/server/workbench.ts';
import { ChatStore } from '../src/storage/chatStore.ts';
import { FollowUpStore } from '../src/storage/followUpStore.ts';
import { NoteStore } from '../src/storage/noteStore.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { PermissionStore } from '../src/storage/permissionStore.ts';
import { QuestionStore } from '../src/storage/questionStore.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';
import { TextStore } from '../src/storage/textStore.ts';
import type { ReturnPlan } from '../src/core/returned.ts';
import { NotSignedIn, type HiddenTransaction, type Transaction } from '../src/lexware/transactions.ts';
import type { Page } from 'playwright-core';
import { Stopped } from '../src/lexware/publicApi.ts';
import { testFolder } from './fixtures/testFolder.ts';

const rule: Rule = { type: 'book', name: 'Telefon', text: 'Turmfunk ist immer Telekommunikation.', when: { suppliers: ['Turmfunk'] }, category: 'Telekommunikation', autonomous: true };

async function setUp(t: TestContext, { mode = 'work' as Mode['mode'], more = [] as object[], gate = async () => {}, checkReading = () => {}, connected = true, aside = undefined as Tools['aside'], readFile = async () => '' } = {}) {
  const assets = await testFolder(t, async () => { await close(); chat.close(); for (const s of Object.values(stores)) s.close(); });
  await mkdir(join(assets, 'innen'));
  await writeFile(join(assets, 'index.html'), '<h1>Oberfläche</h1>');
  const live = new Live();
  const stores = { rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook: new Logbook(':memory:'), permissions: new PermissionStore(':memory:') };
  stores.permissions.set('betrieb', mode === 'work');
  const list = ['a', 'b'].map((id) => ({ id, voucherType: 'purchaseinvoice', voucherStatus: 'unchecked', voucherNumber: `T-${id}`, voucherDate: '2026-12-01T00:00:00.000+01:00', createdDate: '2026-12-01T00:00:00.000+01:00', updatedDate: '2026-12-01T00:00:00.000+01:00', contactName: 'Turmfunk', totalAmount: 39.9, currency: 'EUR', archived: false }) as object).concat(more);
  let seen = 0;
  let reminded = false;
  const taxes = new OwnStore(':memory:', 'taxes'), papers = new PaperStore(':memory:');
  const restart = () => new Workbench({
    ...stores, taxes, papers, live, ...(aside ? { aside } : {}), inbox: join(assets, 'ordner'), today: () => '2026-12-24', checkReading, loadReading: async () => {}, readFile, adaptTexts: async () => ({ left: [] }), page: () => Promise.reject(new Error('Kein Fenster im Test.')),
    api: watchedApi({
      get: async <T>(path: string) => {
        if (path === '/profile') return { companyName: 'Elektro Ritterberg', organizationId: 'betrieb' } as T;
        if (path === '/posting-categories') return [] as T;
        if (path.startsWith('/voucherlist')) return { content: path.includes('page=0') || !path.includes('page=') ? list : [], totalPages: 1, last: true } as T;
        if (path.startsWith('/contacts')) return { content: [...['Rabenpost', 'Rabenpost GmbH'].map((name, i) => ({ id: `k${i}`, archived: false, company: { name } })), { id: 'k9', archived: false, company: { name: 'Seilbahn Muster AG' }, addresses: { billing: [{ countryCode: 'CH' }] } }, { id: 'k10', archived: false, company: { name: 'Bergladen Muster GmbH' }, addresses: { billing: [{ countryCode: 'AT' }] } }], last: true } as T;
        if (path === '/invoices/r1') return { voucherStatus: 'overdue', voucherNumber: 'r1', voucherDate: '2026-11-30', dueDate: '2026-12-14', address: { name: 'Zugbrücke' }, taxConditions: { taxType: 'net' }, totalPrice: { currency: 'EUR', totalTaxAmount: 19 }, relatedVouchers: reminded ? [{ id: 'm', voucherType: 'dun' }] : [] } as T;
        if (path === '/invoices/eu') return { address: { name: 'Bergladen Muster GmbH', countryCode: 'AT' }, taxConditions: { taxType: 'intraCommunitySupply' }, lineItems: [{ name: 'Holzkisten' }] } as T;
        if (path.startsWith('/quotations/')) return { address: { name: 'Seilbahn Muster AG', countryCode: 'CH' }, lineItems: [{ name: path.endsWith('fern') ? 'Schulung remote' : 'Schulung' }] } as T;
        if (path === '/payments/r1') return { openAmount: 100 } as T;
        if (path === '/vouchers/m1') return { totalTaxAmount: 3.8 } as T;
        seen++;
        await gate();
        return { voucherStatus: 'unchecked', files: [], voucherItems: [] } as T;
      },
      post: async () => { reminded = true; return {}; },
      put: () => Promise.reject(new Error('Der Test schreibt nicht.')), download: () => Promise.reject(new Error('Keine Datei.')),
    } as unknown as PublicApi, live),
  });
  const workbench = restart();
  await workbench.start();
  const chat = new Chat({ store: new ChatStore(':memory:'), notes: new NoteStore(':memory:'), followUps: new FollowUpStore(':memory:'), workbench, live, today: () => '2026-12-24' });
  const access = { key: 'k', organizationId: 'betrieb' };
  const postbox = new Postbox({ app: { clientId: '1-a.apps.googleusercontent.com' }, access: { read: async () => access, write: async (value) => { Object.assign(access, value); } }, searches: { clear: () => {} }, changed: () => {}, signIn: async (_app, open) => { await open('https://accounts.google.com/x'); return new Promise(() => {}); } });
  const about = new AboutStore(new OwnStore(':memory:', 'business'));
  const requests = new RequestStore(':memory:'), prompts = new OwnStore(':memory:', 'prompt'), thinker = new Thinker({ access: { read: async () => access, write: async (value) => { Object.assign(access, value); } }, requests, prompts, local: { choices: async () => [], withRoom: async (m) => m.id }, build: () => ({ helper: new MockLanguageModelV4(), assistant: async () => '', reader: async () => ({ kind: 'invoice', ibans: [], positions: [] }) }), today: () => '2026-12-24', changed: () => {}, check: async ({ key }) => { if (key !== 'sk-gueltig-1') throw new Error('Mistral kennt diesen Schlüssel nicht.'); } });
  let left = new AbortController();
  const { url, ask, close } = await serve({ speech: { state: { state: 'ready' }, load: async () => {}, warm: () => {}, listen: async (sound) => `${sound.length} Werte, der erste ${sound[0]}` }, about: () => about, thinker, connection: { get ready() { return connected; }, get left() { return left.signal; }, setup: async () => ({ state: connected ? 'ready' : 'missing' }), open: async () => ({ state: 'ready' }), practise: async () => ({ state: 'ready' }), signIn: async () => ({ state: 'missing', waiting: 'signIn' }), cancel: async () => ({ state: 'missing' }), agree: () => ({ state: 'missing', waiting: 'create' }) }, postbox, workbench: () => workbench, chat: () => chat, live, assets });
  const origin = new URL(url).origin;
  const cookie = (await fetch(url, { redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0]!;
  const call = (path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) => fetch(origin + path, {
    ...(init.method ? { method: init.method } : {}), headers: { cookie, origin, ...init.headers }, ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  const get = async <T>(path: string) => await (await call(path)).json() as T;
  const idle = async () => { while (live.busy) await new Promise((r) => setTimeout(r, 5)); };
  const phone = (method: string, path: string, body?: unknown) => ask({ method, path, signal: AbortSignal.timeout(5000), ...(body === undefined ? {} : { type: 'application/json', body: body instanceof Uint8Array ? new Uint8Array(body) : new TextEncoder().encode(JSON.stringify(body)) }) });
  const leave = () => { connected = false; left.abort(); left = new AbortController(); };
  return { phone, leave, chat, list, restart, workbench, live, stores, origin, url, cookie, call, get, idle, seen: () => seen };
}

test('niemand sonst bedient Belegritter: Geheimnis, Herkunft und Adresse müssen stimmen', async (t) => {
  const { origin, call, cookie } = await setUp(t);
  assert.equal((await fetch(`${origin}/api/overview`)).status, 401);
  assert.equal((await fetch(`${origin}/`)).status, 401);
  assert.equal((await fetch(`${origin}/start?key=falsch`, { redirect: 'manual' })).status, 401);
  assert.equal((await call('/api/stop', { method: 'POST', headers: { origin: 'https://fremd.example' } })).status, 403);
  // Eine fremde Webadresse, die auf diesen Rechner zeigt.
  const status = await new Promise((resolve) => request(`${origin}/api/overview`, { headers: { host: 'fremd.example', cookie } }, (r) => { r.resume(); resolve(r.statusCode); }).end());
  assert.equal(status, 403);
  const page = await call('/regeln');
  assert.match(await page.text(), /Oberfläche/);
  assert.match(page.headers.get('content-security-policy')!, /default-src 'none'/);
  for (const path of ['/..%2f..%2fpackage.json', '/%2e%2e/package.json', '/fehlt.js', '/api/unbekannt', '/api/questions/x']) assert.equal((await call(path)).status, 404, path);
  assert.equal((await call('/api/jobs', { method: 'POST', body: { job: 'allesLoeschen' } })).status, 400);
});

test('Gesprochenes kommt als Text zurück, ohne schon abgeschickt zu sein', async (t) => {
  const { origin, cookie, get } = await setUp(t);
  const send = (body: Uint8Array<ArrayBuffer>) => fetch(`${origin}/api/speech`, { method: 'POST', headers: { cookie, origin }, body });
  assert.deepEqual(await get('/api/speech'), { state: 'ready' });
  assert.deepEqual(await (await send(new Uint8Array(Int16Array.of(-7, 3).buffer))).json(), { text: '2 Werte, der erste -7' });
  assert.equal((await send(new Uint8Array(3))).status, 400);
  assert.equal((await send(new Uint8Array(10_000_000))).status, 413);
  assert.deepEqual((await get<{ messages: unknown[] }>('/api/chat')).messages, []);
});

test('erreichbar ist der Server nur von diesem Rechner, und das Geheimnis bleibt im Browser', async (t) => {
  const listen = t.mock.method(Server.prototype, 'listen');
  const { url, call } = await setUp(t);
  const addresses = listen.mock.calls.map((c) => ((c.this as Server).address() as AddressInfo).address);
  assert.deepEqual(addresses, ['127.0.0.1']);
  const start = await fetch(url, { redirect: 'manual' });
  assert.match(start.headers.get('set-cookie')!, /^belegritter-\d+=[\w-]{43}; HttpOnly; SameSite=Strict; Path=\/$/);
  assert.equal((await call('/')).headers.get('content-security-policy'), "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'");
});

test('Dateien der Oberfläche kommen mit Länge und auf Wunsch stückweise, sonst spielt Safari keinen Film', async (t) => {
  const { call } = await setUp(t), whole = '<h1>Oberfläche</h1>', size = Buffer.byteLength(whole);
  const part = async (range?: string) => { const res = await call('/', { headers: range ? { Range: range } : {} }); return [res.status, res.headers.get('content-length'), res.headers.get('content-range'), await res.text()]; };
  assert.deepEqual(await part(), [200, `${size}`, null, whole]);
  assert.deepEqual(await part('bytes=0-3'), [206, '4', `bytes 0-3/${size}`, '<h1>']);
  assert.deepEqual(await part('bytes=-5'), [206, '5', `bytes ${size - 5}-${size - 1}/${size}`, '</h1>']);
  assert.equal((await part('bytes=4-'))[3], whole.slice(4));
  assert.deepEqual((await part(`bytes=${size}-`)).slice(0, 3), [416, null, `bytes */${size}`]);
});

test('vor der Verbindung mit Lexware gibt es nur die Einrichtung', async (t) => {
  const { call, get } = await setUp(t, { connected: false });
  assert.deepEqual(await get('/api/setup'), { state: 'missing' });
  for (const path of ['overview', 'receipts', 'log', 'events']) assert.equal((await (await call(`/api/${path}`)).json() as ApiError).code, 'setup', path);
  assert.equal((await call('/api/jobs', { method: 'POST', body: { job: 'signIn' } })).status, 409);
  for (const key of ['kurz', 'zwei Wörter hier', 'zeile\numbruch-dazwischen']) assert.equal((await call('/api/setup', { method: 'POST', body: { key } })).status, 400, key);
  assert.equal((await call('/api/setup', { method: 'POST', body: { key: ' erfundener-schluessel ' } })).status, 200);
  // Die KI und das Geschäft kommen zuerst dran.
  assert.equal((await call('/api/business', { method: 'POST', body: { trades: ['laden'], text: '' } })).status, 200);
  assert.deepEqual((await get('/api/business') as BusinessInfo).trades, ['laden']);
  assert.deepEqual([await get('/api/assistant'), (await call('/api/providers')).status, (await call('/api/prompt')).status], [{ state: 'off' }, 200, 409]);
  assert.deepEqual(await (await call('/api/setup', { method: 'POST', body: { signIn: true } })).json(), { state: 'missing', waiting: 'signIn' });
  assert.deepEqual(await (await call('/api/setup', { method: 'POST', body: { agree: 'https://agb.lexware.de/erfunden' } })).json(), { state: 'missing', waiting: 'create' });
  assert.equal((await call('/api/setup', { method: 'POST', body: { agree: true } })).status, 400);
  assert.deepEqual(await (await call('/api/setup', { method: 'POST', body: { signIn: false } })).json(), { state: 'missing' });
});

test('Belege ansehen: Stand vorher und nachher, Schritte laufen mit', async (t) => {
  const { call, get, idle, live, stores } = await setUp(t);
  const before = await get<Overview>('/api/overview');
  assert.deepEqual([before.stage, before.open.receipts, before.signedIn], ['work', 2, 'unknown']);
  assert.deepEqual((await get<ReceiptRow[]>('/api/receipts')).map((r) => r.state), ['waiting', 'waiting']);
  const events: LiveEvent[] = [];
  t.after(live.subscribe((e) => events.push(e)));
  assert.equal((await call('/api/jobs', { method: 'POST', body: { job: 'bookReceipts' } })).status, 202);
  await idle();
  assert.deepEqual((await get<ReceiptRow[]>('/api/receipts')).map((r) => r.state), ['question', 'question']);
  const [question] = await get<QuestionRow[]>('/api/questions');
  assert.match(question!.doubts.join(' '), /Nicht gelesen/);
  assert.equal(question!.proposal, undefined);
  assert.equal((await call(`/api/questions/${question!.id}`, { method: 'POST', body: { answer: 'leave' } })).status, 204);
  assert.equal((await call(`/api/questions/${question!.id}`, { method: 'POST', body: { answer: 'leave' } })).status, 409);
  // Der andere Beleg wartet auf eine Antwort und zählt deshalb nur bei den Rückfragen.
  assert.deepEqual((await get<Overview>('/api/overview')).open, { receipts: 0, questions: 1, transactions: 0, left: 1 });
  assert.ok(events.some((e) => e.type === 'activity' && e.activity.running?.job === 'answer'));
  assert.ok(events.some((e) => e.type === 'activity' && e.activity.steps.some((s) => s.channel === 'api' && s.state === 'running')));
  assert.ok(events.some((e) => e.type === 'changed' && e.what.includes('questions')));
  assert.deepEqual(await get<LogRow[]>('/api/log'), []);
  assert.equal(stores.questions.open().length, 1);
});

test('nur angesehen heißt nicht gefragt: Der Beleg lässt sich danach noch buchen', async (t) => {
  const { call, get, idle } = await setUp(t);
  const run = async (job: string) => { await call('/api/jobs', { method: 'POST', body: { job } }); await idle(); };
  await run('previewReceipts');
  assert.deepEqual((await get<ReceiptRow[]>('/api/receipts')).map((r) => r.state), ['doubtful', 'doubtful']);
  const seen = await get<Overview>('/api/overview');
  assert.deepEqual([seen.open.questions, seen.open.receipts, seen.transactionsRead], [0, 2, false]);
  await run('bookReceipts');
  assert.deepEqual((await get<ReceiptRow[]>('/api/receipts')).map((r) => r.state), ['question', 'question']);
});

test('ein Umsatz, zu dem es nichts zu bestätigen gibt, bleibt unberührt', async (t) => {
  const { call, live } = await setUp(t);
  assert.equal((await (await call('/api/transactions/u-1', { method: 'POST', body: { shown: 'x' } })).json() as ApiError).code, 'settled');
  assert.equal(live.busy, false);
});

test('ein einzelner Beleg: der andere bleibt liegen', async (t) => {
  const { call, get, idle, seen } = await setUp(t);
  assert.equal((await call('/api/jobs', { method: 'POST', body: { job: 'readTransactions', receipt: 'b' } })).status, 400);
  assert.equal((await call('/api/jobs', { method: 'POST', body: { job: 'bookReceipts', receipt: 'b' } })).status, 202);
  await idle();
  assert.equal(seen(), 1);
  assert.deepEqual((await get<ReceiptRow[]>('/api/receipts')).map((r) => [r.id, r.state]), [['a', 'waiting'], ['b', 'question']]);
});

test('Stopp: der angefangene Beleg läuft zu Ende, der nächste beginnt nicht', async (t) => {
  let release = () => {};
  const { call, idle, live, seen } = await setUp(t, { gate: () => new Promise<void>((r) => { release = r; }) });
  await call('/api/jobs', { method: 'POST', body: { job: 'bookReceipts' } });
  while (seen() === 0) await new Promise((r) => setTimeout(r, 5));
  const second = await call('/api/jobs', { method: 'POST', body: { job: 'previewReceipts' } });
  assert.deepEqual([second.status, (await second.json() as ApiError).code], [409, 'busy']);
  await call('/api/stop', { method: 'POST' });
  assert.equal(live.activity.running!.stopping, true);
  release();
  await idle();
  assert.equal(seen(), 1);
  assert.match(live.activity.steps.at(-1)!.text, /Angehalten/);
  assert.doesNotThrow(() => new Live().mayContinue());
  assert.throws(() => live.mayContinue(), Stopped);
});

test('Halt und Weiter: Der Auftrag beginnt von vorn, und was schon geprüft ist, prüft er kein zweites Mal', async (t) => {
  let release = () => {};
  const { call, idle, live, seen, stores } = await setUp(t, { gate: () => new Promise<void>((r) => { release = r; }) });
  await call('/api/jobs', { method: 'POST', body: { job: 'bookReceipts' } });
  while (seen() === 0) await new Promise((r) => setTimeout(r, 5));
  assert.equal((await call('/api/pause', { method: 'POST' })).status, 204);
  release();
  while (!/Angehalten/.test(live.activity.steps.at(-1)!.text)) await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 20));
  const before = seen();
  assert.deepEqual([before, live.activity.paused, live.activity.works.map((w) => w.job)], [1, true, ['bookReceipts']]);
  assert.equal((await call('/api/resume', { method: 'POST' })).status, 204);
  const free = setInterval(() => { release(); }, 5);
  t.after(() => { clearInterval(free); });
  await idle();
  assert.ok(seen() > before, 'er hat weitergemacht');
  const touched = stores.logbook.list().map((e) => ('voucherId' in e ? e.voucherId : ''));
  assert.equal(new Set(touched).size, touched.length, 'kein Beleg zweimal gebucht');
});

test('ohne Texterkennung beginnt er gar nicht erst, statt zu jedem Beleg zu fragen', async (t) => {
  const { call, idle, live, seen, stores } = await setUp(t, { checkReading: () => { throw new Error('Die Texterkennung ist noch nicht eingerichtet.'); } });
  await call('/api/jobs', { method: 'POST', body: { job: 'bookReceipts' } });
  await idle();
  assert.deepEqual([seen(), stores.questions.open().length], [0, 0]);
  assert.deepEqual([live.activity.steps.at(-1)!.state, live.activity.steps.at(-1)!.text], ['failed', 'Die Texterkennung ist noch nicht eingerichtet.']);
});

test('bei „Nur ansehen“ ändert er nichts', async (t) => {
  const { call, get, idle } = await setUp(t, { mode: 'read' });
  assert.equal((await get<Overview>('/api/overview')).stage, 'read');
  assert.equal((await (await call('/api/transactions/u-1', { method: 'POST', body: { shown: 'x' } })).json() as ApiError).code, 'readOnly');
  for (const job of ['bookReceipts', 'linkTransactions']) assert.equal((await (await call('/api/jobs', { method: 'POST', body: { job } })).json() as ApiError).code, 'readOnly');
  assert.equal((await call('/api/jobs', { method: 'POST', body: { job: 'previewReceipts' } })).status, 202);
  await idle();
  assert.deepEqual(await get<QuestionRow[]>('/api/questions'), []);
});

test('auch eine Runde, die er von sich aus dreht, ändert bei „Nur ansehen“ nichts und bucht bei „Arbeiten“', async (t) => {
  for (const mode of ['read', 'work'] as const) {
    const { workbench, stores, seen } = await setUp(t, { mode });
    const { ok, asked } = await workbench.round();
    assert.deepEqual([ok, seen() > 0], [true, true], 'er hat Belege gelesen');
    assert.equal(asked + stores.logbook.list().length > 0, mode === 'work');
  }
});

test('Umsätze sieht sich eine Runde nie im Fenster des Nutzers an, und die fehlende Anmeldung meldet sie nur einmal', async (t) => {
  for (const mode of ['read', 'work'] as const) {
    let asides = 0;
    // `page` scheitert im Test immer. Benutzte die Runde das Fenster des Nutzers, ginge sie schief.
    const { workbench } = await setUp(t, { mode, aside: async (work) => {
      asides++;
      return work({ goto: async () => { throw new NotSignedIn('Abgemeldet.'); }, waitForResponse: async () => ({}) } as unknown as Page);
    } });
    const first = await workbench.round(), second = await workbench.round();
    assert.deepEqual([first.ok, first.signedOut, second.ok, second.signedOut, asides], [true, true, true, undefined, 2], mode);
    assert.equal(workbench.overview().signedIn, false);
  }
});

test('vom Bericht von PayPal nimmt er nur, was er lesen kann, und eine unbekannte Vorschau liest er nicht ein', async (t) => {
  const { origin, cookie, call } = await setUp(t);
  const refused = await fetch(`${origin}/api/paypal/draft`, { method: 'POST', headers: { cookie, origin }, body: 'Datum,Betrag\n01.10.2026,5' });
  const { code, message } = await refused.json() as ApiError;
  assert.deepEqual([refused.status, code], [409, 'file']);
  assert.match(message, /In der PayPal-Datei fehlt/);
  const unknown = await call('/api/paypal', { method: 'POST', body: { draft: 'gibt-es-nicht', account: 'PayPal' } });
  assert.deepEqual([unknown.status, (await unknown.json() as ApiError).code], [409, 'unknownDraft']);
});

/** Was in Lexware etwas ändert oder einen Entwurf dafür vorbereitet, je mit einem Aufruf. Ein neuer öffentlicher Name am Arbeitsplatz gehört hierher oder zu `harmless`. */
const changing: Record<string, (workbench: Workbench, question: number) => unknown> = {
  answer: (w, question) => w.answer(question, { answer: 'book' }),
  tellReceipt: (w, question) => w.tellReceipt(question, { taxPercent: 0, what: 'Eier' }),
  readAgain: (w, question) => w.readAgain(question),
  planAnswer: (w, question) => w.planAnswer(question),
  confirmTransaction: (w) => w.confirmTransaction('u-1', 'x'),
  bookPrivate: (w) => w.bookPrivate('u-1', 'x'),
  splitPrivate: (w) => w.splitPrivate('u-1', 100, 100),
  splitLoan: (w) => w.splitLoan('u-1', 100, 500),
  bookReturn: (w) => w.bookReturn({ plan: {} as ReturnPlan<Transaction>, was: [], onlyBack: false }),
  bookPayout: (w) => w.bookPayout({ payout: {} as Transaction, entries: [], feeCents: 0 }, 'without'),
  cashSide: (w) => w.cashSide('u-1'),
  bookTransits: (w) => w.bookTransits([['u-1']], false),
  bookTogether: (w) => w.bookTogether(['u-1'], 'Privatentnahmen'),
  rebook: (w) => w.rebook({} as RebookPlan, 'Buch das um'),
  draftStanding: (w) => w.draftStanding({} as StandingPlan),
  linkPayment: (w) => w.linkPayment('u-1', ['v-1'], { leftCents: 0, discountCents: 0 }),
  release: (w) => w.release('u-1', []),
  hideTransactions: (w) => w.hideTransactions([]),
  planContactEdit: async (w) => w.planContactEdit('k1', {}),
  planNewContact: async (w) => w.planNewContact({ name: 'x', role: 'customer' }, {}),
  saveContact: (w) => w.saveContact({ name: 'x', changes: [], hints: [], body: {} }),
  archiveContacts: (w) => w.archiveContacts([], false),
  showAgain: (w) => w.showAgain({} as HiddenTransaction),
  prepareTransfers: (w) => w.prepareTransfers([{ voucherId: 'a', supplier: 'Turmfunk', transfer: { recipient: 'Turmfunk', iban: '', cents: 100, purpose: '' } }]),
  remind: (w) => w.remind('r1'),
  planReminder: (w) => w.planReminder('r1', { kind: 'reminder', feeCents: 0 }),
  viewInvoice: (w) => w.viewInvoice('r1'),
  planOwn: (w) => w.planOwn({ date: '2026-12-01', cents: 100, what: 'a', payee: 'b', why: 'c' }, 'Porto'),
  bookOwn: (w) => w.bookOwn({ own: { date: '2026-12-01', cents: 100, what: 'a', payee: 'b', why: 'c' }, category: 'Porto', number: 'x', begun: false }),
  planTaxReceipts: (w) => w.planTaxReceipts(),
  bookTaxReceipt: (w) => w.bookTaxReceipt({ rate: { tax: 'income', day: '2026-12-10', cents: 50000 }, number: 'Einkommensteuer-2026-12-10', name: 'Einkommensteuer', payee: 'Finanzamt', begun: false }),
  planTrip: (w) => w.planTrip({ km: 1, date: '2026-12-01', route: 'a', hours: '', why: 'b', deposit: true }),
  planTakings: (w) => w.planTakings({ date: '2026-12-01', cash: { at19: 100, at7: 0, untaxed: 0, tips: 0 }, card: { at19: 0, at7: 0, untaxed: 0, tips: 0 }, provider: '' }),
  bookTakings: (w) => w.bookTakings({ takings: { date: '2026-12-01', cash: { at19: 100, at7: 0, untaxed: 0, tips: 0 }, card: { at19: 0, at7: 0, untaxed: 0, tips: 0 }, provider: '' }, vouchers: [] }),
  bookTrip: (w) => w.bookTrip({ trip: { km: 1, date: '2026-12-01', route: 'a', hours: '', why: 'b', deposit: true }, number: 'x', begun: false, others: [] }),
  enterCash: (w) => w.enterCash({ date: '2026-12-01', cents: 1, for: { category: 'x', note: '' } }),
  cancelCash: (w) => w.cancelCash({ id: 'k1', date: '2026-12-01', name: '', purpose: '', cents: -1 }, 'Falsch'),
  undoPrivate: (w) => w.undoPrivate({ voucherId: 'r1', cents: 1, date: '2026-12-01' }),
  payPrivately: (w) => w.payPrivately('r1', 1, '2026-12-01'),
  cancelInvoice: (w) => w.cancelInvoice({} as InvoiceView, ''),
  markQuote: (w) => w.markQuote({ id: 'q1', number: 'AG-1', customer: 'Burg Zinne', as: 'rejected' }),
  writeOff: (w) => w.writeOff('d5', 23800, 'Insolvenz'),
  draftFollowUp: (w) => w.draftFollowUp({} as InvoiceView, { kind: 'copy' }),
  viewTemplate: (w) => w.viewTemplate({ id: 'r1', kind: 'invoice' }),
  draftLikeLast: (w) => w.draftLikeLast({} as Template, { id: 'k1', name: 'x' }, {}),
  viewDraft: (w) => w.viewDraft({ id: 'r1', kind: 'invoice' }),
  planDraftChange: (w) => w.planDraftChange({ id: 'x', kind: 'invoice', wish: '', fields: { change: [], remove: [], add: [] } }),
  changeDraft: (w) => w.changeDraft({} as DraftChange),
  finishDraft: (w) => w.finishDraft({} as DraftView, []),
  deleteDraft: (w) => w.deleteDraft({} as DraftView),
  viewDoubled: (w) => w.viewDoubled({} as ReceiptPair),
  deleteReceipt: (w) => w.deleteReceipt({ drop: { names: [''] } } as DoubledReceipt),
  previewMail: (w) => w.previewMail({ id: 'r1', kind: 'invoice' }),
  sendMail: (w) => w.sendMail({} as MailPreview),
  viewSource: (w) => w.viewSource({ id: 'a-1', type: 'quotation' }, 'invoice'),
  projects: (w) => w.projects('downPayment', () => true),
  planDownPayment: async (w) => w.planDownPayment({ cents: 1, free: true }, { customer: 'Burg' }),
  planClosing: async (w) => w.planClosing({ id: 'a-1', type: 'quotation', number: 'AG-1', customer: 'Burg', grossCents: 1 }),
  createProjectInvoice: (w) => w.createProjectInvoice({ project: { id: 'a-1', type: 'quotation', number: 'AG-1', customer: 'Burg', grossCents: 1 }, contactId: 'k', lines: [], deducted: [], claimCents: 1 }),
  previewComplaint: async (w) => w.previewComplaint({ voucherId: 'v', supplier: 'Turmfunk', number: 'TF-1' }),
  sendComplaint: (w) => w.sendComplaint({ voucherId: 'v', supplier: 'Turmfunk', number: 'TF-1', version: 1, to: ['x'], subject: '', text: '', attachments: [] }),
  planSeries: async (w) => w.planSeries('r-1', { interval: 'monatlich', first: '2027-01-01' }),
  changeSeries: (w) => w.changeSeries({ id: 's1', customer: 'Burg', grossCents: 1, rhythm: 'monatlich', sends: false }),
  createSeries: (w) => w.createSeries({ interval: 'monatlich', first: '2027-01-01', invoiceId: 'r-1', number: 'RE-1', contactId: 'k', customer: 'Burg', grossCents: 1, lines: [] }, false),
  carryForward: (w) => w.carryForward({ id: 'a-1', type: 'quotation' }, 'invoice', 100),
  proposeSales: (w) => w.proposeSales({ kind: 'invoice', customer: 'Zugbrücke', items: [] }, ''),
  readPaypal: (w) => w.readPaypal(new Uint8Array()),
  importPaypal: (w) => w.importPaypal('entwurf', 'PayPal'),
  createSales: (w) => w.createSales('entwurf'),
};
/** Liest nur oder legt nur auf diesem Rechner etwas ab. */
const harmless = [
  'pitfalls', 'look', 'remarks', 'series', 'noPrivate', 'smallBusiness', 'limitNotice', 'taxFree', 'spent', 'reviewTaxes', 'outlook', 'companyFacts', 'tariffWarning', 'over', 'bookedBefore', 'soldItems', 'subscriptionFacts', 'orderedSubscription', 'rereadCompany', 'sums', 'leftOpen', 'privatelyPaid', 'ownPayment',
  'start', 'adaptTexts', 'names', 'imprint', 'stage', 'setMode', 'mayBookAlone', 'perhapsBooked', 'remarkPayments', 'overview', 'receipts', 'justBooked', 'inbox', 'moveInbox', 'mailState', 'addToInbox', 'questions', 'askAgain', 'transactions', 'transits', 'planReturn', 'planPayout', 'planLink', 'companyName', 'balances', 'cashEntered', 'cashBook', 'paymentsFor', 'letters', 'splittable', 'withoutReceipt', 'contactCards', 'countDocuments', 'doubled', 'doubles', 'unassigned', 'hiddenTransactions', 'receiptsLike', 'documentsLike', 'transactionsLike', 'viewDocument', 'documentFile', 'situation', 'planRebook', 'fetchBwa', 'planStanding', 'planTransfers', 'setTaxNumber', 'assignedTo', 'viewAssigned',
  'rules', 'draftRule', 'categories', 'draftItems', 'saveRule', 'openFor', 'bookRules', 'planRuleFix', 'fixRule', 'trustRule', 'suggestions', 'answerSuggestion', 'removeRule', 'reports', 'handover', 'sources', 'setTaxShare', 'taxes', 'setTaxes', 'readTaxNotice', 'missingTaxReceipts', 'setFiler', 'taxNotices', 'log', 'settleEntry', 'bookings', 'freshen', 'unbooked', 'vat',
  // Ändert nur bei *Arbeiten* etwas, siehe den Test darunter.
  'round',
];
/** `begin` hat je Auftrag einen Eintrag. Einen vergessenen meldet die Typprüfung. */
const jobs: Record<Job, 'changes' | 'reads'> = {
  uploadReceipts: 'changes', bookReceipts: 'changes', fetchFromBank: 'changes', linkTransactions: 'changes', reviewBookings: 'changes', exportMonth: 'changes',
  loadReading: 'reads', signIn: 'reads', checkTariff: 'reads', checkSubscription: 'reads', previewReceipts: 'reads', readTransactions: 'reads', suggestRules: 'reads', readMonth: 'reads', checkBooks: 'reads', searchMail: 'reads', searchAmazon: 'reads', collectBinder: 'reads',
};

test('„Nur ansehen“ sperrt jeden Weg, der in Lexware etwas ändert, und kein neuer bleibt unbemerkt', async (t) => {
  const names = Object.getOwnPropertyNames(Workbench.prototype).filter((n) => !['constructor', 'begin'].includes(n));
  assert.deepEqual(names.sort(), [...Object.keys(changing), ...harmless].sort(), 'jeder öffentliche Name steht in genau einer Liste');
  const { workbench, stores, live } = await setUp(t, { mode: 'read' });
  const { id } = stores.questions.ask({ id: 'a', kind: 'invoice', supplier: 'Turmfunk', grossCents: 3990, ibans: [], positions: [] }, { action: 'ask', shares: [], questions: [{ reason: 'amount', message: 'ungewöhnlich' }] });
  for (const [name, run] of Object.entries(changing)) await assert.rejects(async () => run(workbench, id), { code: 'readOnly' }, name);
  for (const job of (Object.keys(jobs) as Job[]).filter((j) => jobs[j] === 'changes')) assert.throws(() => workbench.begin({ job, month: '2026-11' }), { code: 'readOnly' }, job);
  assert.deepEqual([live.busy, stores.logbook.list(), stores.questions.open().length], [false, [], 1]);
  for (const job of (Object.keys(jobs) as Job[]).filter((j) => jobs[j] === 'reads')) {
    // Ob der Auftrag gelingt, ist hier gleich: Er darf beginnen.
    assert.notEqual((await workbench.begin({ job, month: '2026-11', binder: { from: '2026-11', to: '2026-11' } })).text, readOnlyText, job);
  }
});

test('eine Rückfrage bringt mit, was der Beleg zu Steuer und Zahlung sagt', async (t) => {
  const { workbench, stores } = await setUp(t);
  for (const id of ['a', 'b']) stores.questions.ask({ id, kind: 'invoice', supplier: 'Turmfunk', grossCents: 3990, ibans: [], positions: [] }, { action: 'ask', shares: [], questions: [{ reason: 'amount', message: 'ungewöhnlich' }] });
  stores.texts.put('a', 'datei-1', 'Turmfunk\nGesamtbetrag 39,90 €\nWird per Lastschrift eingezogen.');
  assert.deepEqual(workbench.questions().map((q) => q.remarks), [['Wird per Lastschrift eingezogen.'], undefined]);
});

test('umschalten gilt sofort, nur für diesen Betrieb und nicht mitten in einem Auftrag', async (t) => {
  let open = () => {};
  const gate = new Promise<void>((resolve) => { open = resolve; });
  const { call, get, idle, stores, live } = await setUp(t, { mode: 'read', gate: () => gate });
  const stage = async () => (await get<Overview>('/api/overview')).stage;
  const toggle = (body: object) => call('/api/mode', { method: 'POST', body });
  assert.equal((await toggle({ mode: 'work' })).status, 204);
  assert.deepEqual([await stage(), stores.permissions.mayWork('betrieb'), stores.permissions.mayWork('anderer')], ['work', true, false]);
  assert.equal((await toggle({ mode: 'alles' })).status, 400);
  await call('/api/jobs', { method: 'POST', body: { job: 'previewReceipts' } });
  assert.equal(live.busy, true);
  assert.equal((await (await toggle({ mode: 'read' })).json() as ApiError).code, 'busy');
  open();
  await idle();
  assert.equal((await toggle({ mode: 'read' })).status, 204);
  assert.deepEqual([await stage(), stores.permissions.mayWork('betrieb')], ['read', false]);
});

test('eine Regel gilt erst, wenn sie gespeichert ist, und nur einmal', async (t) => {
  const { call, get, workbench } = await setUp(t), rules = () => get<RuleRow[]>('/api/rules');
  const first = workbench.draftRule(rule);
  assert.match(first.meaning, /Telekommunikation/);
  assert.deepEqual(await rules(), []);
  const { id } = workbench.saveRule({ draft: first.draft });
  assert.throws(() => workbench.saveRule({ draft: first.draft }), /nicht mehr/);
  assert.equal(workbench.draftRule(rule).sameAs, id);
  // Dieselbe Regel, nun aber ohne Rückfrage: Dann tritt sie an die Stelle der alten.
  workbench.trustRule(id, false);
  const trusted = workbench.draftRule({ ...rule, autonomous: true });
  assert.deepEqual([trusted.trusts, trusted.sameAs], [id, undefined]);
  workbench.saveRule({ draft: trusted.draft, replaces: id });
  assert.deepEqual((await rules()).map((r) => [r.id, r.autonomous]), [[id, true]]);
  assert.equal((await call(`/api/rules/${id}`, { method: 'DELETE' })).status, 204);
  assert.deepEqual(await rules(), []);
});

test('Belege aus der Oberfläche kommen in den Ordner, Falsches und Riesiges nicht', async (t) => {
  const { origin, cookie, get } = await setUp(t);
  const add = (name: string, content: Buffer<ArrayBuffer>) => fetch(`${origin}/api/inbox?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { cookie, origin }, body: content });
  assert.deepEqual((await get<Inbox>('/api/inbox')).waiting, []);
  // Größer als jede andere Anfrage sein darf.
  assert.equal((await add('März.pdf', Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(50_000)]))).status, 201);
  assert.equal((await add('foto.heic', Buffer.from('x'))).status, 409);
  assert.equal((await add('riesig.pdf', Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(5_000_000)]))).status, 413);
  // Auch bei einer viel zu großen Datei kommt der Grund an, statt dass die Verbindung abreißt.
  assert.match(await (await add('riesig.pdf', Buffer.alloc(40_000_000))).text(), /größer als 5 MB/);
  assert.equal((await add('', Buffer.from('%PDF-'))).status, 400);
  assert.deepEqual((await get<Inbox>('/api/inbox')).waiting, ['März.pdf']);
});

test('eine Regel ersetzen und ihr das selbstständige Buchen erlauben', async (t) => {
  const { call, get, stores, workbench } = await setUp(t);
  stores.rules.add({ ...rule, text: 'Turmfunk ist immer Porto.', category: 'Porto', autonomous: false } as Rule);
  const [old] = await get<RuleRow[]>('/api/rules');
  assert.equal(old!.autonomous, false);
  const { draft } = workbench.draftRule(rule);
  assert.throws(() => workbench.saveRule({ draft, replaces: 99 }));
  workbench.saveRule({ draft, replaces: old!.id });
  assert.deepEqual((await get<RuleRow[]>('/api/rules')).map((r) => [r.id, r.text]), [[old!.id, rule.text]]);
  assert.equal((await (await call(`/api/rules/${old!.id}`, { method: 'POST', body: { autonomous: false } })).json() as RuleRow).autonomous, false);
  assert.match((await get<RuleRow[]>('/api/rules'))[0]!.meaning, /zeige ich dir vorher/);
  assert.equal((await (await call(`/api/rules/${old!.id}`, { method: 'POST', body: { autonomous: true } })).json() as RuleRow).autonomous, true);
  const [trusted] = await get<RuleRow[]>('/api/rules');
  assert.equal(trusted!.autonomous, true);
  assert.doesNotMatch(trusted!.meaning, /zeige ich dir vorher/);
});

test('Vorschläge: Angenommenes wird zur Regel, Abgelehntes kommt nicht wieder', async (t) => {
  const { call, get } = await setUp(t);
  const [first, second, ...rest] = await get<SuggestionRow[]>('/api/suggestions');
  assert.equal(first!.source, 'catalog');
  assert.equal((await call(`/api/suggestions/${first!.id}`, { method: 'POST', body: { accept: true } })).status, 204);
  assert.equal((await call(`/api/suggestions/${second!.id}`, { method: 'POST', body: { accept: false } })).status, 204);
  assert.equal((await call(`/api/suggestions/${second!.id}`, { method: 'POST', body: { accept: false } })).status, 409);
  assert.deepEqual((await get<SuggestionRow[]>('/api/suggestions')).map((s) => s.id), rest.map((s) => s.id));
  assert.deepEqual((await get<RuleRow[]>('/api/rules')).map((r) => r.text), [first!.text]);
});

test('ans Handy gehen keine Bilder vom Lexware-Fenster, auch nicht das letzte, am Rechner bleiben sie', async (t) => {
  const { call, phone, live } = await setUp(t);
  live.show('TEVUWlRFUw==', 800, 600);
  const until = async (response: Response, word: string) => {
    const reader = response.body!.getReader();
    let text = '';
    while (!text.includes(word)) { const { done, value } = await reader.read(); assert.ok(!done, text); text += new TextDecoder().decode(value); }
    await reader.cancel();
    return text;
  };
  // Auch mit einem Wunsch in der Adresse bleibt es dabei.
  const [there, here] = await Promise.all([phone('GET', '/api/events?pictures=true'), call('/api/events')]);
  live.show('TkVVRVM=', 800, 600);
  live.note('local', 'Schritt in Worten');
  const [onPhone, atComputer] = await Promise.all([until(there, 'Schritt in Worten'), until(here, 'Schritt in Worten')]);
  assert.doesNotMatch(onPhone, /"frame"|TEVUWlRFUw|TkVVRVM|"browserOpen":true/);
  assert.match(atComputer, /"browserOpen":true[^]*TEVUWlRFUw[^]*TkVVRVM/);
});

test('verlässt der Rechner den Betrieb, endet der offene Strom des Handys, und einen neuen gibt es erst wieder mit Lexware', async (t) => {
  const { call, phone, live, leave } = await setUp(t);
  const open = await phone('GET', '/api/events'), here = (await call('/api/events')).body!.getReader();
  leave();
  live.note('local', 'schon der nächste Betrieb');
  assert.doesNotMatch(await open.text(), /nächste Betrieb/);
  assert.equal((await phone('GET', '/api/events')).status, 409);
  let text = '';
  while (!text.includes('nächste Betrieb')) text += new TextDecoder().decode((await here.read()).value);
  await here.cancel();
});

test('was am Rechner bleibt, erreicht kein Handy, weder über die Liste noch am Server', async (t) => {
  const { phone, stores } = await setUp(t, { mode: 'read' });
  for (const area of ['mode', 'setup', 'phones', 'assistant', 'mail', 'prompt', 'business', 'subscription', 'reports', 'taxes', 'paypal']) {
    for (const path of [`/api/${area}`, `/api/${area}/x`]) for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.equal(phonePath(method, path), undefined, `${method} ${path}`);
      assert.equal((await phone(method, path, { mode: 'work' })).status, 403, `${method} ${path}`);
    }
  }
  for (const [method, path] of [['GET', '/api/phones'], ['GET', '/api/prompt'], ['GET', '/api/requests'], ['GET', '/api/providers'], ['GET', '/api/signin'], ['POST', '/api/inbox/folder'], ['GET', '/'], ['GET', '/start']] as const) {
    assert.equal(phonePath(method, path), undefined, path);
    assert.notEqual((await phone(method, path)).status, 200, path);
  }
  assert.equal(stores.permissions.mayWork('betrieb'), false);
});

/** Jeder Weg vom Handy, der nicht nur liest. `changes`: ändert etwas in Lexware oder schickt etwas an die KI. `own`: ändert nur etwas auf diesem Rechner. */
const fromPhone: Record<string, { kind: 'changes' | 'own'; path: string; body?: unknown }> = {
  'POST questions/:id': { kind: 'changes', path: 'questions/1', body: { answer: 'book' } },
  'POST reading/:id': { kind: 'changes', path: 'reading/1', body: { agreed: true } },
  'POST reminders/:id': { kind: 'changes', path: 'reminders/r1', body: {} },
  'POST transactions/:id': { kind: 'changes', path: 'transactions/u-1', body: { shown: 'x' } },
  'POST jobs': { kind: 'changes', path: 'jobs', body: { job: 'bookReceipts' } },
  'POST chat': { kind: 'changes', path: 'chat', body: { press: 'bookReceipts' } },
  'POST chat/:id': { kind: 'changes', path: 'chat/1', body: { yes: true } },
  'POST suggestions/:id': { kind: 'own', path: 'suggestions/1', body: { accept: false } },
  'POST log/:id': { kind: 'own', path: 'log/1', body: { happened: true } },
  'POST rules/:id': { kind: 'own', path: 'rules/1', body: { autonomous: false } },
  'POST inbox': { kind: 'own', path: 'inbox?name=x.txt', body: new Uint8Array(3) },
  'POST speech': { kind: 'own', path: 'speech', body: new Uint8Array(4) },
  'POST speech/:id': { kind: 'own', path: 'speech/warm' },
  'POST pause': { kind: 'own', path: 'pause' }, 'POST resume': { kind: 'own', path: 'resume' }, 'POST stop': { kind: 'own', path: 'stop' },
  'DELETE notes/:id': { kind: 'own', path: 'notes/1' }, 'DELETE followUps/:id': { kind: 'own', path: 'followUps/1' }, 'DELETE rules/:id': { kind: 'own', path: 'rules/1' },
};

test('„Nur ansehen“ gilt auch vom Handy: Jeder Weg ist eingeordnet, und was etwas ändert, wird abgelehnt', async (t) => {
  assert.deepEqual(phoneRoutes.filter((r) => !r.startsWith('GET ')).sort(), Object.keys(fromPhone).sort(), 'jeder Weg vom Handy steht in der Liste');
  const { phone, stores, chat, idle, get } = await setUp(t);
  // Ein Knopf meldet kein „denkt“, seine Antwort kommt aber erst nach dem Blick in den Ordner.
  const said = async () => { for (const end = Date.now() + 3000; ; await new Promise((r) => setTimeout(r, 5))) { await chat.settled(); await idle(); const last = (await get<ChatPage>('/api/chat')).messages.at(-1)!; if (last.by === 'ritter') return last; assert.ok(Date.now() < end, `keine Antwort auf: ${last.text}`); } };
  // Diese Frage stammt noch aus der Zeit, als er arbeiten durfte.
  // Nur wenn eine Regel einen dieser Belege allein buchen darf, fragt er vorher. Sonst sieht er sie sich erst an.
  stores.rules.add(rule);
  await phone('POST', '/api/chat', { press: 'bookReceipts' });
  const waiting = await said();
  assert.equal(waiting.state, 'waiting');
  stores.permissions.set('betrieb', false);
  const { id } = stores.questions.ask({ id: 'a', kind: 'invoice', supplier: 'Turmfunk', grossCents: 3990, ibans: [], positions: [] }, { action: 'ask', shares: [], questions: [{ reason: 'amount', message: 'ungewöhnlich' }] });
  for (const [route, { kind, path, body }] of Object.entries(fromPhone)) {
    const [method, area] = route.split(' ') as [string, string], inChat = area.startsWith('chat');
    const answer = await phone(method, `/api/${area === 'chat/:id' ? `chat/${waiting.id}` : area === 'questions/:id' ? `questions/${id}` : path}`, body);
    if (inChat) for (const end = Date.now() + 3000; (await said()).text !== readOnlyText; await new Promise((r) => setTimeout(r, 10))) assert.ok(Date.now() < end, `${route}: ${(await said()).text}`);
    else if (kind === 'changes') assert.deepEqual([answer.status, (await answer.json() as ApiError).code], [409, 'readOnly'], route);
    else assert.ok(answer.status < 500, `${route} ${answer.status}`);
    // Das nächste Nein zählt nur, wenn es neu ist.
    if (inChat) await phone('POST', '/api/chat', { press: 'openQuestions' });
    if (inChat) assert.notEqual((await said()).text, readOnlyText);
  }
  for (const job of (Object.keys(jobs) as Job[]).filter((j) => jobs[j] === 'changes')) assert.equal((await (await phone('POST', '/api/jobs', { job, ...(job === 'exportMonth' ? { month: '2026-11' } : {}) })).json() as ApiError).code, 'readOnly', job);
  await idle();
  assert.deepEqual([stores.logbook.list(), stores.questions.open().length], [[], 1]);
});

test('Zahlungserinnerung: nur für überfällige Rechnungen, danach steht sie im Logbuch', async (t) => {
  const listed = (id: string, dueDate: string) => ({ id, voucherType: 'invoice', voucherStatus: 'open', voucherNumber: id, voucherDate: '2026-11-30', createdDate: '2026-11-30', dueDate, contactName: 'Zugbrücke', totalAmount: 119, openAmount: 100, archived: false });
  const { call, get } = await setUp(t, { more: [listed('r1', '2026-12-14'), listed('r2', '2026-12-31')] });
  const reminders = async () => (await get<Reports>('/api/reports')).invoices.map((i) => [i.id, i.reminder]);
  assert.deepEqual(await reminders(), [['r1', 'possible'], ['r2', undefined]]);
  assert.equal((await call('/api/reminders/r2', { method: 'POST', body: {} })).status, 409);
  assert.equal((await call('/api/reminders/r1', { method: 'POST', body: {} })).status, 204);
  assert.deepEqual(await reminders(), [['r1', 'done'], ['r2', undefined]]);
  assert.deepEqual((await get<LogRow[]>('/api/log')).map((e) => [e.change, e.outcome]), [['Zahlungserinnerung als Entwurf', 'done']]);
  assert.equal((await call('/api/reminders/r1', { method: 'POST', body: {} })).status, 409);
});

test('Berichte: offene Rechnungen sofort, Monat und Bestand auf Wunsch, auch wenn nur gelesen werden darf', async (t) => {
  const listed = (id: string, voucherType: string, voucherStatus: string, totalAmount: number, openAmount: number, day: string) => ({ id, voucherType, voucherStatus, voucherNumber: id, voucherDate: day, createdDate: day, dueDate: '2026-12-14', contactName: 'Zugbrücke', totalAmount, openAmount, archived: false });
  const { call, get, idle } = await setUp(t, { mode: 'read', more: [listed('r1', 'invoice', 'overdue', 119, 100, '2026-11-30'), listed('m1', 'purchaseinvoice', 'paid', 23.8, 0, '2026-11-02')] });
  const start = await get<Reports>('/api/reports');
  assert.deepEqual(start, { invoices: [{ id: 'r1', customer: 'Zugbrücke', number: 'r1', due: '2026-12-14', openCents: 10000, grossCents: 11900, daysOverdue: 10 }], months: ['2026-11'], outlook: { read: false, costs: [], monthlyCents: 0, dueCents: 0 } });
  assert.equal((await (await call('/api/reminders/r1', { method: 'POST', body: {} })).json() as ApiError).code, 'readOnly');
  for (const wrong of [{ job: 'readMonth' }, { job: 'readMonth', month: '2026-13' }, { job: 'checkBooks', month: '2026-11' }, { job: 'collectBinder' }, { job: 'collectBinder', binder: { from: '2026-11', to: '2026-10' } }]) assert.equal((await call('/api/jobs', { method: 'POST', body: wrong })).status, 400);

  assert.equal((await call('/api/jobs', { method: 'POST', body: { job: 'readMonth', month: '2026-11' } })).status, 202);
  await idle();
  const { month } = await get<Reports>('/api/reports');
  assert.deepEqual([month?.income, month?.expenses, month?.vatCents, month?.profitCents, month?.reserveCents], [{ count: 1, grossCents: 11900, taxCents: 1900 }, { count: 1, grossCents: 2380, taxCents: 380 }, 1520, 8000, undefined]);
  assert.deepEqual(month?.todos.map((t) => t.kind), ['unread']);
  assert.equal((await call('/api/reports', { method: 'POST', body: { incomeTaxPercent: 30 } })).status, 204);
  assert.equal((await get<Reports>('/api/reports')).month?.reserveCents, 1520 + 2400);
  assert.equal((await call('/api/reports', { method: 'POST', body: { incomeTaxPercent: 130 } })).status, 400);

  await call('/api/jobs', { method: 'POST', body: { job: 'checkBooks' } });
  await idle();
  assert.deepEqual((await get<Reports>('/api/reports')).findings?.map((f) => f.kind), ['contacts', 'unchecked']);
});

test('eine Regel mit Frist meldet sich auf der Übersicht und verstummt, wenn sie gelöscht ist', async (t) => {
  const { stores, get, call } = await setUp(t);
  const { id } = stores.rules.add({ type: 'expect', name: 'Miete', text: 'Die Miete an Zinne muss bis zum 24. bezahlt sein.', payees: ['Zinne'], dueDay: 24 });
  const { missing } = await get<Overview>('/api/overview');
  assert.deepEqual(missing, [{ id, overdue: false, message: 'Ob die Zahlung an Zinne schon raus ist, weiß ich noch nicht, fällig ist sie am 24.12.2026. Hol die Umsätze, dann sehe ich nach.' }]);
  assert.equal((await call(`/api/rules/${id}`, { method: 'DELETE' })).status, 204);
  assert.deepEqual((await get<Overview>('/api/overview')).missing, []);
});

test('vor dem Buchen fragt er nur, wenn eine Regel einen der Belege allein buchen dürfte', async (t) => {
  const { stores, workbench } = await setUp(t);
  assert.equal(workbench.mayBookAlone(['Turmfunk']), false, 'ohne Regeln');
  stores.rules.add({ ...rule, autonomous: false });
  assert.equal(workbench.mayBookAlone(['Turmfunk']), false);
  stores.rules.add(rule);
  assert.deepEqual([['Turmfunk Deutschland GmbH'], ['Zinne', 'Turmfunk'], ['Zinne'], []].map((names) => workbench.mayBookAlone(names)), [true, true, false, true]);
  stores.rules.add({ ...rule, name: 'Porto', when: { words: ['Briefmarken'] } });
  assert.equal(workbench.mayBookAlone(['Zinne']), true, 'eine Regel ohne Namen passt auf jeden');
});

test('ob jemand anders alte Belege gebucht haben kann, fragt er nur, solange er selbst nie gebucht hat und kein Stichtag gilt', async (t) => {
  const { stores, workbench } = await setUp(t);
  assert.equal(workbench.perhapsBooked(['2026-11-02', '2026-12-04']), undefined, 'der Vormonat ist gewöhnlicher Rückstand');
  assert.equal(workbench.perhapsBooked([]), undefined);
  assert.equal(workbench.perhapsBooked(['2026-12-04', '2026-07-03']), '2026-07-03');
  stores.rules.add({ type: 'ask', name: 'Kanzlei', text: 'Bis Juni hat die Kanzlei gebucht', when: { before: '2026-07-01' } });
  assert.equal(workbench.perhapsBooked(['2026-07-03']), undefined);
});

test('das Gespräch: ein Knopf, eine Antwort, ein Ja nur einmal', async (t) => {
  const { call, get, idle, stores } = await setUp(t);
  assert.equal((await call('/api/chat', { method: 'POST', body: { text: '  ' } })).status, 400);
  for (const body of [{ press: 'erfunden' }, { press: 'release' }, { press: 'release', transaction: '' }, { press: 'fromCash' }, { press: 'remember' }, { press: 'exportMonth', month: 'gestern' }, { text: 'Hallo', press: 'bookReceipts' }]) assert.equal((await call('/api/chat', { method: 'POST', body })).status, 400, JSON.stringify(body));
  const send = async (body: object) => {
    assert.equal((await call('/api/chat', { method: 'POST', body })).status, 201);
    // Ein Knopf meldet kein „denkt“, seine Antwort kommt aber auch erst nach dem Blick in den Ordner.
    for (;;) { const page = await get<ChatPage>('/api/chat'), last = page.messages.at(-1)!; if (!page.thinking && last.by === 'ritter') return last; }
  };
  assert.equal((await send({ text: 'Was liegt an?' })).page, 'assistant', 'ohne Assistenten sagt er, was fehlt');
  // Nur wenn eine Regel einen dieser Belege allein buchen darf, fragt er vorher. Sonst sieht er sie sich erst an.
  stores.rules.add(rule);
  const question = await send({ press: 'bookReceipts' });
  assert.equal(question.state, 'waiting');
  assert.equal((await call(`/api/chat/${question.id}`, { method: 'POST', body: { yes: true } })).status, 204);
  await idle();
  assert.equal((await call(`/api/chat/${question.id}`, { method: 'POST', body: { yes: true } })).status, 409);
  const { messages } = await get<ChatPage>('/api/chat');
  assert.equal(messages.at(-1)!.page, 'questions');
  assert.equal(messages.at(-1)!.text, '2 Belege angesehen, noch nichts davon gebucht.');
  assert.equal((await get<ChatPage>('/api/chat?search=anlie')).messages.length, 0);
  assert.equal((await get<ChatPage>(`/api/chat?before=${messages[1]!.id}`)).messages.length, 1);
});

test('Anmerkungen nimmt er nur an, solange ein Mitschnitt läuft', async (t) => {
  const { call } = await setUp(t);
  assert.equal((await call('/api/remarks', { method: 'POST', body: { text: 'Gut.', page: '/' } })).status, 404);
  assert.equal((await call('/api/seen', { method: 'POST', body: { did: 'click', page: '/' } })).status, 404);
});

test('was früher gebucht wurde, steht auch nach einem Neustart unter den erledigten Belegen', async (t) => {
  const { stores, list, restart } = await setUp(t);
  const items = (category: string) => [{ category, taxPercent: 19, grossCents: 1190, taxCents: 190 }];
  const write = (voucherId: string, category: string) => stores.logbook.conclude(stores.logbook.intend({
    voucherId, subject: 'Rabenpost', trigger: { kind: 'user', device: 'desktop' }, reason: 'Test',
    before: { status: 'unchecked', grossCents: 1190, contact: 'Rabenpost', items: [] }, after: { status: 'open', grossCents: 1190, contact: 'Rabenpost', items: items(category) },
  }), 'done');
  write('a', 'Bürobedarf');
  write('a', 'Porto');
  write('b', 'Porto');
  Object.assign(list[0]!, { voucherStatus: 'open' });
  const again = restart();
  await again.start();
  assert.deepEqual(again.receipts().map((r) => [r.id, r.state, r.reason.replace(/\s/g, ' ')]), [
    ['b', 'waiting', 'Noch nicht angesehen.'], ['a', 'booked', 'Gebucht: Porto 11,90 € (19 %)'],
  ], 'b steht in Lexware wieder auf ungeprüft und wartet deshalb');
  assert.deepEqual(again.justBooked(), []);
});

test('ein Beleg, um den sich der Nutzer selbst kümmert, bleibt in der Liste und zählt auch nach einem Neustart nicht als offen', async (t) => {
  const { call, get, idle, restart } = await setUp(t);
  await call('/api/jobs', { method: 'POST', body: { job: 'bookReceipts' } });
  await idle();
  const [question] = await get<QuestionRow[]>('/api/questions');
  await call(`/api/questions/${question!.id}`, { method: 'POST', body: { answer: 'leave' } });
  const states = (rows: ReceiptRow[]) => rows.map((r) => r.state).sort();
  assert.deepEqual(states(await get<ReceiptRow[]>('/api/receipts')), ['left', 'question']);
  const again = restart();
  await again.start();
  assert.deepEqual(states(again.receipts()), ['left', 'question']);
  assert.deepEqual(again.overview().open, { receipts: 0, questions: 1, transactions: 0, left: 1 });
});

test('was ein Absturz unterbrochen hat, steht nach dem Neustart als unklar im Logbuch, mit der Bitte nachzusehen', async (t) => {
  const { restart, stores: { logbook } } = await setUp(t);
  const common = { subject: 'x', trigger: { kind: 'user', device: 'desktop' }, reason: '' } as const;
  logbook.intend({ ...common, month: '2026-11' });
  logbook.intend({ ...common, bankAccounts: ['Geschäftskonto'] });
  logbook.intend({ ...common, salesKind: 'invoice', contactId: 'k1', grossCents: 100 });
  logbook.intend({ ...common, invoiceId: 'r1', openCents: 100 });
  await restart().start();
  assert.deepEqual(logbook.list().map((e) => [e.outcome, /beendet\. Sieh bitte in Lexware nach/.test(e.detail ?? '')]), [['unclear', true], ['unclear', true], ['unclear', true], ['unclear', false]], 'die Erinnerung klärt er später selbst auf');
  await restart().start();
  assert.equal(logbook.interrupted().length, 0);
});

test('fehlt einem Beleg die Steuer, scheitert der Monat mit Grund, und die Berichte gehen weiter', async (t) => {
  const { call, get, idle, live } = await setUp(t, { more: [{ id: 'ohne', voucherType: 'purchaseinvoice', voucherStatus: 'paid', voucherNumber: 'N-1', voucherDate: '2026-11-05', createdDate: '2026-11-05', contactName: 'Rabenpost', totalAmount: 20, currency: 'EUR', archived: false }] });
  assert.equal((await call('/api/jobs', { method: 'POST', body: { job: 'readMonth', month: '2026-11' } })).status, 202);
  await idle();
  assert.ok(live.activity.steps.some((s) => /Rabenpost, Nr\. N-1/.test(s.text)), JSON.stringify(live.activity.steps));
  assert.equal((await call('/api/reports')).status, 200);
  assert.equal((await get<Reports>('/api/reports')).month, undefined);
});

test('Postfach: verbinden geht ohne jede Eingabe, die Anmeldung geht bei Google weiter', async (t) => {
  const { phone, call, get } = await setUp(t);
  assert.deepEqual(await get('/api/mail'), { state: 'off' });
  assert.deepEqual(await (await call('/api/mail', { method: 'POST', body: {} })).json(), { state: 'waiting', url: 'https://accounts.google.com/x' });
  assert.deepEqual([await get('/api/mail'), await (await phone('GET', '/api/mail')).json()], [{ state: 'waiting', url: 'https://accounts.google.com/x' }, { state: 'waiting' }], 'die Adresse der Anmeldung bleibt am Rechner');
  assert.deepEqual(await (await call('/api/mail', { method: 'DELETE' })).json(), { state: 'off' });
});

test('Betriebsart: eine Auswahl, eigene Worte, und nur was es gibt', async (t) => {
  const { get, call } = await setUp(t), send = (body: unknown) => call('/api/business', { method: 'POST', body });
  const { choices, ...empty } = await get('/api/business') as BusinessInfo;
  assert.deepEqual(empty, { trades: [], text: '' });
  assert.ok(choices.some((c) => c.id === 'friseur' && c.name.startsWith('Friseur')));
  assert.equal((await send({ trades: ['friseur', 'kurse'], text: ' Ich vermiete zwei Stühle. ' })).status, 200);
  assert.deepEqual(await get('/api/business'), { trades: ['friseur', 'kurse'], text: 'Ich vermiete zwei Stühle.', choices });
  assert.equal((await send({ trades: ['raumfahrt'], text: '' })).status, 400);
  assert.equal((await send({ trades: [], text: '' })).status, 200);
  assert.deepEqual(await get('/api/business'), { trades: [], text: '', choices });
});

test('Steuertermine: vier je Steuer, ein Jahr ersetzt nur sich selbst, und Falsches kommt nicht hinein', async (t) => {
  const { get, call } = await setUp(t), send = (body: unknown) => call('/api/taxes', { method: 'POST', body });
  const first = await get('/api/taxes') as TaxInfo;
  assert.equal(first.year, '2027', 'nach dem letzten Termin im Dezember geht es ums nächste Jahr');
  assert.deepEqual(first.days['2027']!.income, ['2027-03-10', '2027-06-10', '2027-09-10', '2027-12-10']);
  assert.deepEqual([first.rates, first.filer], [[], undefined]);
  const rate = { tax: 'income', day: '2026-12-10', cents: 50_000 };
  assert.equal((await send({ year: '2026', rates: [rate], filer: 'advisor' })).status, 200);
  assert.equal((await send({ year: '2027', rates: [{ ...rate, day: '2027-03-10' }], filer: 'advisor' })).status, 200);
  const both = await get('/api/taxes') as TaxInfo;
  assert.deepEqual([both.rates.map((r) => r.day), both.filer], [['2026-12-10', '2027-03-10'], 'advisor']);
  assert.equal((await send({ year: '2027', rates: [] })).status, 200);
  assert.deepEqual((await get('/api/taxes') as TaxInfo).rates.map((r) => r.day), ['2026-12-10']);
  for (const wrong of [{ year: '2027', rates: [rate] }, { year: '2026', rates: [{ ...rate, cents: 0 }] }, { year: '2026', rates: [{ ...rate, cents: 1.5 }] }, { year: '2026', rates: [{ ...rate, day: '2026-02-30' }] }, { year: '2026', rates: [], filer: 'bank' }]) assert.equal((await send(wrong)).status, 400, JSON.stringify(wrong));
});

test('Steuerbescheid: aufgehoben wird er erst beim Speichern, und ohne Raten verschwindet er wieder', async (t) => {
  const { get, call, origin, cookie } = await setUp(t, { readFile: async () => 'Vorauszahlungen zur Einkommensteuer 2027\n10.03.2027  500,00 €' });
  const read = (body: string) => fetch(`${origin}/api/taxes/draft`, { method: 'POST', headers: { cookie, origin }, body });
  const save = (rates: unknown[], notice?: string[]) => call('/api/taxes', { method: 'POST', body: { year: '2027', rates, ...(notice ? { notice } : {}) } });
  const kept = async () => (await get('/api/taxes') as TaxInfo).papers, rate = { tax: 'income', day: '2027-03-10', cents: 50_000 };
  assert.equal((await save([rate], ['income'])).status, 409, 'ohne gelesenen Bescheid gibt es nichts aufzuheben');
  await read('%PDF-1.4 Bescheid');
  assert.deepEqual(await kept(), []);
  assert.equal((await save([rate], ['income'])).status, 200);
  assert.deepEqual(await kept(), [{ tax: 'income', year: '2027' }]);
  assert.equal((await save([{ ...rate, cents: 60_000 }])).status, 200);
  assert.equal((await kept()).length, 1, 'ein anderer Betrag ändert am Bescheid nichts');
  await save([]);
  assert.deepEqual(await kept(), []);
});

test('Steuerbescheid: liest die Vorauszahlungen, merkt sich nichts und sagt, warum eine Datei nicht geht', async (t) => {
  let text: string | undefined = 'Vorauszahlungen zur Einkommensteuer 2027\n10.03.2027  500,00 €\n10.06.2027  500,00  700,00';
  const { get, origin, cookie } = await setUp(t, { readFile: async () => { if (text === undefined) throw new Error('Das PDF ließ sich nicht lesen.'); return text; } });
  const send = () => fetch(`${origin}/api/taxes/draft`, { method: 'POST', headers: { cookie, origin }, body: 'Datei' });
  assert.deepEqual(await (await send()).json(), { rates: [{ tax: 'income', day: '2027-03-10', cents: 50_000 }], unsure: [{ tax: 'income', day: '2027-06-10' }] });
  assert.deepEqual((await get('/api/taxes') as TaxInfo).rates, []);
  text = undefined;
  const failed = await send();
  assert.equal(failed.status, 409);
  assert.match(JSON.stringify(await failed.json()), /nicht lesen/);
});

test('Startprompt: vorausgefüllt, änderbar, und ein leeres Feld heißt zurück zum Standard', async (t) => {
  const { get, call } = await setUp(t), send = (text: string) => call('/api/prompt', { method: 'POST', body: { text } });
  const { text, usual } = await get('/api/prompt') as Prompt;
  assert.equal(text, usual);
  assert.match(usual, /^Du bist der Belegritter/);
  const long = 'ä'.repeat(20_000);
  assert.deepEqual(await (await send(long)).json(), { text: long, usual });
  assert.equal((await send(`${long}ä`)).status, 400);
  assert.deepEqual(await get('/api/prompt'), { text: long, usual });
  assert.deepEqual(await (await send('  ')).json(), { text: usual, usual });
});

test('Assistent: ohne Zustimmung und gültigen Schlüssel geht er nicht an, und trennen lässt er sich jederzeit', async (t) => {
  const { get, call } = await setUp(t);
  const send = (body: object) => call('/api/assistant', { method: 'POST', body });
  assert.deepEqual(await get('/api/assistant'), { state: 'off' });
  const choices = await get('/api/providers') as AiChoices, { id: provider, models } = choices.cloud.find((c) => c.id === 'mistral')!, choice = { provider, model: models[0]!.id };
  assert.equal((await send({ ...choice, key: 'sk-gueltig-1' })).status, 400);
  assert.equal((await send({ ...choice, provider: 'fremd', key: 'sk-gueltig-1', agreed: true })).status, 400);
  const wrong = await send({ ...choice, key: 'sk-falsch-123', agreed: true });
  assert.deepEqual([wrong.status, (await wrong.json() as { code: string }).code], [409, 'aiKey']);
  const on = { state: 'on', provider, modelId: choice.model, model: models[0]!.name, company: 'Mistral', contract: 'https://legal.mistral.ai/terms/data-processing-addendum', spent: 0 };
  assert.deepEqual(await (await send({ ...choice, key: 'sk-gueltig-1', agreed: true })).json(), on);
  assert.equal((await (await send({ ...choice, model: 'mistral-5-flash', agreed: true })).json() as { modelId: string }).modelId, 'mistral-5-flash', 'beim selben Anbieter ohne neuen Schlüssel');
  assert.deepEqual(await get('/api/requests'), []);
  assert.equal((await call('/api/requests/7')).status, 409);
  assert.deepEqual(await (await call('/api/assistant', { method: 'DELETE' })).json(), { state: 'off' });
});

test('eine steuerfreie Lieferung ins EU-Ausland erinnert an den Nachweis der Ankunft', async (t) => {
  const { workbench } = await setUp(t, { more: [{ id: 'eu', voucherType: 'invoice', voucherStatus: 'open', voucherNumber: 'eu', voucherDate: '2026-12-10T00:00:00.000+01:00', createdDate: '2026-12-10T00:00:00.000+01:00', updatedDate: '2026-12-10T00:00:00.000+01:00', contactName: 'Bergladen Muster GmbH', totalAmount: 900, openAmount: 900, currency: 'EUR', archived: false }] });
  assert.deepEqual((await workbench.pitfalls()).filter((p) => ['ankunft_eu', 'reise_ausland'].includes(p.topic)).map((p) => p.key), ['ankunft:bergladen muster gmbh:2026']);
});

test('ein offenes Angebot an einen Kunden in der Schweiz erinnert an die A1-Bescheinigung, solange die Reise noch bevorsteht', async (t) => {
  const quote = (id: string, contactName: string, day: string) => ({ id, voucherType: 'quotation', voucherStatus: 'open', voucherNumber: id, voucherDate: `${day}T00:00:00.000+01:00`, createdDate: `${day}T00:00:00.000+01:00`, updatedDate: `${day}T00:00:00.000+01:00`, contactName, totalAmount: 900, openAmount: 900, currency: 'EUR', archived: false });
  const { workbench } = await setUp(t, { more: [quote('q1', 'Seilbahn Muster AG', '2026-12-10'), quote('q2', 'Rabenpost', '2026-12-11')] });
  const [first, ...others] = (await workbench.pitfalls()).filter((p) => p.topic === 'reise_ausland');
  assert.match(first!.text, /^Seilbahn Muster AG sitzt in der Schweiz/);
  assert.deepEqual(others, []);
  const remote = await setUp(t, { more: [quote('fern', 'Seilbahn Muster AG', '2026-12-10')] });
  assert.deepEqual((await remote.workbench.pitfalls()).filter((p) => p.topic === 'reise_ausland'), [], 'wer nicht hinfährt, braucht nichts');
  const late = await setUp(t, { more: [quote('q1', 'Seilbahn Muster AG', '2026-10-01')] });
  assert.deepEqual((await late.workbench.pitfalls()).filter((p) => p.topic === 'reise_ausland'), [], 'ein altes Angebot führt zu keiner Reise mehr');
});
