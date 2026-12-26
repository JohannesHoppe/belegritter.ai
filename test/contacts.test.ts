import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { doubledContacts, meansArchive, planArchive, wantsContactBack, type ContactCard } from '../src/core/doubledContacts.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { archiveContact, countDocuments, readContactCards } from '../src/lexware/contacts.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { pending } from './fixtures/watchedLogbook.ts';

const card = (number: string, name: string, more: Partial<ContactCard> = {}): ContactCard => ({ id: `c${number}`, number, name, listed: name, roles: ['vendor'], person: false, archived: false, ...more });
const groups = (...cards: ContactCard[]) => doubledContacts(cards).map((g) => g.map((c) => c.number));

test('doppelt sind Kontakte mit gleichem Firmennamen oder gleicher Umsatzsteuer-ID, jeder nur einmal', () => {
  assert.deepEqual(groups(card('1', 'Rabenpost'), card('2', 'Rabenpost GmbH'), card('3', 'Turmfunk')), [['1', '2']]);
  assert.deepEqual(groups(card('1', 'Rabenpost', { vatId: 'DE1' }), card('2', 'Kurier Rabe', { vatId: 'de 1' }), card('3', 'Rabenpost')), [['1', '2']]);
  assert.deepEqual(groups(card('1', 'Sammellieferant'), card('2', 'Sammellieferant'), card('3', 'Turmfunk'), card('4', 'Turmfunk', { archived: true })), []);
  const zita = (number: string, zip: string) => card(number, 'Zita Zinne', { person: true, zip });
  assert.deepEqual([groups(zita('1', '01234'), zita('2', '04321')), groups(zita('1', '01234'), zita('2', '01234'))], [[], [['1', '2']]]);
});

test('es bleibt der mit den meisten Belegen, sonst der ältere, und keine Rolle geht verloren', () => {
  const plan = (group: ContactCard[], counts: Record<string, number> = {}) => { const p = planArchive(group, new Map(Object.entries(counts))); return [p.keep.number, p.archive.map((c) => c.number), p.apart.map((c) => c.number)]; };
  const [a, b] = [card('70010', 'Rabenpost'), card('70009', 'Rabenpost')];
  assert.deepEqual([plan([a, b]), plan([a, b], { c70010: 2 })], [['70009', ['70010'], []], ['70010', ['70009'], []]]);
  const customer = card('10001', 'Rabenpost', { roles: ['customer'] }), both = card('10002', 'Rabenpost', { roles: ['customer', 'vendor'] });
  assert.deepEqual([plan([a, customer], { c70010: 1 }), plan([a, customer, both], { c70010: 5 })], [['70010', [], ['10001']], ['10002', ['70010', '10001'], []]]);
});

test('Archivieren und Zurückholen erkennt der Code', () => {
  for (const text of ['Räum die doppelten Kontakte weg', 'Archiviere den Kontakt Rabenpost', 'Der Lieferant Rabenpost ist doppelt', 'Hol den Kontakt 70010 aus dem Archiv']) assert.ok(meansArchive(text), text);
  for (const text of ['Der Beleg ist doppelt', 'Der Kunde hat doppelt bezahlt, die Rechnung war offen', 'Der Umsatz ist doppelt', 'Welche Kontakte sind doppelt?', 'Neue Regel für den Lieferanten Rabenpost']) assert.ok(!meansArchive(text), text);
  assert.deepEqual(['Hol ihn aus dem Archiv zurück', 'Leg ihn ins Archiv'].map(wantsContactBack), [true, false]);
});

interface Row { id: string; name: string; number: number; archived: boolean }
let browser: OpenBrowser, dir: string, page: Page, rows: Row[] = [], watched: Logbook, clicks: string[] = [], ignore = false;
const html = (archived: boolean) => `<!doctype html><meta charset="utf-8"><h1>Kontakte</h1><button onclick="location.reload()">Filter</button><div id="bar"></div><table><thead><tr><td><input type="checkbox"></td></tr></thead><tbody id="list"></tbody></table>
<script>const rows = ${JSON.stringify(rows.filter((r) => r.archived === archived))};
const act = () => fetch('/tun?nr=' + [...document.querySelectorAll('tbody tr')].filter((r) => r.querySelector('input').checked).map((r) => r.dataset.nr).join());
setTimeout(() => { list.innerHTML = rows.map((r) => '<tr data-nr="' + r.number + '"><td><input type="checkbox" onchange="bar.hidden = false; bar.innerHTML = \\'<button aria-label=${archived ? 'Wiederherstellen' : 'Archivieren'} onclick=act()></button><button aria-label=Löschen></button>\\'"></td><td>' + r.number + '</td><td>' + r.name + '</td></tr>').join(''); }, 300);</script>`;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname !== '/tun') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html(searchParams.get('showArchived') === 'true') });
    assert.equal(pending(watched), 1, 'vor dem Klick steht die Absicht im Logbuch');
    clicks.push(searchParams.get('nr')!);
    const row = rows.find((r) => String(r.number) === searchParams.get('nr'))!;
    if (!ignore) row.archived = !row.archived;
    return route.fulfill({ body: '' });
  });
});
after(async () => { await browser?.close(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

const listed = (r: Row) => ({ id: r.id, archived: r.archived, company: { name: r.name }, roles: { vendor: { number: r.number } } });
const api = { get: async <T>(path: string): Promise<T> => (path.startsWith('/voucherlist') ? { totalElements: path.includes('contactId=a&') ? 2 : 0 } : path.startsWith('/contacts?') ? { content: rows.map(listed), last: true } : listed(rows.find((r) => path === `/contacts/${r.id}`)!)) as T };
const set = (silent = false) => { rows = [{ id: 'a', name: 'Rabenpost', number: 70004, archived: false }, { id: 'b', name: 'Rabenpost', number: 700, archived: false }]; clicks = []; ignore = silent; return watched = new Logbook(':memory:'); };
const act = (contact: ContactCard, back = false) => archiveContact(page, api, watched, { contact, back, reason: 'Doppelt.', trigger: { kind: 'user', device: 'desktop' }, waitMs: 0 });

test('kreuzt genau den einen an, archiviert ihn und holt ihn zurück', async () => {
  const logbook = set(), [a, b] = await readContactCards(api);
  assert.deepEqual([[a!.number, b!.number], [...await countDocuments(api, ['a', 'b'])]], [['70004', '700'], [['a', 2], ['b', 0]]]);
  assert.deepEqual([await act(b!), clicks, rows.map((r) => r.archived)], [{ outcome: 'done', detail: '' }, ['700'], [false, true]]);
  assert.match((await act(b!)).detail, /schon im Archiv/);
  assert.equal((await act(b!, true)).outcome, 'done');
  assert.deepEqual([clicks, rows.map((r) => r.archived)], [['700', '700'], [false, false]]);
  assert.match(logbook.list().map(showEntry).join('\n'), /Rabenpost, Nr\. 700\n {2}Kontakt archiviert\n[^]*aus dem Archiv zurückgeholt/);
});

test('heißt der Kontakt inzwischen anders, bleibt er; tut Lexware nichts, ist der Ausgang unklar', async () => {
  const logbook = set(true), [a] = await readContactCards(api);
  rows[0]!.name = 'Turmfunk';
  await assert.rejects(act(a!), /heißt inzwischen anders/);
  assert.deepEqual([clicks, logbook.list().length], [[], 0]);
  rows[0]!.name = 'Rabenpost';
  assert.equal((await act(a!)).outcome, 'unclear');
});
