/** Im Testkonto: aus einer Rechnung eine Serie machen. Durch denselben Arbeitsplatz wie in der Anwendung. Verschickt nichts. Legt je Lauf einen Kunden, eine Rechnung und eine Serienvorlage an, die nach der zweiten Rechnung endet. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { checkAccount } from '../../src/lexware/transactions.ts';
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


test('aus einer Rechnung wird eine Serie, die nur Entwürfe anlegt', async () => {
  const { id } = await api.post<{ id: string }>('/invoices?finalize=true', {
    voucherDate: at, address: { contactId: contact.id }, title: 'Rechnung', totalPrice: { currency: 'EUR' }, taxConditions: { taxType: 'net' }, shippingConditions: { shippingType: 'service', shippingDate: at },
    lineItems: [{ type: 'custom', name: 'Wartung Zugbrücke', quantity: 1, unitName: 'Pauschale', discountPercentage: 0, unitPrice: { currency: 'EUR', netAmount: 90, taxRatePercentage: 19 } }],
  });
  const wish = { interval: 'jährlich', first: '2027-02-15', last: '2028-02-15' } as const, plan = await workbench.planSeries(id, wish);
  assert.deepEqual([plan.grossCents, plan.service], [10710, 'day']);
  // Dem Testkonto fehlen Angaben für die E-Rechnung. Ohne ein zweites Ja wird nichts gespeichert.
  const missing = await workbench.createSeries(plan, false);
  assert.ok(missing && missing.length > 0 && missing.every((m) => m.length > 5), JSON.stringify(missing));
  assert.deepEqual(await workbench.planSeries(id, wish), plan);
  assert.equal(await workbench.createSeries(plan, true), undefined);
  await assert.rejects(workbench.planSeries(id, wish), /läuft schon eine Serie/);
});
