/** Im Testkonto: Barzahlungen und privates Geld ins Kassenbuch eintragen, durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf zwei Belege und vier Kasseneinträge an. Braucht ein angemeldetes Fenster und ein eröffnetes Kassenbuch. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { privateCash } from '../../src/core/cash.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), date = '2026-12-22', at = `${date}T12:00:00.000+01:00`, logbook = new Logbook(':memory:');
const note = `Bargeld ${run}`;
let api: PublicApi, workbench: Workbench, close = async () => {}, start = 0, bought = '', sold = '';
const status = async (id: string) => (await api.get<{ voucherStatus: string }>(`/payments/${id}`)).voucherStatus;

before(async () => {
  api = await openTestAccount();
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const add = async (type: string, number: string, category: string) => (await api.post<{ id: string }>('/vouchers', {
    type, voucherStatus: 'open', voucherNumber: number, voucherDate: at, dueDate: at, totalGrossAmount: 11.9, totalTaxAmount: 1.9, taxType: 'gross', useCollectiveContact: true,
    voucherItems: [{ amount: 11.9, taxAmount: 1.9, taxRatePercent: 19, categoryId: categories.find((c) => c.name === category)!.id }],
  })).id;
  bought = await add('purchaseinvoice', `BAR-A-${run}`, 'Telekommunikation');
  sold = await add('salesinvoice', `BAR-E-${run}`, 'Einnahmen');
  ({ workbench, close } = await openRealWorkbench(api, logbook));
  start = (await workbench.cashBook()).balance;
});
after(async () => { await close(); logbook.close(); });

test('privates Geld hinein und heraus: Der Bestand stimmt danach wieder', async () => {
  await workbench.enterCash({ date, cents: 2500, for: { category: privateCash.in, note } });
  assert.equal((await workbench.cashBook()).balance, start + 2500);
  await workbench.enterCash({ date, cents: -2500, for: { category: privateCash.out, note } });
  const { balance, entries } = await workbench.cashBook();
  assert.equal(balance, start);
  assert.deepEqual(entries.filter((e) => e.purpose.includes(note)).map((e) => [e.date, e.cents, e.name.replace(/ \(\d+\)$/, '')]).sort(), [[date, -2500, privateCash.out], [date, 2500, privateCash.in]]);
});

test('ein Einkauf und eine Einnahme sind danach bar bezahlt', async () => {
  await workbench.enterCash({ date, cents: 1190, for: { voucherId: sold } });
  await workbench.enterCash({ date, cents: -1190, for: { voucherId: bought } });
  assert.deepEqual([await status(sold), await status(bought), (await workbench.cashBook()).balance], ['paid', 'paid', start]);
});
