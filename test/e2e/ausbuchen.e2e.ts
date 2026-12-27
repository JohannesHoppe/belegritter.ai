/** Im Testkonto: eine Rechnung, von der erst ein Teil bezahlt ist, als uneinbringlich ausbuchen. Legt je Lauf eine Rechnung und einen Umsatz an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { importTransactions } from '../../src/lexware/transactions.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), trigger = { kind: 'user', device: 'desktop' } as const, logbook = new Logbook(':memory:');
const customer = `Pleite ${run}`, number = `FA-${run}`, at = '2026-10-01T12:00:00.000+02:00';
let api: PublicApi, id: string, workbench: Workbench, close = async () => {};

before(async () => {
  api = await openTestAccount();
  const categoryId = (await api.get<{ id: string; name: string }[]>('/posting-categories')).find((c) => c.name === 'Einnahmen')!.id;
  ({ id } = await api.post<{ id: string }>('/vouchers', { type: 'salesinvoice', voucherStatus: 'open', voucherNumber: number, voucherDate: at, dueDate: at, totalGrossAmount: 238, totalTaxAmount: 38, taxType: 'gross', useCollectiveContact: true, voucherItems: [{ amount: 238, taxAmount: 38, taxRatePercent: 19, categoryId }] }));
  ({ workbench, close } = await openRealWorkbench(api, logbook, async (page) => {
    const { outcome, detail } = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', trigger, lines: [{ date: '2026-12-15', name: customer, purpose: `Anzahlung ${number}`, cents: 11900 }] });
    assert.equal(outcome, 'done', detail);
  }));
  await workbench.begin({ job: 'readTransactions' });
});
after(async () => { await close(); logbook.close(); });

test('nach einer Teilzahlung wird nur der Rest ausgebucht', async () => {
  const line = workbench.transactions().find((t) => t.name === customer)!, plan = workbench.planLink(line.id, [id]);
  if ('no' in plan) assert.fail(plan.no);
  await workbench.linkPayment(line.id, [id], plan);
  await assert.rejects(workbench.writeOff(id, 23800, 'Insolvenz'), /nicht genau den gezahlten Betrag/);
  await workbench.writeOff(id, 11900, 'Insolvenz');
  const { openAmount, voucherStatus, paymentItems } = await api.get<{ openAmount: number; voucherStatus: string; paymentItems: { paymentItemType: string; amount: number }[] }>(`/payments/${id}`);
  assert.deepEqual([openAmount, voucherStatus, paymentItems.find((p) => p.paymentItemType === 'irrecoverableReceivable')?.amount], [0, 'paid', 119]);
});
