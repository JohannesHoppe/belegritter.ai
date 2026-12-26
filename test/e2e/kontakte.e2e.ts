/** Im Testkonto: doppelte Kontakte finden, einen archivieren und zurückholen, durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf vier Kontakte und einen Beleg an und lässt die Kontakte im Archiv. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { doubledContacts, planArchive, type ContactCard } from '../../src/core/doubledContacts.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const name = `Archivhof ${String(Date.now()).slice(-7)}`, logbook = new Logbook(':memory:');
let api: PublicApi, workbench: Workbench, close = async () => {};
const mine = async () => (await workbench.contactCards()).filter((c) => c.name.includes(name));
const plans = async () => { const groups = doubledContacts(await mine()), counts = await workbench.countDocuments(groups.flat().map((c) => c.id)); return groups.map((g) => planArchive(g, counts)); };

before(async () => {
  api = await openTestAccount();
  const add = async (more: object) => (await api.post<{ id: string }>('/contacts', { version: 0, roles: { vendor: {} }, ...more })).id;
  await add({ company: { name } });
  const used = await add({ company: { name: `${name} GmbH` } });
  await add({ roles: { customer: {} }, person: { firstName: 'Zita', lastName: name } });
  await add({ roles: { customer: {} }, person: { firstName: 'Zita', lastName: name } });
  const category = (await api.get<{ id: string; name: string }[]>('/posting-categories')).find((c) => c.name === 'Porto')!;
  await api.post('/vouchers', { type: 'purchaseinvoice', voucherNumber: name, voucherDate: '2026-12-22', dueDate: '2026-12-22', totalGrossAmount: 10, totalTaxAmount: 0, taxType: 'gross', useCollectiveContact: false, contactId: used, voucherItems: [{ amount: 10, taxAmount: 0, taxRatePercent: 0, categoryId: category.id }] });
  ({ workbench, close } = await openRealWorkbench(api, logbook));
});
after(async () => {
  await workbench?.archiveContacts((await mine()).filter((c) => !c.archived), false);
  await close();
  logbook.close();
});

test('von gleichen Firmen bleibt die mit dem Beleg, von gleichen Personen die ältere; zurückholen geht', async () => {
  const [firm, person] = (await plans()).toSorted((a, b) => Number(a.keep.person) - Number(b.keep.person));
  assert.equal(firm!.keep.name, `${name} GmbH`);
  assert.ok(Number(person!.keep.number) < Number(person!.archive[0]!.number));
  const gone: ContactCard[] = [...firm!.archive, ...person!.archive];
  assert.deepEqual(await workbench.archiveContacts(gone, false), { done: 2 });
  assert.deepEqual((await mine()).filter((c) => c.archived).map((c) => c.id).sort(), gone.map((c) => c.id).sort());
  assert.deepEqual(await plans(), []);
  assert.deepEqual(await workbench.archiveContacts([gone[1]!], true), { done: 1 });
  assert.equal((await mine()).filter((c) => c.archived).length, 1);
});
