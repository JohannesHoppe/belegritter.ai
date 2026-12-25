/** Im Testkonto: eine überfällige Rechnung erinnern, mit Gebühr mahnen, die E-Mail dazu ansehen, ohne sie zu senden, und die Zahlung samt Gebühr verknüpfen. Durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf eine Rechnung, zwei Schreiben und einen Umsatz an. Braucht ein angemeldetes Fenster. */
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

const run = String(Date.now()).slice(-7), logbook = new Logbook(':memory:'), permissions = new PermissionStore(':memory:');
const cents = 10_000 + Number(run.slice(-4)), at = '2026-12-01T12:00:00.000+01:00';
let api: PublicApi, page: Page, workbench: Workbench, close = async () => {}, invoice = '';

before(async () => {
  api = await openTestAccount();
  const contact = (await api.get<{ content: { id: string }[] }>('/contacts?customer=true&size=1')).content[0]!;
  ({ id: invoice } = await api.post<{ id: string }>('/invoices?finalize=true', { voucherDate: at, title: 'Rechnung', address: { contactId: contact.id }, totalPrice: { currency: 'EUR' }, taxConditions: { taxType: 'gross' }, paymentConditions: { paymentTermLabel: 'Sofort fällig', paymentTermDuration: 1 }, shippingConditions: { shippingType: 'service', shippingDate: at }, lineItems: [{ type: 'custom', name: 'Ware', quantity: 1, unitName: 'Stück', unitPrice: { currency: 'EUR', grossAmount: cents / 100, taxRatePercentage: 19 } }] }));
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
