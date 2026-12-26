/** Im Testkonto: einen Kontakt anlegen und seine Angaben ändern, nur über die Public API. Legt je Lauf zwei Kontakte an. */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { planEdit, planNew, saveContact } from '../../src/lexware/editContact.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

const run = String(Date.now()).slice(-7), user = { kind: 'user', device: 'desktop' } as const, logbook = new Logbook(':memory:');
let api: PublicApi;
before(async () => { api = await openTestAccount(); });
const add = async (contact: Parameters<typeof planNew>[1], facts: Parameters<typeof planNew>[2]) => {
  const plan = await planNew(api, contact, facts);
  assert.ok(!('exists' in plan));
  assert.deepEqual(await saveContact(api, logbook, plan, user).then((r) => [r.outcome, r.detail]), ['done', '']);
  const again = await planNew(api, contact, facts);
  assert.ok('exists' in again, 'ein zweites Mal legt er ihn nicht an');
  return again.exists;
};

test('Firma anlegen, dann E-Mail, Telefon und Anschrift ändern', async () => {
  const { id, city, roles } = await add({ name: `Kontakthof ${run} GmbH`, role: 'customer' }, { email: 'alt@beispiel.example', address: { street: 'Alt 1', zip: '12345', city: 'Altstadt' } });
  assert.deepEqual([city, roles], ['Altstadt', ['customer']]);
  const stale = await planEdit(api, id, { email: 'veraltet@beispiel.example' });
  const plan = await planEdit(api, id, { email: 'neu@beispiel.example', phone: { number: '0151 000 11 22', mobile: true }, address: { street: 'Neu 3', zip: '54321', city: 'Neustadt' } });
  assert.equal(plan.changes.length, 3);
  assert.deepEqual(await saveContact(api, logbook, plan, user).then((r) => [r.outcome, r.detail]), ['done', '']);
  const late = await saveContact(api, logbook, stale, user);
  assert.deepEqual([late.outcome, /an anderer Stelle geändert/.test(late.detail)], ['failed', true]);
  assert.deepEqual((await planEdit(api, id, { email: 'neu@beispiel.example' })).changes, []);
});

test('Person als Lieferant anlegen; eine kaputte Adresse lehnt Lexware ab', async () => {
  const { id, listed, roles } = await add({ name: `Zita Kontakthof${run}`, role: 'vendor', person: { salutation: 'Frau' } }, {});
  assert.deepEqual([listed, roles], [`Kontakthof${run}, Zita`, ['vendor']]);
  const bad = await saveContact(api, logbook, await planEdit(api, id, { email: 'kaputt@' }), user);
  assert.deepEqual([bad.outcome, bad.detail], ['failed', 'Lexware hält die E-Mail-Adresse für ungültig.']);
});
