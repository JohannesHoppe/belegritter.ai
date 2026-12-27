/** Im Testkonto: Salden von Bank und Kasse mit den Umsätzen und dem Kassenbuch vergleichen, das liest nur, und einen Beleg als privat bezahlt erfassen. Durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf einen Beleg an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { compareBalance } from '../../src/core/balance.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), logbook = new Logbook(':memory:');
const at = '2026-12-22T12:00:00.000+01:00';
let voucher = '';
let api: PublicApi, workbench: Workbench, close = async () => {};

before(async () => {
  api = await openTestAccount();
  const category = (await api.get<{ id: string; name: string; type: string }[]>('/posting-categories')).find((c) => c.type === 'outgo' && c.name === 'Telekommunikation')!;
  ({ id: voucher } = await api.post<{ id: string }>('/vouchers', { type: 'purchaseinvoice', voucherStatus: 'open', voucherNumber: `PRIV-${run}`, voucherDate: at, dueDate: at, totalGrossAmount: 11.9, totalTaxAmount: 1.9, taxType: 'gross', useCollectiveContact: true, contactName: 'Turmfunk', voucherItems: [{ amount: 11.9, taxAmount: 1.9, taxRatePercent: 19, categoryId: category.id }] }));
  ({ workbench, close } = await openRealWorkbench(api, logbook));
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

test('ein Beleg gilt nach dem Ja als privat bezahlt, und das lässt sich zurücknehmen', async () => {
  await workbench.payPrivately(voucher, 1190, '2026-12-22');
  const { voucherStatus, paidDate } = await api.get<{ voucherStatus: string; paidDate: string }>(`/payments/${voucher}`);
  assert.deepEqual([voucherStatus, paidDate.slice(0, 10)], ['paid', '2026-12-22']);
  await workbench.undoPrivate((await workbench.ownPayment(voucher))!);
  assert.equal((await api.get<{ voucherStatus: string }>(`/payments/${voucher}`)).voucherStatus, 'open');
});
