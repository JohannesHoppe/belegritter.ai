/** Im Testkonto: Eine Anzahlung nach dem Ja als Teilzahlung verknüpfen, dann den Rest auf Zuruf. Dazu eine Kartenabrechnung, für die noch ein Beleg fehlt. Durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf eine Rechnung, zwei Ausgaben und drei Umsätze an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { importTransactions } from '../../src/lexware/transactions.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), logbook = new Logbook(':memory:'), name = `Ratenzahler ${run}`, at = '2026-12-01T12:00:00.000+01:00';
const grossCents = 20_000 + Number(run.slice(-4)), firstCents = 5000;
let api: PublicApi, workbench: Workbench, close = async () => {}, invoice = '', number = '';
const card = `Kartenbank ${run}`, slips: string[] = [];
const open = async () => Math.round((await api.get<{ openAmount: number }>(`/payments/${invoice}`)).openAmount * 100);
const row = (cents: number) => workbench.transactions().find((r) => r.name === name && r.cents === cents)!;

before(async () => {
  api = await openTestAccount();
  const contact = (await api.get<{ content: { id: string; addresses?: { billing?: unknown[] } }[] }>('/contacts?customer=true&size=100')).content.find((c) => c.addresses?.billing?.length === 1)!;
  ({ id: invoice } = await api.post<{ id: string }>('/invoices?finalize=true', { voucherDate: at, title: 'Rechnung', address: { contactId: contact.id }, totalPrice: { currency: 'EUR' }, taxConditions: { taxType: 'gross' }, shippingConditions: { shippingType: 'service', shippingDate: at }, lineItems: [{ type: 'custom', name: `Probe ${run}`, quantity: 1, unitName: 'Stück', unitPrice: { currency: 'EUR', grossAmount: grossCents / 100, taxRatePercentage: 19 } }] }));
  ({ voucherNumber: number } = await api.get<{ voucherNumber: string }>(`/invoices/${invoice}`));
  const categoryId = (await api.get<{ id: string; name: string }[]>('/posting-categories')).find((c) => c.name === 'Bürobedarf')!.id;
  for (const [i, amount] of [30, 20].entries()) slips.push((await api.post<{ id: string }>('/vouchers', {
    type: 'purchaseinvoice', voucherStatus: 'open', voucherNumber: `KZ${i + 1}-${run}`, voucherDate: at, dueDate: at, totalGrossAmount: amount, totalTaxAmount: 0, taxType: 'gross', useCollectiveContact: true, contactName: `Schreibstube ${run}`,
    voucherItems: [{ amount, taxAmount: 0, taxRatePercent: 0, categoryId }],
  })).id);
  ({ workbench, close } = await openRealWorkbench(api, logbook, async (page) => {
    const { outcome, detail } = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', trigger: { kind: 'user', device: 'desktop' }, lines: [
      { date: '2026-12-15', name, purpose: `Anzahlung ${number}`, cents: firstCents }, { date: '2026-12-22', name, purpose: 'Rest', cents: grossCents - firstCents },
      { date: '2026-12-16', name: card, purpose: 'Abrechnung', cents: -7500 },
    ] });
    assert.equal(outcome, 'done', detail);
  }));
  await workbench.begin({ job: 'readTransactions' });
});
after(async () => { await close(); logbook.close(); });

test('Anzahlung: Die Rechnung bleibt mit dem Rest offen', async () => {
  assert.equal(row(firstCents).confirm, 'partial', JSON.stringify(row(firstCents)));
  await workbench.confirmTransaction(row(firstCents).id, row(firstCents).match!.message);
  assert.equal(await open(), grossCents - firstCents);
  assert.equal(row(firstCents).state, 'assigned');
});

test('der Rest auf Zuruf: Danach ist die Rechnung bezahlt', async () => {
  const rest = grossCents - firstCents;
  assert.deepEqual(workbench.planLink(row(rest).id, [invoice]), { leftCents: 0, discountCents: 0 });
  await workbench.linkPayment(row(rest).id, [invoice], { leftCents: 0, discountCents: 0 });
  assert.equal((await api.get<{ voucherStatus: string }>(`/invoices/${invoice}`)).voucherStatus, 'paid');
});

test('Kartenabrechnung: Zwei Belege sind bezahlt, was noch fehlt, bleibt am Umsatz offen', async () => {
  const line = () => workbench.transactions().find((r) => r.name === card)!, plan = workbench.planLink(line().id, slips);
  assert.deepEqual(plan, { leftCents: 0, discountCents: 0, overCents: 2500 });
  await workbench.linkPayment(line().id, slips, { leftCents: 0, discountCents: 0, overCents: 2500 });
  for (const id of slips) assert.equal((await api.get<{ voucherStatus: string }>(`/vouchers/${id}`)).voucherStatus, 'paid');
  await workbench.begin({ job: 'readTransactions' });
  assert.equal(line().state, 'partial');
});
