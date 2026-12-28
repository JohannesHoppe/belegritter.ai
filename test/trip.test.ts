import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { monthReport, type Entry } from '../src/core/books.ts';
import { describeTrip, isTripDeposit, tripCents, tripPaper, type Trip } from '../src/core/trip.ts';
import { readDocument } from '../src/documents/readDocument.ts';
import { textPdf } from '../src/documents/textPdf.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { bookTrip, planTrip } from '../src/lexware/trip.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { servePractice } from '../src/practice/pages.ts';
import { PracticeLexware } from '../src/practice/practiceLexware.ts';
import { Logbook } from '../src/storage/logbook.ts';

const today = '2026-12-25', trip: Trip = { km: 80, date: '2026-12-24', route: 'vom Büro zur Schmiede Amboss und zurück', hours: '8:00 bis 10:30 Uhr', why: 'Aufmaß', deposit: true };
const flat = (text: string) => text.replace(/\s+/g, ' ');

test('der Eigenbeleg nennt alles Nötige, auch mit Sonderzeichen und langen Zeilen', async () => {
  const why = 'Aufmaß (Teil 1) für „Dvořák“ – mit einem sehr ausführlichen Anlass, der ganz sicher nicht in eine einzige Zeile passt';
  const text = flat(await readDocument(textPdf(tripPaper({ ...trip, why }, 'FAHRT-2026-12-24', 'Elektro Ritterberg', today)), 'ohne-modelle'));
  for (const part of ['Elektro Ritterberg', 'Belegnummer: FAHRT-2026-12-24', 'Datum der Fahrt: 24.12.2026', '8:00 bis 10:30 Uhr', 'vom Büro zur Schmiede Amboss und zurück', '(Teil 1) für „Dvorák“ – mit', 'einzige Zeile passt', 'Gefahrene Kilometer: 80', '80 × 0,30 € = 24,00 €']) assert.ok(text.includes(part), `${part} fehlt in: ${text}`);
});

test('die Einlage zählt im Monat nicht als Einnahme', () => {
  assert.ok(isTripDeposit('FAHRT-2026-12-24-2-E') && !isTripDeposit('FAHRT-2026-12-24') && !isTripDeposit(undefined));
  const entry = (id: string, type: string, number: string): Entry => ({ id, type, status: 'paid', name: 'Elektro Ritterberg', number, date: '2026-12-24', created: '2026-12-24', grossCents: 2400, openCents: 0 }) as Entry;
  const { income, expenses } = monthReport([entry('a', 'purchaseinvoice', 'FAHRT-2026-12-24'), entry('b', 'salesinvoice', 'FAHRT-2026-12-24-E')], '2026-12', new Map([['a', { taxCents: 0 }]]));
  assert.deepEqual([income.count, expenses.grossCents], [0, 2400]);
});

