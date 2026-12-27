/** Im Testkonto: Rechnung und Gutschrift mit einer einzigen Zahlung bezahlen, beim Lieferanten und beim Kunden. Legt je Lauf zwei Rechnungen, zwei Gutschriften und zwei Umsätze an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { importTransactions } from '../../src/lexware/transactions.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), trigger = { kind: 'user', device: 'desktop' } as const, logbook = new Logbook(':memory:');
const at = '2026-12-10T12:00:00.000+01:00';
const sides = [
  { title: 'eine Abbuchung bezahlt die Rechnung abzüglich der Gutschrift', name: `Holzhandel ${run}`, bill: `VR-${run}`, credit: `VG-${run}`, types: ['purchaseinvoice', 'purchasecreditnote'], category: 'Wareneinkauf', cents: -41650 },
  { title: 'ein Eingang bezahlt die eigene Rechnung abzüglich der Gutschrift', name: `Gasthof ${run}`, bill: `KR-${run}`, credit: `KG-${run}`, types: ['salesinvoice', 'salescreditnote'], category: 'Einnahmen', cents: 41650 },
] as const;
let api: PublicApi, workbench: Workbench, close = async () => {};
const ids: Record<string, string> = {};

before(async () => {
  api = await openTestAccount();
  const categories = await api.get<{ id: string; name: string }[]>('/posting-categories');
  for (const side of sides) {
    const categoryId = categories.find((c) => c.name === side.category)!.id;
    for (const [type, voucherNumber, net] of [[side.types[0], side.bill, 400], [side.types[1], side.credit, 50]] as const) {
      const tax = net * 0.19, gross = net + tax;
      ids[voucherNumber] = (await api.post<{ id: string }>('/vouchers', { type, voucherStatus: 'open', voucherNumber, voucherDate: at, dueDate: at, totalGrossAmount: gross, totalTaxAmount: tax, taxType: 'gross', useCollectiveContact: true, voucherItems: [{ amount: gross, taxAmount: tax, taxRatePercent: 19, categoryId }] })).id;
    }
  }
  ({ workbench, close } = await openRealWorkbench(api, logbook, async (page) => {
    const { outcome, detail } = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', trigger, lines: sides.map((s) => ({ date: '2026-12-15', name: s.name, purpose: `Rechnung ${s.bill} abzgl. ${s.credit}`, cents: s.cents })) });
    assert.equal(outcome, 'done', detail);
  }));
  await workbench.begin({ job: 'readTransactions' });
});
after(async () => { await close(); logbook.close(); });

for (const side of sides) test(side.title, async () => {
  const [row] = workbench.transactions().filter((t) => t.name === side.name);
  assert.match(row?.match?.message ?? '', /verrechnet mit der Gutschrift/);
  const both = [ids[side.credit]!, ids[side.bill]!], plan = workbench.planLink(row!.id, both);
  assert.deepEqual(plan, { leftCents: 0, discountCents: 0 });
  if ('no' in plan) return;
  await workbench.linkPayment(row!.id, both, plan);
  const status = async (id: string) => (await api.get<{ voucherStatus: string }>(`/vouchers/${id}`)).voucherStatus;
  assert.deepEqual([await status(ids[side.bill]!), await status(ids[side.credit]!)], ['paid', 'paidoff']);
  assert.equal(workbench.transactions().find((t) => t.id === row!.id)?.state, 'assigned');
});
