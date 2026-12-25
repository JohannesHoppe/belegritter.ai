/** Im Testkonto: Abschlag zu einem Angebot und ohne Angebot, danach die Schlussrechnung. Durch denselben Arbeitsplatz wie in der Anwendung. Verschickt nichts. Legt je Lauf einen Kunden, zwei Angebote und vier Rechnungen an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { permitting } from '../../src/core/neverPress.ts';
import type { Project } from '../../src/lexware/downPayment.ts';
import { checkAccount, openLexware } from '../../src/lexware/transactions.ts';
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
let contact: { id: string; name: string };
let api: PublicApi, page: Page, workbench: Workbench, close = async () => {};

before(async () => {
  api = await openTestAccount();
  const name = `Burg Zinne ${run} GmbH`, { id } = await api.post<{ id: string }>('/contacts', { version: 0, roles: { customer: {} }, company: { name }, addresses: { billing: [{ street: 'Burgweg 1', zip: '12345', city: 'Ritterberg', countryCode: 'DE' }] } });
  contact = { id, name };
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

/** Schließt den Entwurf ab, ohne ihn zu verschicken, und trägt ihn als bezahlt ein. Beides macht Belegritter nicht selbst. */
async function finishAndPay(id: string): Promise<void> {
  await page.goto('about:blank');
  await openLexware(page, `/permalink/down-payment-invoices/edit/${id}`);
  await permitting('Weiter zur Vorschau', () => page.getByRole('button', { name: /^weiter zur vorschau$/i }).click());
  const split = page.getByRole('button', { name: 'select merge strategy' }), without = page.getByRole('button', { name: 'Weiter ohne E-Rechnung' }), later = page.getByRole('button', { name: 'Mache ich später' });
  await without.or(later).or(split).first().waitFor({ timeout: 40_000 });
  if (await without.isVisible()) await without.click();
  await split.waitFor({ timeout: 40_000 });
  if (await later.waitFor({ timeout: 6000 }).then(() => true, () => false)) await later.click();
  // Lexware merkt sich die letzte Wahl als großen Knopf. Im Menü daneben stehen dann nur die anderen.
  const words = 'Abschließen + speichern', main = page.getByRole('button', { name: /^abschlie(ß|ss)en \+ speichern$/i });
  if (!await main.isVisible()) await split.click();
  await permitting(words, () => main.or(page.getByRole('menuitem', { name: words })).filter({ visible: true }).first().click());
  await page.waitForURL(/vouchers#/, { timeout: 40_000 });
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
  await assert.rejects(workbench.viewQuote(project.id), /schon einen Abschlag.*Schlussrechnung/);
  await assert.rejects(workbench.planDownPayment({ cents: 400000, free: false }, { project }), /mehr als die/);
  // Bis vor den letzten Klick, verschickt wird nichts.
  const { mail } = await workbench.previewMail({ id: id!, kind: 'downPayment' });
  assert.deepEqual([mail.grossCents, mail.draft], [238000, true]);
  await finishAndPay(id!);
  const closing = await workbench.planClosing(project);
  assert.equal(closing.claimCents, 357000);
  await workbench.createProjectInvoice(closing);
  await assert.rejects(workbench.planClosing(project), /schon die Rechnung/);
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
