/** Im Testkonto: Rechnung und Gutschrift eines Lieferanten mit einer einzigen Abbuchung bezahlen. Legt je Lauf eine Rechnung, eine Gutschrift und einen Umsatz an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { importTransactions } from '../../src/lexware/transactions.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), trigger = { kind: 'user', device: 'desktop' } as const, logbook = new Logbook(':memory:');
const supplier = `Holzhandel ${run}`, at = '2026-12-10T12:00:00.000+01:00', bill = `VR-${run}`, credit = `VG-${run}`;
let api: PublicApi, workbench: Workbench, close = async () => {};
const ids: Record<string, string> = {};

before(async () => {
  api = await openTestAccount();
  const category = (await api.get<{ id: string; name: string }[]>('/posting-categories')).find((c) => c.name === 'Wareneinkauf')!.id;
  for (const [type, number, net] of [['purchaseinvoice', bill, 400], ['purchasecreditnote', credit, 50]] as const) {
    const tax = net * 0.19, gross = net + tax;
    const { id } = await api.post<{ id: string }>('/vouchers', { type, voucherStatus: 'open', voucherNumber: number, voucherDate: at, dueDate: at, totalGrossAmount: gross, totalTaxAmount: tax, taxType: 'gross', useCollectiveContact: true, voucherItems: [{ amount: gross, taxAmount: tax, taxRatePercent: 19, categoryId: category }] });
    ids[number] = id;
  }
  ({ workbench, close } = await openRealWorkbench(api, logbook, async (page) => {
    const { outcome, detail } = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', trigger, lines: [{ date: '2026-12-15', name: supplier, purpose: `Rechnung ${bill} abzgl. ${credit}`, cents: -41650 }] });
    assert.equal(outcome, 'done', detail);
  }));
  await workbench.begin({ job: 'readTransactions' });
});
after(async () => { await close(); logbook.close(); });

test('eine Abbuchung bezahlt die Rechnung abzüglich der Gutschrift', async () => {
  const [row] = workbench.transactions().filter((t) => t.name === supplier);
  assert.match(row?.match?.message ?? '', /verrechnet mit der Gutschrift/);
  const both = [ids[credit]!, ids[bill]!], plan = workbench.planLink(row!.id, both);
  assert.deepEqual(plan, { leftCents: 0, discountCents: 0 });
  if ('no' in plan) return;
  await workbench.linkPayment(row!.id, both, plan);
  const status = async (id: string) => (await api.get<{ voucherStatus: string }>(`/vouchers/${id}`)).voucherStatus;
  assert.deepEqual([await status(ids[bill]!), await status(ids[credit]!)], ['paid', 'paidoff']);
  assert.equal(workbench.transactions().find((t) => t.id === row!.id)?.state, 'assigned');
});
