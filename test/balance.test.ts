import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { answersBalance, balanceIn, compareBalance, meansBalance, type Balance, type Moved } from '../src/core/balance.ts';
import { meansPaidPrivately } from '../src/core/commands.ts';
import { readBalances } from '../src/lexware/balances.ts';
import { openLexware } from '../src/lexware/transactions.ts';

const flat = (texts: string[]) => texts.join(' ').replace(/\s+/g, ' ');

test('Fragen nach dem Kontostand erkennt der Code, andere Sätze nicht', () => {
  for (const text of ['Stimmt mein Kontostand im November?', 'Wie viel ist in der Kasse?', 'Stimmt die Kasse?', 'Auf dem Kontoauszug stehen 3.412,50 €', 'Vergleich bitte den Saldo', 'Wie hoch ist mein Kontostand?', 'Sag mir, ob Bank und Bücher übereinstimmen']) assert.ok(meansBalance(text), text);
  for (const text of ['Ruf die Bank ab', 'Lade den Kontoauszug hoch', 'Ich habe 200 € in die Kasse gelegt', 'Buch alle Kontogebühren', 'Zeig mir den Umsatz über 20 €', 'Regel: Kontostand prüfen']) assert.ok(!meansBalance(text), text);
  for (const [text, cents] of [['3.412,50 €', 341250], ['-218,00', -21800], ['es sind 218 € im Minus', -21800], ['Burgbank: 1200,00', 120000], ['0,00 €', 0], ['am 30.11. waren es 12,00 €', 1200]] as const) assert.equal(balanceIn(text), cents, text);
  for (const text of ['30.11.2026', 'zwischen 5 € und 7 €', 'keine Ahnung', '80 km']) assert.equal(balanceIn(text), undefined, text);
  assert.ok(answersBalance('Da stehen 3.412,50 €') && !answersBalance('Zeig mir den Beleg über 20 €') && !answersBalance('Ich habe 20 € bezahlt'));
});

test('„privat bezahlt“ meint die Zahlung, eine private Ausgabe nicht', () => {
  for (const text of ['Den Beleg vom Baumarkt habe ich privat bezahlt', 'Die Rechnung habe ich aus eigener Tasche bezahlt', 'Das Porto habe ich privat ausgelegt', 'Den Toner habe ich mit meiner Privatkarte gezahlt']) assert.ok(meansPaidPrivately(text), text);
  for (const text of ['Von der Tankstelle sind 15 € privat', 'Buch das Kino als privat', 'Was habe ich privat bezahlt?', 'Regel: Baumarkt immer privat bezahlt', 'Das habe ich nicht privat bezahlt']) assert.ok(!meansPaidPrivately(text), text);
});

const line = (date: string, cents: number, more: Partial<Moved> = {}): Moved => ({ date, name: 'Mühle', purpose: 'Mehl', cents, openCents: 0, ...more });
const bank: Balance = { account: 'Burgbank', cash: false, openingCents: 10000, bookedCents: 50000 }, day = '2026-11-30';

test('auf dem Auszug steht, was gebucht ist, und dazu, was noch offen ist', () => {
  const lines = [line('2026-11-02', -5000), line('2026-11-20', -3000, { openCents: -1000 }), line('2026-11-30', 700, { openCents: 700 }), line('2026-12-01', 9900, { openCents: 9900 })];
  assert.deepEqual(compareBalance(bank, lines, day), { openCount: 2, openCents: -300, expectedCents: 49700, clues: [] });
  assert.deepEqual(compareBalance(bank, lines, day, 49700).gapCents, 0);
});

test('bei einer Abweichung nennt er den wahrscheinlichsten Grund', () => {
  const why = (lines: Moved[], gap: number, balance = bank) => flat(compareBalance(balance, lines, day, balance.bookedCents + gap).clues);
  assert.match(why([line('2026-11-02', -5000), line('2026-11-02', -5000)], 5000), /zweimal da.*Mühle, 02\.11\.2026, -50,00 €/);
  assert.match(why([line('2026-12-01', 1234)], 1234), /erst nach dem Stichtag/);
  assert.match(why([line('2026-11-29', 1234)], -1234), /kurz vor dem Stichtag/);
  assert.match(why([], 77), /fehlt ein Umsatz über 0,77 €/);
  assert.match(why([], 77, { ...bank, openingCents: 0 }), /2026 ist in Lexware kein Anfangsbestand.*Saldenvortrag/);
  assert.match(why([], -77, { ...bank, account: 'Kasse', cash: true }), /fehlt ein Eintrag über -0,77 €/);
});

