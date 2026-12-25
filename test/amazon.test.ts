import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { SourceGone } from '../src/core/mailSearch.ts';
import { searchMail, type Wanted } from '../src/flow/searchMail.ts';
import { Amazon, isAmazon, orderQueries, readOrder } from '../src/portals/amazon.ts';

interface Card { number: string; date: string; total: string; invoices?: string[]; /** Die Rechnung gibt es nur auf Anfrage. */ onRequest?: boolean }
let dir: string, browser: OpenBrowser, page: Page;
let cards: Card[], signedOut: boolean, viaPort: boolean, asked: string[];

const card = ({ number, date, total, invoices, onRequest }: Card) => `<div class="order js-order-card"><span>Bestellung aufgegeben</span> <span>${date}</span> <span>Summe</span> <span>${total} €</span> <span>Bestellnr.</span> <bdi>${number}</bdi>
${invoices || onRequest ? `<a href="javascript:void(0)" onclick="show(${JSON.stringify((invoices ?? []).map((i) => `/documents/download/${i}/invoice.pdf`)).replaceAll('"', '&quot;')})">Rechnung</a>` : ''}</div>`;
const orders = (list: Card[]) => `<html lang="de-de"><select name="timeFilter"><option>2026</option></select>${list.map(card).join('')}<div id="pop"></div>
<script>const show = (l) => { setTimeout(() => { pop.innerHTML = (l.length ? '' : '<a href="#">Rechnung anfordern</a>') + l.map((h) => '<a href="' + h + '">Rechnung</a>').join(''); }, 50); }; onkeydown = (e) => { if (e.key === 'Escape') pop.innerHTML = ''; };</script>`;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-amazon-'));
  browser = await openBrowser({ visible: false, profileDir: join(dir, 'fenster') });
  // Nachgebaute Seiten mit erfundenen Bestellungen. Keine Anfrage verlässt den Rechner.
  await browser.context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    asked.push(`${url.pathname}${url.search}`);
    if (url.pathname.startsWith('/ap/')) return route.fulfill({ contentType: 'text/html', body: '<h1>Anmelden</h1>' });
    if (signedOut) return route.fulfill({ contentType: 'text/html', body: '<script>location.replace("/ap/signin")</script>' });
    if (viaPort && !url.port) return route.fulfill({ contentType: 'text/html', body: `<script>location.replace('https://www.amazon.de:8443' + location.pathname + location.search)</script>` });
    if (url.pathname.endsWith('invoice.pdf')) return route.fulfill({ contentType: 'application/pdf', body: `%PDF-${url.pathname.split('/')[3]}` });
    const year = url.searchParams.get('timeFilter')?.slice(5) ?? '2026', start = Number(url.searchParams.get('startIndex'));
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: orders(cards.filter((c) => c.date.endsWith(year)).slice(start, start + 10)) });
  });
  page = browser.context.pages()[0] ?? await browser.context.newPage();
});
after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
beforeEach(() => { signedOut = false; viaPort = false; asked = []; });

const amazon = () => new Amazon(page, { pause: async () => {} });
const line = (more: Partial<Wanted> = {}): Wanted => ({ id: 'u1', name: 'AMAZON PAYMENTS EUROPE S.C.A.', purpose: '302-1111111-2222222 AMZN Mktp DE', date: '2026-11-10', cents: -3990, ...more });
/** Zwölf Bestellungen, jeden Monat eine, dazu die gesuchte. */
const year = () => Array.from({ length: 11 }, (_, i): Card => ({ number: `302-0000000-00000${String(i).padStart(2, '0')}`, date: `${28 - i}. November 2026`, total: '5,00' }));

test('Amazon: welche Abbuchungen es betrifft und was auf einer Karte steht', () => {
  assert.deepEqual([isAmazon(line()), isAmazon({ name: 'Karte', purpose: 'AMZN Mktp DE' }), isAmazon({ name: 'AWS EMEA', purpose: 'Amazon Web Services' }), isAmazon({ name: 'Turmfunk', purpose: '' })], [true, true, false, false]);
  assert.deepEqual(readOrder('Bestellung aufgegeben 3. März 2026 Summe 1,00 € Bestellnr. 302-1111111-2222222'), { number: '302-1111111-2222222', date: '2026-03-03' });
  assert.equal(readOrder('Bestellung ohne Nummer 3. März 2026'), undefined);
  assert.deepEqual([orderQueries(line()), orderQueries(line({ purpose: 'AMZN' }))], [['302-1111111-2222222'], ['2026-11-10 39,90']]);
});

test('Amazon: mit der Bestellnummer findet er die Bestellung auch auf der zweiten Seite und holt ihre Rechnungen', async () => {
  cards = [...year(), { number: '302-1111111-2222222', date: '8. November 2026', total: '80,00', invoices: ['a', 'b'] }];
  const source = amazon();
  assert.deepEqual(await source.find('302-1111111-2222222', 10), ['302-1111111-2222222']);
  const { attachments } = await source.open('302-1111111-2222222');
  assert.deepEqual(attachments.map((a) => a.name), ['Amazon 302-1111111-2222222.pdf', 'Amazon 302-1111111-2222222 (2).pdf']);
  assert.equal(Buffer.from(await attachments[1]!.read()).toString(), '%PDF-b');
  const loaded = asked.length;
  await source.find('302-1111111-2222222', 10);
  assert.equal(asked.length, loaded, 'dieselbe Seite lädt er nicht noch einmal');
});

