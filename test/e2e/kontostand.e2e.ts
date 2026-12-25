/** Im Testkonto: Salden von Bank und Kasse mit den Umsätzen und dem Kassenbuch vergleichen, das liest nur, und einen Beleg als privat bezahlt erfassen. Durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf einen Beleg an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { compareBalance } from '../../src/core/balance.ts';
import { checkAccount } from '../../src/lexware/transactions.ts';
import { Live } from '../../src/server/live.ts';
import { Workbench } from '../../src/server/workbench.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { PermissionStore } from '../../src/storage/permissionStore.ts';
import { QuestionStore } from '../../src/storage/questionStore.ts';
import { RuleStore } from '../../src/storage/ruleStore.ts';
import { TextStore } from '../../src/storage/textStore.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

const run = String(Date.now()).slice(-7), logbook = new Logbook(':memory:'), permissions = new PermissionStore(':memory:');
const at = '2026-12-22T12:00:00.000+01:00';
let voucher = '';
let api: PublicApi, page: Page, workbench: Workbench, close = async () => {};

before(async () => {
  api = await openTestAccount();
  const category = (await api.get<{ id: string; name: string; type: string }[]>('/posting-categories')).find((c) => c.type === 'outgo' && c.name === 'Telekommunikation')!;
  ({ id: voucher } = await api.post<{ id: string }>('/vouchers', { type: 'purchaseinvoice', voucherStatus: 'open', voucherNumber: `PRIV-${run}`, voucherDate: at, dueDate: at, totalGrossAmount: 11.9, totalTaxAmount: 1.9, taxType: 'gross', useCollectiveContact: true, contactName: 'Turmfunk', voucherItems: [{ amount: 11.9, taxAmount: 1.9, taxRatePercent: 19, categoryId: category.id }] }));
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  await checkAccount(page, 'Elektro Ritterberg');
  permissions.set((await api.get<{ organizationId: string }>('/profile')).organizationId, true);
  workbench = new Workbench({
    live: new Live(), api, inbox: '', rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook, permissions, today: () => '2026-12-25', page: async () => page,
    readFile: () => Promise.reject(new Error('Hier wird nichts gelesen.')), translate: () => Promise.reject(new Error('Ohne KI.')), translateSales: () => Promise.reject(new Error('Ohne KI.')), checkReading: () => {}, loadReading: async () => {},
  });
  await workbench.start();
});
after(async () => { await close(); logbook.close(); });

test('die Bücher sind genau die zugeordneten Umsätze, und die Kasse ist genau das Kassenbuch', async () => {
  const all = await workbench.balances('2026-11');
  assert.ok(all.some((a) => a.balance.cash) && all.some((a) => !a.balance.cash));
  for (const { balance, lines } of all) {
    const moved = lines.filter((l) => l.date <= '2026-11-30').reduce((s, l) => s + l.cents, 0);
    // Im Testkonto beginnen beide Bankkonten bei null, und der Anfangsbestand der Kasse steht im Kassenbuch.
    assert.equal(compareBalance(balance, lines, '2026-11-30').expectedCents, moved, balance.account);
  }
});

test('ein Beleg gilt nach dem Ja als privat bezahlt', async () => {
  await workbench.payPrivately(voucher, 1190, '2026-12-22');
  const { voucherStatus, paidDate } = await api.get<{ voucherStatus: string; paidDate: string }>(`/payments/${voucher}`);
  assert.deepEqual([voucherStatus, paidDate.slice(0, 10)], ['paid', '2026-12-22']);
});
