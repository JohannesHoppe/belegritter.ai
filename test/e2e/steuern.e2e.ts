import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import type { BankLine } from '../../src/core/bankFile.ts';
import { privateCash } from '../../src/core/cash.ts';
import { taxes, taxOf, type Tax } from '../../src/core/withoutReceipt.ts';
import { assignCategory, checkAccount, importTransactions, readAssignments, readTransactions } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

/** Eingelesene Umsätze im Testkonto. Ans Finanzamt geht dabei nichts, gebucht wird nur die erfundene Abbuchung. */
const run = String(Date.now()).slice(-7), trigger = { kind: 'user', device: 'desktop' } as const, kinds = Object.keys(taxes) as Tax[];
const logbook = new Logbook(':memory:');
let page: Page, close = async () => {};

before(async () => {
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  await checkAccount(page, await testAccount(await openTestAccount()));
  const lines: BankLine[] = kinds.map((kind, i) => ({ date: '2026-12-10', name: `Finanzamt Musterstadt ${run}`, purpose: `${taxes[kind].name} ${kind}${run}`, cents: -(1000 + i) }));
  const imported = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', lines, trigger });
  assert.equal(imported.outcome, 'done', imported.detail);
});
after(async () => { await close(); logbook.close(); });

for (const [i, kind] of kinds.entries()) test(`${taxes[kind].name}: Lexware kennt die Kategorie und rechnet keine Umsatzsteuer`, async () => {
  const now = async () => (await readTransactions(page)).find((t) => t.purpose.endsWith(` ${kind}${run}`))!;
  const transaction = await now();
  // Das Vorjahr nennt der Verwendungszweck nur mit einem Zeitraum, deshalb sagt es der Nutzer.
  if (kind !== 'vatLastYear') assert.equal(taxOf(transaction), kind);
  const { outcome, detail } = await assignCategory(page, logbook, { transaction, category: taxes[kind].category, trigger, reason: 'Test' });
  assert.equal(outcome, 'done', detail);
  const [shown] = await readAssignments(page, await now());
  assert.ok(shown!.startsWith(taxes[kind].category) && shown!.replace(/\s/g, ' ').endsWith(`, 10,0${i} €`), shown);
});

test('Privates Geld, das hereinkommt: Lexware nimmt es als Privateinlage ohne Umsatzsteuer', async () => {
  const purpose = `Lohn ${run}`, line: BankLine = { date: '2026-12-10', name: `Metallbau Amboss ${run}`, purpose, cents: 1100 };
  const imported = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', lines: [line], trigger });
  assert.equal(imported.outcome, 'done', imported.detail);
  const now = async () => (await readTransactions(page)).find((t) => t.purpose === purpose)!;
  const { outcome, detail } = await assignCategory(page, logbook, { transaction: await now(), category: privateCash.in, trigger, reason: 'Test' });
  assert.equal(outcome, 'done', detail);
  assert.match((await readAssignments(page, await now()))[0]!.replace(/\s/g, ' '), /^Privateinlage.*, 11,00 €$/);
});
