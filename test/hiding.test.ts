import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { findDoubles } from '../src/core/doubled.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { hideTransaction, readHidden, readTransactions, resolveMovements, showAgain, type Transaction } from '../src/lexware/transactions.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { Live } from '../src/server/live.ts';
import { Workbench } from '../src/server/workbench.ts';
import { pending } from './fixtures/watchedLogbook.ts';

const row = (id: string, state: Transaction['state'], more: Partial<Transaction> = {}): Transaction => ({ id, state, account: 'Burgbank', date: '2026-12-22', name: 'Kistenwerk', purpose: 'Miete', cents: -4711, ...more });
const pairs = (rows: Transaction[], loose = false) => findDoubles(rows, loose).doubles.map((d) => `${d.hide.id}<${d.keep.id}`);

test('doppelt ist nur, was auf demselben Konto mit gleichem Tag, Betrag und Namen steht; Zugeordnetes bleibt', () => {
  assert.deepEqual(pairs([row('a', 'open'), row('b', 'assigned')]), ['a<b']);
  assert.deepEqual(pairs([row('a', 'open'), row('b', 'suggested'), row('c', 'open', { name: 'KISTENWERK ' })]), ['a<b', 'c<b']);
  for (const other of [{ account: 'PayPal' }, { date: '2026-12-23' }, { cents: 4711 }, { name: 'Turmfunk' }]) assert.deepEqual(pairs([row('a', 'open'), row('b', 'open', other)], true), []);
  const purposes = [row('a', 'open'), row('b', 'open', { purpose: 'Miete Dezember' })];
  assert.deepEqual([pairs(purposes), pairs(purposes, true)], [[], ['b<a']]);
  const fixed = findDoubles([row('a', 'assigned'), row('b', 'partial')]);
  assert.deepEqual([fixed.doubles, fixed.stuck.map((r) => r.id)], [[], ['b']]);
});

