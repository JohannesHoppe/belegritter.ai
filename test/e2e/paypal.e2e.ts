/** Liest im Lexware-Testkonto einen erfundenen PayPal-Bericht ein und bucht, was ohne Beleg auskommt. Das Konto „PayPal Ritterberg“ (PayPal ohne Online-Anbindung) muss es geben. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import { parsePaypal } from '../../src/core/paypalFile.ts';
import { findTransit, transitAccount } from '../../src/core/transit.ts';
import { feeAccount, isFee } from '../../src/core/withoutReceipt.ts';
import { assignCategory, checkAccount, importTransactions, readFileAccounts, readTransactions, type Transaction } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

const run = String(Date.now()).slice(-7);
const trigger = { kind: 'user', device: 'desktop' } as const;
const account = 'PayPal Ritterberg';
const logbook = new Logbook(':memory:');
let page: Page;
let close = async () => {};

/** Der Betrag ist bei jedem Lauf ein anderer, damit die Auszahlung nur ein Gegenstück hat. */
const gross = 10000 + Number(run.slice(-5)), fee = 249, net = gross - fee;
const money = (cents: number) => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)},${String(Math.abs(cents) % 100).padStart(2, '0')}`;
const report = [
  ['Datum', 'Uhrzeit', 'Beschreibung', 'Währung', 'Brutto', 'Entgelt', 'Netto', 'Guthaben', 'Transaktionscode', 'Name', 'Rechnungsnummer', 'Zugehöriger Transaktionscode'],
  ['10.12.2026', '09:00:00', 'Allgemeine Zahlung', 'EUR', money(gross), money(-fee), money(net), money(net), `PA${run}`, 'Schmiede Amboss', `RE-${run}`, ''],
  ['11.12.2026', '08:00:00', 'Von Nutzer eingeleitete Abbuchung', 'EUR', money(-net), '0,00', money(-net), '0,00', `PB${run}`, '', '', ''],
].map((r) => r.map((c) => `"${c}"`).join(',')).join('\r\n');
const { lines } = parsePaypal(report);

before(async () => {
  const api = await openTestAccount();
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  await checkAccount(page, await testAccount(api));
});
after(async () => { await close(); logbook.close(); });

const mine = async (): Promise<Transaction[]> => (await readTransactions(page)).filter((t) => t.purpose.includes(run));

test('E13: der PayPal-Bericht wird zu Umsätzen, und ein zweites Mal liest er ihn nicht ein', async () => {
  assert.ok((await readFileAccounts(page)).includes(account), 'das Konto wird angeboten');
  const first = await importTransactions(page, logbook, { account, lines, trigger });
  assert.equal(first.outcome, 'done', first.detail);
  const bank = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', lines: [{ date: '2026-12-14', name: 'PayPal Europe', purpose: `Auszahlung ${run}`, cents: net }], trigger });
  assert.equal(bank.outcome, 'done', bank.detail);
  assert.deepEqual((await mine()).map((t) => [t.account, t.cents]).sort(), [[account, gross], [account, -fee], [account, -net], ['Übungskonto Burgbank', net]].sort());
  await assert.rejects(importTransactions(page, logbook, { account, lines, trigger }), /schon genauso in Lexware/);
});

test('E14: beide Seiten der Auszahlung sind Geldtransit, die Gebühr sind Kontogebühren', async () => {
  const all = await mine(), transit = findTransit(all);
  assert.deepEqual([...transit.values()].map((t) => t.sure), [true, true]);
  for (const transaction of all.filter((t) => transit.has(t.id))) {
    const { outcome, detail } = await assignCategory(page, logbook, { transaction, category: transitAccount, trigger, reason: 'Test' });
    assert.equal(outcome, 'done', `${transaction.state}: ${detail}`);
  }
  const paid = all.find(isFee)!;
  const { outcome, detail } = await assignCategory(page, logbook, { transaction: paid, category: feeAccount, trigger, reason: 'Test' });
  assert.equal(outcome, 'done', `${paid.state}: ${detail}`);
  assert.deepEqual((await mine()).filter((t) => t.state === 'assigned').map((t) => t.cents).sort(), [-fee, -net, net].sort());
});