let browser: OpenBrowser, dir: string, page: Page, old = false;
const accounts: [string, string, string, string, string][] = [['1200', 'Forderungen', '0,00 €S', '1,00 €', ''], ...Array.from({ length: 40 }, (_, i): [string, string, string, string, string] => [String(3000 + i), `Konto ${i}`, '0,00 €S', '0,00 €', '']), ['1600', 'Kasse', '500,00 €S', '460,10 €', ''], ['1801', 'Burgbank', '20,00 €H', '', '1.218,00 €']];
/** Wie Lexware zeichnet die Liste nur die Zeilen, die man gerade sieht. */
const list = () => `<!doctype html><meta charset="utf-8"><h1>Summen- und Saldenliste</h1><div class="MuiDataGrid-virtualScroller" style="height:200px;overflow:auto"><div id="all" style="position:relative;height:${accounts.length * 50}px"></div></div><script>
const rows = ${JSON.stringify(accounts)}, box = document.querySelector('.MuiDataGrid-virtualScroller');
const draw = () => { const from = Math.floor(box.scrollTop / 50); all.innerHTML = rows.slice(from, from + 5).map(([n, name, opening], i) => '<div role="row" data-id="' + n + '" style="position:absolute;top:' + (from + i) * 50 + 'px"><span data-field="account">' + n + '</span><span data-field="accountName">' + name + '</span><span data-field="openingBalanceAmount">' + opening + '</span></div>').join(''); };
box.onscroll = draw; draw();</script>`;
const sheet = (number: string) => {
  const [, name, , debit, credit] = accounts.find(([n]) => n === number)!, row = (label: string, d: string, c: string) => `<div role="row"><span data-field="date">${label}</span><span data-field="debitAmount">${d}</span><span data-field="creditAmount">${c}</span></div>`;
  return `<!doctype html><meta charset="utf-8"><h1>Kontoblatt</h1><h2>Konto ${number} | ${name}</h2>${row('Saldo alt', '9,99 €', '')}${row('Saldo', debit, credit)}`;
};
const asked: string[] = [];
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    const { pathname, searchParams } = new URL(route.request().url()), number = /item\/(\d+)$/.exec(pathname)?.[1];
    if (pathname.startsWith('/accounting')) asked.push(searchParams.get('period') ?? '');
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: old ? '<h1>Dashboard</h1>' : number ? sheet(number) : list() });
  });
});
after(async () => {
  await browser?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test('liest Bank und Kasse aus der langen Saldenliste, Schulden im Minus', async () => {
  assert.deepEqual(await readBalances(page, '2026-11', ['Burgbank', 'Neues Konto']), [
    { account: 'Burgbank', cash: false, openingCents: -2000, bookedCents: -121800 }, { account: 'Neues Konto', cash: false, openingCents: 0, bookedCents: 0 }, { account: 'Kasse', cash: true, openingCents: 50000, bookedCents: 46010 },
  ]);
  assert.deepEqual([...new Set(asked)], ['11.2026']);
});

test('gibt es die Saldenliste im Konto noch nicht, sagt er das', async () => {
  old = true;
  await assert.rejects(readBalances(page, '2026-11', []), /frühere Kontenübersicht/);
});

test('bricht die Seite einen Aufruf ab, folgt genau ein zweiter', async (t) => {
  const own = await browser.context.newPage();
  t.after(() => own.close());
  let calls = 0, aborted = 1;
  await own.route('**/*', (route) => (++calls <= aborted ? route.abort('aborted') : route.fulfill({ contentType: 'text/html', body: '<h1>Da</h1>' })));
  await openLexware(own, '/dashboard/');
  assert.equal(calls, 2);
  [calls, aborted] = [0, 9];
  await assert.rejects(openLexware(own, '/dashboard/'), /ERR_ABORTED/);
  assert.equal(calls, 2);
});