type Fake = { rows: (Transaction & { hidden?: true })[]; /** Lexware tut nichts. */ ignore?: boolean; /** So lange zeigt der Filter noch die Zeilen von vorher. */ stale?: number; /** Wie beim Lexware Geschäftskonto. */ without?: boolean; /** Beim wievielten Laden der Seite Lexware einen Vorschlag macht. */ suggestAt?: number; note?: string };
let browser: OpenBrowser, dir: string, page: Page, fake: Fake = { rows: [] }, watched: Logbook, clicks: string[] = [];
const html = () => `<!doctype html><meta charset="utf-8"><h1>Finanzen</h1><button onclick="tab='open';draw(true);setTimeout(draw, ${fake.stale ?? 0})">Umsätze zuordnen<span>2</span></button><button>Alle Umsätze</button>
<div role="combobox" aria-labelledby="transaction-type-label" onclick="list.hidden=false">Umsatztyp wählen</div><div id="list" hidden><div role="option" onclick="list.hidden=true;setTimeout(() => { tab='hidden';draw(); }, ${fake.stale ?? 0})">Ausgeblendete Umsätze</div></div>
<div role="grid"><div class="MuiDataGrid-virtualScroller" id="all"></div></div><p id="count"></p><p id="none"></p><div id="bar"></div><div id="d"></div>
<script>const rows = ${JSON.stringify(fake.rows)}; let tab = 'all';
const euro = (c) => (c / 100).toFixed(2).replace('.', ',') + '\\u00a0€', day = (d) => d.split('-').reverse().join('.');
const send = async (what, id, note = '') => { await fetch('/tun?was=' + what + '&id=' + id + '&note=' + encodeURIComponent(note)); d.innerHTML = ''; };
const windowOf = (title, r, more) => { d.innerHTML = '<div role="dialog"><h2>' + title + '</h2><h4>' + r.name + '</h4><h4>' + euro(r.cents) + '</h4><p>' + day(r.date) + '</p>' + more + '</div>'; };
const suggestion = (id) => windowOf('Umsatz zuordnen', rows.find((r) => r.id === id), '<button onclick="send(\\'ablehnen\\',\\'' + id + '\\')">ablehnen</button><button>annehmen</button>');
const hiddenOne = (id) => windowOf('Ausgeblendeter Umsatz', rows.find((r) => r.id === id), '<button onclick="send(\\'ein\\',\\'' + id + '\\')">einblenden</button>');
const pick = (id) => { bar.innerHTML = '<p>Du hast <b>einen Umsatz</b> ausgewählt.</p><button>kategorisieren</button><button onclick="menu.hidden=false"></button><div id="menu" hidden>${fake.without ? '' : '<button onclick="ask()">ausblenden</button>'}</div>'; window.chosen = id; };
const ask = () => { d.innerHTML = '<div role="dialog"><h2>Umsätze ausblenden?</h2><textarea name="ignoreReason"></textarea><button>abbrechen</button><button onclick="send(\\'aus\\', chosen, document.querySelector(\\'textarea\\').value)">ausblenden</button></div>'; };
const draw = (stale) => { const part = rows.filter((r) => stale ? !r.hidden : tab === 'hidden' ? r.hidden : !r.hidden && (tab === 'all' || r.state === 'open'));
  count.textContent = part.length ? '1–' + part.length + ' von ' + part.length : ''; none.textContent = part.length ? '' : 'Es wurden keine Umsätze gefunden.';
  all.innerHTML = part.map((r) => '<div role="row" data-id="' + r.id + '"' + (r.hidden ? ' onclick="hiddenOne(\\'' + r.id + '\\')"' : '') + '>' + (tab === 'open' ? '<input type="checkbox" onchange="pick(\\'' + r.id + '\\')">' : '') + '<div data-field="account"><div aria-label="' + r.account + '"></div></div><div data-field="recipientOrSenderName"><p>' + r.name + '</p><div><p>' + day(r.date) + '</p><p>' + r.purpose + '</p></div></div><div data-field="amount"><h4>' + euro(r.cents) + '</h4></div><div data-field="assignment">' + (r.hidden ? '<p>Ausgeblendet</p>' : r.state === 'suggested' ? '<h4 onclick="suggestion(\\'' + r.id + '\\')">Miete/Pacht</h4><button aria-label="Vorschlag annehmen"></button>' : r.state === 'assigned' ? '<p>1 Zuordnung</p>' : r.cents === 0 ? '<p>Ausblenden</p>' : '<p>Manuell zuordnen</p>') + '</div></div>').join(''); }; draw();</script>`;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname !== '/tun' && fake.suggestAt !== undefined && --fake.suggestAt === 0) fake.rows[0]!.state = 'suggested';
    if (pathname === '/konto') return route.fulfill({ json: { organizationId: 'o' } });
    if (pathname !== '/tun') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `${html()}${pathname === '/dashboard/' ? '<script>fetch("/konto")</script>' : ''}` });
    assert.equal(pending(watched), 1, 'vor jedem Klick steht die Absicht im Logbuch');
    const what = searchParams.get('was')!, target = fake.rows.find((r) => r.id === searchParams.get('id'))!;
    clicks.push(what);
    if (what === 'aus') fake.note = searchParams.get('note')!;
    if (what === 'ablehnen') target.state = 'open';
    else if (!fake.ignore) { if (what === 'aus') target.hidden = true; else delete target.hidden; }
    return route.fulfill({ body: '' });
  });
});
after(async () => { await browser?.close(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

const trigger = { kind: 'user', device: 'desktop' } as const;
const set = (next: Fake) => { [fake, clicks, watched] = [next, [], new Logbook(':memory:')]; return watched; };
const hide = (transaction: Transaction, keep?: Transaction) => hideTransaction(page, watched, { transaction, ...(keep ? { keep } : {}), note: 'Doppelter Umsatz', reason: 'Doppelt.', trigger, waitMs: 0 });

test('blendet genau den einen aus, sieht bei den ausgeblendeten nach und holt ihn wieder zurück', async () => {
  const logbook = set({ rows: [row('c', 'assigned', { name: 'Turmfunk' }), row('a', 'open'), row('b', 'open')], stale: 500 });
  const [, a, b] = await readTransactions(page);
  assert.deepEqual(await readHidden(page), []);
  assert.deepEqual(await hide(b!, a), { outcome: 'done', detail: '' });
  assert.deepEqual([(await readTransactions(page)).map((r) => r.id), fake.note, clicks], [['c', 'a'], 'Doppelter Umsatz', ['aus']]);
  assert.match(showEntry(logbook.list()[0]!), /Kistenwerk, -47,11.€\n {2}ausgeblendet\n/);
  const [hidden] = await readHidden(page);
  assert.deepEqual(hidden, { id: 'b', account: 'Burgbank', date: '2026-12-22', name: 'Kistenwerk', purpose: 'Miete', cents: -4711, hidden: 'yes' });
  assert.equal((await showAgain(page, logbook, { transaction: hidden!, trigger, reason: 'Zurück.', waitMs: 0 })).outcome, 'done');
  assert.deepEqual((await readTransactions(page)).map((r) => r.id), ['c', 'a', 'b']);
  assert.match(showEntry(logbook.list()[1]!), /wieder eingeblendet/);
});

test('einen Vorschlag von Lexware lehnt er erst ab, denn daneben gibt es kein Ausblenden', async () => {
  set({ rows: [row('a', 'suggested')] });
  const [a] = await readTransactions(page);
  // Als der Nutzer gefragt wurde, gab es den Vorschlag noch nicht.
  assert.equal((await hide({ ...a!, state: 'open' })).outcome, 'done');
  assert.deepEqual(clicks, ['ablehnen', 'aus']);
});

test('kommt der Vorschlag erst dazwischen, lehnt er ihn auch dann noch ab', async () => {
  set({ rows: [row('a', 'open'), row('b', 'open', { name: 'Turmfunk' })], suggestAt: 4 });
  const [a] = await readTransactions(page);
  assert.equal((await hide(a!)).outcome, 'done');
  assert.deepEqual(clicks, ['ablehnen', 'aus']);
});

test('fehlt der zweite, hängt etwas daran oder hat sich etwas geändert, bleibt alles stehen', async () => {
  const logbook = set({ rows: [row('a', 'open'), row('c', 'assigned')] });
  const [a, c] = await readTransactions(page);
  await assert.rejects(hide(a!, row('weg', 'open')), /zweite gleiche Umsatz/);
  await assert.rejects(hide(c!), /hängt schon eine Zuordnung/);
  await assert.rejects(hide({ ...a!, cents: -1 }), /nicht mehr so da/);
  assert.deepEqual([clicks, logbook.list().length], [[], 0]);
});

test('bietet Lexware es nicht an, ist sicher nichts geschehen', async () => {
  const logbook = set({ rows: [row('a', 'open')], without: true });
  const { outcome, detail } = await hide((await readTransactions(page))[0]!);
  assert.deepEqual([outcome, clicks, logbook.unresolvedHidings().length], ['failed', [], 0]);
  assert.match(detail, /Geschäftskonto/);
});

test('ist der Ausgang unklar, hält das den nächsten Versuch auf und klärt sich beim nächsten Nachsehen', async () => {
  const logbook = set({ rows: [row('a', 'open')], ignore: true });
  const [a] = await readTransactions(page);
  assert.equal((await hide(a!)).outcome, 'unclear');
  await assert.rejects(hide(a!), /unklarem Ergebnis/);
  assert.deepEqual((await resolveMovements(page, logbook)).map((r) => r.outcome), ['unclear']);
  fake.rows[0]!.hidden = true;
  assert.deepEqual((await resolveMovements(page, logbook)).map((r) => r.outcome), ['done']);
  assert.equal(logbook.unresolvedHidings().length, 0);
});

test('Namen an ausgeblendeten Umsätzen sind danach geschützt', async () => {
  const logbook = set({ rows: [{ ...row('a', 'open', { name: 'Emil Tannenzapfen' }), hidden: true }] });
  const api = { get: async (path: string) => (path === '/profile' ? { companyName: 'Finanzen', organizationId: 'o' } : { content: [], last: true, totalPages: 1 }) };
  const workbench = new Workbench({ live: new Live(), logbook, api, page: async () => page, permissions: { mayWork: () => false, of: () => undefined }, questions: { open: () => [] } } as unknown as ConstructorParameters<typeof Workbench>[0]);
  await workbench.start();
  assert.deepEqual(await workbench.names(), []);
  assert.equal((await workbench.hiddenTransactions()).length, 1);
  assert.deepEqual((await workbench.names()).map((n) => n.name), ['Emil Tannenzapfen']);
});

test('ist der Vorschlag schon abgelehnt und das Ausblenden geht dann nicht, sagt er beides', async () => {
  set({ rows: [row('a', 'suggested')], without: true });
  const { outcome, detail } = await hide((await readTransactions(page))[0]!);
  assert.deepEqual([outcome, clicks], ['failed', ['ablehnen']]);
  assert.match(detail, /Den Vorschlag von Lexware zu diesem Umsatz habe ich davor schon abgelehnt/);
});

test('ein Umsatz über 0,00 € in der Liste hält das Ausblenden der anderen nicht auf', async () => {
  set({ rows: [row('null', 'open', { cents: 0, name: 'Burgbank' }), row('a', 'open')] });
  assert.equal((await hide((await readTransactions(page)).find((r) => r.id === 'a')!)).outcome, 'done');
});
