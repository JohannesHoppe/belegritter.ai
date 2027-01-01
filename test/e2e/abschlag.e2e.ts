/** Im Testkonto: Abschlag zu einem Angebot und ohne Angebot, danach die Schlussrechnung. Durch denselben Arbeitsplatz wie in der Anwendung. Verschickt nichts. Legt je Lauf einen Kunden, zwei Angebote und vier Rechnungen an, zwei davon schließt er ab. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { readEntries } from '../../src/lexware/readBooks.ts';
import { finishDraft, viewDraft } from '../../src/lexware/finishDraft.ts';
import type { Project } from '../../src/lexware/downPayment.ts';
import { openLexware } from '../../src/lexware/transactions.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), logbook = new Logbook(':memory:');
const at = '2026-12-22T12:00:00.000+01:00';
let contact: { id: string; name: string };
let api: PublicApi, page: Page, workbench: Workbench, close = async () => {};

before(async () => {
  api = await openTestAccount();
  const name = `Burg Zinne ${run} GmbH`, { id } = await api.post<{ id: string }>('/contacts', { version: 0, roles: { customer: {} }, company: { name }, addresses: { billing: [{ street: 'Burgweg 1', zip: '12345', city: 'Ritterberg', countryCode: 'DE' }] } });
  contact = { id, name };
  ({ page, workbench, close } = await openRealWorkbench(api, logbook));
});
after(async () => { await close(); logbook.close(); });


/** Ein Angebot über 5.000 €, je nach `taxType` netto oder brutto. */
async function quote(taxType: 'net' | 'gross'): Promise<Project> {
  const { id } = await api.post<{ id: string }>('/quotations?finalize=true', {
    voucherDate: at, expirationDate: '2027-01-24T12:00:00.000+01:00', address: { contactId: contact.id }, title: 'Angebot', totalPrice: { currency: 'EUR' }, taxConditions: { taxType },
    lineItems: [{ type: 'custom', name: 'Zugbrücke nachrüsten', quantity: 1, unitName: 'Pauschale', discountPercentage: 0, unitPrice: { currency: 'EUR', [taxType === 'net' ? 'netAmount' : 'grossAmount']: 5000, taxRatePercentage: 19 } }],
  });
  const { voucherNumber: number, totalPrice } = await api.get<{ voucherNumber: string; totalPrice: { totalGrossAmount: number } }>(`/quotations/${id}`);
  return { id, type: 'quotation', number, customer: contact.name, grossCents: Math.round(totalPrice.totalGrossAmount * 100) };
}
const downPaymentsOf = async ({ id }: Project) => (await api.get<{ relatedVouchers: { id: string; voucherType: string }[] }>(`/quotations/${id}`)).relatedVouchers.filter((v) => v.voucherType === 'downpaymentinvoice').map((v) => v.id);

/** Schließt den Entwurf ab und trägt ihn als bezahlt ein, das Zweite wie von Hand. */
async function finishAndPay(id: string): Promise<void> {
  assert.equal((await finishDraft(page, api, logbook, await viewDraft(api, { id, kind: 'downPayment' }), ['details', 'eInvoice'], { kind: 'user', device: 'desktop' })).outcome, 'done');
  await page.goto('about:blank');
  await openLexware(page, `/permalink/down-payment-invoices/view/${id}`);
  await page.getByRole('button', { name: 'Zahlung erfassen', exact: true }).first().click();
  const dialog = page.locator('.modal-content').filter({ hasText: 'Zahlart' });
  await dialog.getByText('Privat', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Zahlung erfassen', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
}

test('Abschlag zu einem Angebot, und nach der Zahlung die Schlussrechnung', async () => {
  const project = await quote('net');
  const plan = await workbench.planDownPayment({ percent: 40, free: false }, { project });
  assert.deepEqual([plan.totals.netCents, plan.totals.grossCents, plan.earlierCents], [200000, 238000, 0]);
  await workbench.createProjectInvoice(plan);
  const [id] = await downPaymentsOf(project);
  await assert.rejects(workbench.planClosing(project), /noch ein Entwurf/);
  await assert.rejects(workbench.viewSource({ id: project.id, type: 'quotation' }, 'invoice'), /schon einen Abschlag.*Schlussrechnung/);
  await assert.rejects(workbench.planDownPayment({ cents: 400000, free: false }, { project }), /mehr als die/);
  // Bis vor den letzten Klick, verschickt wird nichts.
  const { mail } = await workbench.previewMail({ id: id!, kind: 'downPayment' });
  assert.deepEqual([mail.grossCents, mail.draft], [238000, true]);
  await finishAndPay(id!);
  const closing = await workbench.planClosing(project);
  assert.equal(closing.claimCents, 357000);
  await workbench.createProjectInvoice(closing);
  await assert.rejects(workbench.planClosing(project), /schon die Rechnung/);
  // Abgeschlossen zählt sie nur noch mit dem Rest, obwohl sie die ganze Leistung nennt.
  const { relatedVouchers } = await api.get<{ relatedVouchers: { id: string; voucherType: string }[] }>(`/quotations/${project.id}`), last = relatedVouchers.find((v) => v.voucherType === 'invoice')!;
  assert.equal((await finishDraft(page, api, logbook, await viewDraft(api, { id: last.id, kind: 'invoice' }), ['details', 'eInvoice'], { kind: 'user', device: 'desktop' })).outcome, 'done');
  // Die Belegliste hinkt bis zu einer Minute nach.
  const listed = async () => (await readEntries(api)).find((e) => e.id === last.id && e.status !== 'draft');
  const until = Date.now() + 120_000;
  let entry = await listed();
  while (!entry && Date.now() < until) { await new Promise((r) => setTimeout(r, 5000)); entry = await listed(); }
  assert.ok(entry);
  assert.equal(entry.grossCents, 595000, 'die Belegliste nennt die ganze Leistung');
  await workbench.freshen();
  assert.deepEqual((await workbench.sums({ from: '2026-12', to: entry.date!.slice(0, 7) }, contact.name)).income, { count: 2, cents: 595000 });
});

test('Abschlag zu einem Angebot mit Bruttopreisen, netto genannt', async () => {
  const project = await quote('gross'), plan = await workbench.planDownPayment({ cents: 100000, prices: 'net', free: false }, { project });
  assert.equal(plan.totals.grossCents, 119000);
  await workbench.createProjectInvoice(plan);
  assert.equal((await downPaymentsOf(project)).length, 1);
});

test('Abschlag ohne Angebot', async () => {
  await workbench.createProjectInvoice(await workbench.planDownPayment({ cents: 50000, free: true }, { customer: contact.name }));
});
