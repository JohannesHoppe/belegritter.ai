/** Im Testkonto: zwei Sammelauszahlungen zuordnen, eine mit Gebühr in der Differenz, eine mit Gutschrift und Gebührenbeleg. Durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf drei Rechnungen, eine Gutschrift, einen Beleg und zwei Umsätze an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { checkAccount, importTransactions } from '../../src/lexware/transactions.ts';
import { Live } from '../../src/server/live.ts';
import { Workbench } from '../../src/server/workbench.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { PermissionStore } from '../../src/storage/permissionStore.ts';
import { QuestionStore } from '../../src/storage/questionStore.ts';
import { RuleStore } from '../../src/storage/ruleStore.ts';
import { TextStore } from '../../src/storage/textStore.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

const run = String(Date.now()).slice(-7), trigger = { kind: 'user', device: 'desktop' } as const, logbook = new Logbook(':memory:'), permissions = new PermissionStore(':memory:');
const shop = `Marktplatz ${run}`, at = '2026-12-10T12:00:00.000+01:00', cents = 10_000 + Number(run.slice(-4));
let api: PublicApi, page: Page, workbench: Workbench, close = async () => {};
const sales: string[] = [];
let refund = '', refundId = '', fee = '';
const status = async (path: string) => (await api.get<{ voucherStatus: string }>(path)).voucherStatus;
const settle = async (said: string[], tax: 'with' | 'without') => {
  const found = workbench.planPayout(said, (l) => l.name === shop);
  assert.ok('plan' in found, JSON.stringify(found));
  await workbench.bookPayout(found.plan, tax);
  return found.plan;
};

before(async () => {
  api = await openTestAccount();
  const contact = (await api.get<{ content: { id: string }[] }>('/contacts?customer=true&size=1')).content[0]!;
  const written = (title: string, gross: number) => ({ voucherDate: at, title, address: { contactId: contact.id }, totalPrice: { currency: 'EUR' }, taxConditions: { taxType: 'gross' }, lineItems: [{ type: 'custom', name: 'Ware', quantity: 1, unitName: 'Stück', unitPrice: { currency: 'EUR', grossAmount: gross / 100, taxRatePercentage: 19 }, discountPercentage: 0 }] });
  const number = async (path: string) => (await api.get<{ voucherNumber: string }>(path)).voucherNumber;
  for (const gross of [cents, cents + 1, cents + 2]) {
    const { id } = await api.post<{ id: string }>('/invoices?finalize=true', { ...written('Rechnung', gross), shippingConditions: { shippingType: 'service', shippingDate: at } });
    sales.push(id);
  }
  ({ id: refundId } = await api.post<{ id: string }>('/credit-notes?finalize=true', written('Rechnungskorrektur', 2000)));
  refund = await number(`/credit-notes/${refundId}`);
  const category = (await api.get<{ id: string; name: string }[]>('/posting-categories')).find((c) => c.name === 'Telekommunikation')!.id;
  await api.post('/vouchers', { type: 'purchaseinvoice', voucherStatus: 'open', voucherNumber: `GB-${run}`, voucherDate: at, dueDate: at, totalGrossAmount: 11.9, totalTaxAmount: 1.9, taxType: 'gross', useCollectiveContact: true, voucherItems: [{ amount: 11.9, taxAmount: 1.9, taxRatePercent: 19, categoryId: category }] });
  fee = `GB-${run}`;
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  await checkAccount(page, 'Elektro Ritterberg');
  const { outcome, detail } = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', trigger, lines: [
    { date: '2026-12-15', name: shop, purpose: 'Payout Stripe', cents: 2 * cents + 1 - 535 }, { date: '2026-12-16', name: shop, purpose: 'Payout Etsy', cents: cents + 2 - 2000 - 1190 },
  ] });
  assert.equal(outcome, 'done', detail);
  permissions.set((await api.get<{ organizationId: string }>('/profile')).organizationId, true);
  workbench = new Workbench({
    live: new Live(), api, inbox: '', rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook, permissions, today: () => '2026-12-25', page: async () => page,
    readFile: () => Promise.reject(new Error('Hier wird nichts gelesen.')), translate: () => Promise.reject(new Error('Ohne KI.')), translateSales: () => Promise.reject(new Error('Ohne KI.')), checkReading: () => {}, loadReading: async () => {},
  });
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
});
after(async () => { await close(); logbook.close(); });

test('zwei Rechnungen, die Gebühr steckt in der Differenz', async () => {
  const numbers = await Promise.all(sales.slice(0, 2).map(async (id) => (await api.get<{ voucherNumber: string }>(`/invoices/${id}`)).voucherNumber));
  const plan = await settle(['Auszahlung von Stripe', numbers.join(', ')], 'with');
  assert.deepEqual([plan.entries.length, plan.feeCents], [2, 535]);
  for (const id of sales.slice(0, 2)) assert.equal(await status(`/invoices/${id}`), 'paid');
});

test('Rechnung, Gutschrift und Gebührenbeleg zusammen, ohne Differenz', async () => {
  const { voucherNumber } = await api.get<{ voucherNumber: string }>(`/invoices/${sales[2]!}`);
  const plan = await settle([`Auszahlung von Etsy: ${fee}, ${refund}, ${voucherNumber}`], 'without');
  assert.deepEqual([plan.entries.length, plan.feeCents], [3, 0]);
  assert.deepEqual([await status(`/invoices/${sales[2]!}`), await status(`/credit-notes/${refundId}`)], ['paid', 'paidoff']);
  assert.ok(workbench.transactionsLike((l) => l.name === shop).length === 2);
  assert.ok(workbench.transactions().filter((t) => t.name === shop).every((t) => t.state === 'assigned'));
});