test('Amazon: ohne Bestellnummer zählen Tag und Betrag, auch über den Jahreswechsel', async () => {
  cards = [
    { number: '302-0000000-0000001', date: '12. Januar 2026', total: '10,00' }, { number: '302-0000000-0000002', date: '4. Januar 2026', total: '10,00' },
    { number: '302-0000000-0000003', date: '30. Dezember 2025', total: '39,90' }, { number: '302-0000000-0000004', date: '1. Oktober 2025', total: '39,90' },
  ];
  assert.deepEqual(await amazon().find('2026-01-05 39,90', 10), ['302-0000000-0000003', '302-0000000-0000002']);
});

test('Amazon: ohne Rechnung gibt es nichts, und die der vorigen Bestellung nimmt er nicht', async () => {
  cards = [{ number: '302-1111111-2222222', date: '8. November 2026', total: '1,00', invoices: ['a'] }, { number: '302-1111111-3333333', date: '7. November 2026', total: '2,00', onRequest: true }, { number: '302-1111111-4444444', date: '6. November 2026', total: '3,00' }];
  const source = amazon();
  await source.find('302-1111111-4444444', 10);
  const files = async (n: string) => (await source.open(n)).attachments.length;
  assert.deepEqual([await files('302-1111111-2222222'), await files('302-1111111-4444444'), await files('302-1111111-2222222'), await files('302-1111111-3333333')], [1, 0, 1, 0]);
});

test('Amazon: verlangt die Seite eine Anmeldung oder sieht sie anders aus, hält er für alle Abbuchungen an', async () => {
  cards = [];
  signedOut = true;
  await assert.rejects(amazon().find('302-1111111-2222222', 10), (e: Error) => e instanceof SourceGone && /noch einmal ausweist/.test(e.message));
  signedOut = false;
  cards = [{ number: 'neu', date: '8. November 2026', total: '1,00' }];
  await assert.rejects(searchMail({ mailbox: amazon(), queries: orderQueries, folder: dir, read: async () => '' }, [line(), line({ id: 'u2' })]), SourceGone);
});

test('Amazon: steht an keiner Bestellung eine Rechnung, behauptet er nicht, es gebe keine', async () => {
  cards = year();
  const source = amazon(), ids = await source.find('2026-11-29 5,00', 10);
  for (const id of ids.slice(0, 4)) assert.deepEqual((await source.open(id)).attachments, []);
  await assert.rejects(source.open(ids[4]!), SourceGone);
});

test('Amazon: auch über die Adresse, auf die die Anmeldung zurückführt, kommt er an die Rechnung', async () => {
  cards = [{ number: '302-1111111-2222222', date: '8. November 2026', total: '1,00', invoices: ['a'] }];
  viaPort = true;
  const source = amazon();
  await source.find('302-1111111-2222222', 10);
  const [file] = (await source.open('302-1111111-2222222')).attachments;
  assert.equal(Buffer.from(await file!.read()).toString(), '%PDF-a');
});

test('Amazon: beim Anmelden wartet er auf den Nutzer und lässt sich anhalten', async () => {
  signedOut = true;
  let rounds = 0;
  await new Amazon(page, { mayContinue: () => { if (rounds++ === 1) { signedOut = false; void page.goto('https://www.amazon.de/your-orders/orders').catch(() => {}); } } }).signIn();
  signedOut = true;
  await assert.rejects(new Amazon(page, { mayContinue: () => { throw new Error('angehalten'); } }).signIn(), /angehalten/);
});

test('Amazon: die passende Rechnung landet im Belegordner, auch wenn ein Händler sie ausgestellt hat', async () => {
  cards = [{ number: '302-1111111-2222222', date: '8. November 2026', total: '80,00', invoices: ['a', 'b'] }];
  const folder = join(dir, 'Belege');
  const text = (gross: string) => `Kistenwerk Eichenhain GmbH\nWaldweg 7, 10001 Beispielstadt\nElektro Ritterberg\nBurgweg 1\n12345 Musterstadt\nRechnung\nRechnungsnummer: KE-${gross.slice(0, 2)}\nRechnungsdatum: 09.11.2026\nBestellnummer 302-1111111-2222222\nGesamtbetrag ${gross} €`;
  const read = async (file: Uint8Array) => text(Buffer.from(file).toString().endsWith('a') ? '40,10' : '39,90');
  const hunt = (ownSender: boolean) => searchMail({ mailbox: amazon(), queries: orderQueries, ownSender, folder, read, ownName: 'Elektro Ritterberg' }, [line()]);
  assert.deepEqual(await hunt(false), [{ id: 'u1', did: 'unsure', names: ['Amazon 302-1111111-2222222 (2).pdf'] }]);
  assert.deepEqual(await hunt(true), [{ id: 'u1', did: 'found', file: 'Amazon 302-1111111-2222222 (2).pdf' }]);
  assert.deepEqual(await readdir(folder), ['Amazon 302-1111111-2222222 (2).pdf']);
});
