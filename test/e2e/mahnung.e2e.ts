/** Im Testkonto: eine überfällige Rechnung erinnern, mit Gebühr mahnen, die E-Mail dazu ansehen, ohne sie zu senden, und die Zahlung samt Gebühr verknüpfen. Durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf eine Rechnung, zwei Schreiben und einen Umsatz an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { importTransactions } from '../../src/lexware/transactions.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';
import { readCustomers } from '../../src/lexware/readBooks.ts';

const run = String(Date.now()).slice(-7), logbook = new Logbook(':memory:');
const cents = 10_000 + Number(run.slice(-4)), at = '2026-12-01T12:00:00.000+01:00';
let api: PublicApi, page: Page, workbench: Workbench, close = async () => {}, invoice = '';

before(async () => {
  api = await openTestAccount();
  const contact = (await readCustomers(api)).find((c) => c.country === 'DE')!;
  ({ id: invoice } = await api.post<{ id: string }>('/invoices?finalize=true', { voucherDate: at, title: 'Rechnung', address: { contactId: contact.id }, totalPrice: { currency: 'EUR' }, taxConditions: { taxType: 'gross' }, paymentConditions: { paymentTermLabel: 'Sofort fällig', paymentTermDuration: 1 }, shippingConditions: { shippingType: 'service', shippingDate: at }, lineItems: [{ type: 'custom', name: 'Ware', quantity: 1, unitName: 'Stück', unitPrice: { currency: 'EUR', grossAmount: cents / 100, taxRatePercentage: 19 } }] }));
  ({ page, workbench, close } = await openRealWorkbench(api, logbook));
});
after(async () => { await close(); logbook.close(); });

test('Erinnerung, dann Mahnung mit Gebühr und Frist, und die E-Mail dazu nur ansehen', async () => {
  await workbench.remind(invoice);
  const plan = await workbench.planReminder(invoice, { kind: 'dunning', feeCents: 500, payUntil: '2027-01-08' });
  assert.deepEqual([plan.title, plan.earlier.map((l) => l.title), plan.totalCents], ['Mahnung', ['Zahlungserinnerung'], cents + 500]);
  await workbench.remind(invoice, plan);
  const letters = await workbench.letters(invoice);
  assert.deepEqual(letters.map((l) => l.title).sort(), ['Mahnung', 'Zahlungserinnerung']);
  const { mail } = await workbench.previewMail({ id: letters.find((l) => l.title === 'Mahnung')!.id, kind: 'dunning' });
  assert.deepEqual([mail.number, mail.grossCents, mail.draft, mail.sentOn], [plan.number, cents + 500, false, []]);
  assert.match(mail.subject, /^Mahnung/);
  assert.match(mail.attachments.join(), /^Mahnung_/);
});

test('der Kunde zahlt samt Gebühr: Belegritter erkennt es und verknüpft nach dem Ja', async () => {
  const { voucherNumber } = await api.get<{ voucherNumber: string }>(`/invoices/${invoice}`);
  const { outcome, detail } = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', trigger: { kind: 'user', device: 'desktop' }, lines: [{ date: '2026-12-24', name: `Mahnzahler ${run}`, purpose: `${voucherNumber} samt Gebühr`, cents: cents + 500 }] });
  assert.equal(outcome, 'done', detail);
  await workbench.begin({ job: 'readTransactions' });
  const row = () => workbench.transactions().find((r) => r.name === `Mahnzahler ${run}`)!;
  assert.equal(row().confirm, 'dunning', JSON.stringify(row()));
  await workbench.confirmTransaction(row().id, row().match!.message);
  const { voucherStatus, paymentItems } = await api.get<{ voucherStatus: string; paymentItems: { paymentItemType: string; amount: number }[] }>(`/payments/${invoice}`);
  assert.equal(voucherStatus, 'paid');
  assert.equal(paymentItems.find((i) => i.paymentItemType === 'dunningCosts')?.amount, 5);
});
