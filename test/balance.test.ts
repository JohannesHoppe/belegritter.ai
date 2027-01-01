import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { compareBalance, type Balance, type Moved } from '../src/core/balance.ts';
import { readBalances } from '../src/lexware/balances.ts';
import { openLexware } from '../src/lexware/transactions.ts';

const flat = (texts: string[]) => texts.join(' ').replace(/\s+/g, ' ');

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

test('bricht die Seite einen Aufruf ab, folgt genau ein zweiter, und nur nach dem eigenen Nachzügler ein dritter', async (t) => {
  const own = await browser.context.newPage();
  t.after(() => own.close());
  let calls = 0, aborted = 1;
  await own.route('**/*', (route) => (++calls <= aborted ? route.abort('aborted') : route.fulfill({ contentType: 'text/html', body: '<h1>Da</h1>' })));
  await openLexware(own, '/dashboard/');
  assert.equal(calls, 2);
  // Eine verspätete Weiterleitung der offenen Seite kommt dem Aufruf zuvor.
  const { goto } = own, tried: string[] = [];
  own.goto = async (url) => { tried.push(url); if (tried.length === 1) throw new Error(`page.goto: Navigation to "${url}" is interrupted by another navigation to "https://app.lexware.de/permalink/"`); return goto.call(own, url); };
  await openLexware(own, '/dashboard/');
  assert.equal(tried.length, 2);
  // Der abgebrochene erste Aufruf kommt dem zweiten zuvor: Danach gilt der dritte. Ein vierter folgt nicht.
  let crossed = 2;
  const late = async (url: string) => { tried.push(url); if (tried.length <= crossed) throw new Error(`page.goto: Navigation to "${url}" is interrupted by another navigation to "${url}"`); return goto.call(own, url); };
  tried.length = 0;
  own.goto = late;
  await openLexware(own, '/dashboard/');
  assert.equal(tried.length, 3);
  [tried.length, crossed] = [0, 9];
  await assert.rejects(openLexware(own, '/dashboard/'), /interrupted by another/);
  assert.equal(tried.length, 3);
  own.goto = goto;
  [calls, aborted] = [0, 9];
  await assert.rejects(openLexware(own, '/dashboard/'), /ERR_ABORTED/);
  assert.equal(calls, 2);
});

test('was schon im Saldenvortrag steckt, zählt nicht noch einmal', () => {
  assert.deepEqual(compareBalance(bank, [line('2025-12-29', -11900, { openCents: -11900 })], day, 50000), { openCount: 0, openCents: 0, expectedCents: 50000, gapCents: 0, clues: [] });
});

test('fehlt in der Liste ein Konto, auf das gebucht ist, nimmt er keine Null an', async () => {
  old = false;
  await assert.rejects(readBalances(page, '2026-11', ['Neues Konto'], new Set(['Neues Konto'])), /Neues Konto/);
});