let browser: OpenBrowser, dir: string, page: Page;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
});
after(async () => {
  await browser?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
async function setUp() {
  const lexware = new PracticeLexware({ today, read: async () => '', pauseMs: 0 }), logbook = new Logbook(':memory:');
  await browser.context.unrouteAll();
  await servePractice(browser.context, lexware);
  page ??= await browser.context.newPage();
  const plan = (t = trip) => planTrip(lexware, t, today);
  const book = async (p = plan(), api: Pick<PracticeLexware, 'get' | 'post' | 'attach'> = lexware) => bookTrip(page, api, logbook, { plan: await p, company: 'Elektro Ritterberg', today, trigger: { kind: 'user', device: 'desktop' } }, 1500);
  const find = async (number: string) => (await lexware.get<{ content: { type: string; voucherStatus: string; files: string[]; totalGrossAmount: number; remark: string; voucherItems: { categoryId: string }[] }[] }>(`/vouchers?voucherNumber=${number}`)).content;
  return { lexware, logbook, plan, book, find };
}

test('bucht Ausgabe und Einlage, beide mit Eigenbeleg und privat bezahlt, und dieselbe Fahrt kein zweites Mal', async () => {
  const { logbook, plan, book, find } = await setUp();
  assert.deepEqual(await plan(), { trip, number: 'FAHRT-2026-12-24', begun: false, others: [] });
  assert.deepEqual(await book(), { outcome: 'done', detail: '' });
  for (const [number, type, category] of [['FAHRT-2026-12-24', 'purchaseinvoice', 'Kosten betriebl. Nutzung Fahrzeuge im Privatvermögen'], ['FAHRT-2026-12-24-E', 'salesinvoice', 'Privateinlagen']] as const) {
    const [v, ...more] = await find(number);
    assert.deepEqual([v!.type, v!.voucherStatus, v!.files.length, v!.totalGrossAmount, v!.voucherItems[0]!.categoryId, v!.remark, more.length], [type, 'paid', 1, 24, category, describeTrip(trip), 0]);
  }
  assert.match(showEntry(logbook.list()[0]!), /Kosten der Fahrt und Privateinlage/);
  await assert.rejects(plan(), /schon gebucht, unter der Nummer FAHRT-2026-12-24\./);
  const second = await plan({ ...trip, why: 'Abnahme', deposit: false });
  assert.deepEqual([second.number, second.others], ['FAHRT-2026-12-24-2', [describeTrip(trip)]]);
  assert.equal((await book(Promise.resolve(second))).outcome, 'done');
  assert.equal((await find('FAHRT-2026-12-24-2-E')).length, 0, 'mit Bilanz keine Einlage');
  await assert.rejects(plan({ ...trip, date: '2026-12-26' }), /Zukunft/);
  logbook.close();
});

test('bleibt er auf halbem Weg stehen, holt er nur den Rest nach', async () => {
  const { lexware, logbook, plan, book, find } = await setUp();
  let fail = true;
  const shaky = { get: lexware.get.bind(lexware), post: lexware.post.bind(lexware), attach: async (id: string, file: Uint8Array<ArrayBuffer>) => { if (fail) throw new LexwareError('Störung', 503); return lexware.attach(id, file); } } as Pick<PracticeLexware, 'get' | 'post' | 'attach'>;
  const first = await plan();
  assert.equal((await book(Promise.resolve(first), shaky)).outcome, 'unclear');
  await assert.rejects(book(Promise.resolve(first), shaky), /inzwischen etwas geändert/);
  fail = false;
  const again = await plan();
  assert.equal(again.begun, true);
  assert.equal((await book(Promise.resolve(again), shaky)).outcome, 'done');
  assert.deepEqual([(await find('FAHRT-2026-12-24')).length, (await find('FAHRT-2026-12-24-E')).length], [1, 1]);
  assert.deepEqual(logbook.list().map((e) => e.outcome), ['done', 'done'], 'auch der erste Versuch ist geklärt');
  logbook.close();
});

test('lehnt Lexware den ersten Beleg ab, ist nichts geschehen, und bei einem Abbruch wartet er', async () => {
  const { lexware, logbook, book } = await setUp();
  const failing = (error: Error) => ({ get: lexware.get.bind(lexware), attach: lexware.attach.bind(lexware), post: async () => { throw error; } }) as unknown as Pick<PracticeLexware, 'get' | 'post' | 'attach'>;
  assert.equal((await book(undefined, failing(new LexwareError('So nicht', 406)))).outcome, 'failed');
  assert.equal((await book(undefined, failing(new Error('Verbindung weg')))).outcome, 'unclear');
  await assert.rejects(book(), /in zehn Minuten noch einmal/);
  logbook.close();
});

test('blieb offen, ob die private Zahlung ankam, trägt er sie nicht gleich ein zweites Mal ein', async () => {
  const { lexware, logbook, plan, book, find } = await setUp();
  // Die Zahlung geht hinaus, aber Lexware führt den Beleg noch als offen.
  const lagging = { post: lexware.post.bind(lexware), attach: lexware.attach.bind(lexware), get: async (path: string) => JSON.parse(JSON.stringify(await lexware.get(path)).replaceAll('"voucherStatus":"paid"', '"voucherStatus":"open"').replace(/"openAmount":0(?=[,}])/, '"openAmount":24')) } as unknown as Pick<PracticeLexware, 'get' | 'post' | 'attach'>;
  assert.equal((await book(undefined, lagging)).outcome, 'unclear');
  const again = await planTrip(lagging, trip, today), entries = logbook.list().length;
  await assert.rejects(book(Promise.resolve(again), lagging), /private Zahlung ankam\. Versuch es in zehn Minuten noch einmal/);
  assert.deepEqual([(await find(again.number)).length, logbook.list().length], [1, entries]);
  logbook.close();
});

test('auch krumme Kilometer ergeben ganze Cent', () => { assert.equal(tripCents({ km: 16.4 }), 492); });
