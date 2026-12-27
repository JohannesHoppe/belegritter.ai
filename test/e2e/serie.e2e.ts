/** Im Testkonto: aus einer Rechnung eine Serie machen. Durch denselben Arbeitsplatz wie in der Anwendung. Verschickt nichts. Legt je Lauf einen Kunden, eine Rechnung und eine Serienvorlage an, die nach der zweiten Rechnung endet. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), logbook = new Logbook(':memory:');
const at = '2026-12-22T12:00:00.000+01:00';
let contact: { id: string; name: string };
let api: PublicApi, workbench: Workbench, close = async () => {};

before(async () => {
  api = await openTestAccount();
  const name = `Burg Zinne ${run} GmbH`, { id } = await api.post<{ id: string }>('/contacts', { version: 0, roles: { customer: {} }, company: { name }, addresses: { billing: [{ street: 'Burgweg 1', zip: '12345', city: 'Ritterberg', countryCode: 'DE' }] } });
  contact = { id, name };
  ({ workbench, close } = await openRealWorkbench(api, logbook));
});
after(async () => { await close(); logbook.close(); });


test('aus einer Rechnung wird eine Serie, die nur Entwürfe anlegt und sich anhalten und fortsetzen lässt', async () => {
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

  const series = async () => (await workbench.series()).find((s) => s.customer === contact.name)!, running = await series();
  await workbench.changeSeries(running);
  assert.equal((await series()).next, undefined);
  await assert.rejects(workbench.changeSeries(running), /etwas geändert/);
  await workbench.changeSeries(await series(), '2027-03-01');
  assert.deepEqual(await series(), { ...running, next: '2027-03-01' });
});
