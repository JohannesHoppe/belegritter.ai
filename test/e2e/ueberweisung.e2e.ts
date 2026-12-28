import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { prepareTransfer, type TransferOrder } from '../../src/lexware/prepareTransfer.ts';
import { checkAccount } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { inventedIban } from '../../testdaten/belege.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

// Am Testkonto hängt keine Bank. Gespeichert wird nur die Vorlage am Beleg.
const run = String(Date.now()).slice(-7);
const trigger = { kind: 'user', device: 'desktop' } as const;
let api: PublicApi, page: Page, close = async () => {};

before(async () => {
  api = await openTestAccount();
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  await checkAccount(page, await testAccount(api));
});
after(() => close());

test('H1: Überweisung am Beleg vorbereiten, zurücklesen, und nie eine zweite', async () => {
  const categories = await api.get<{ id: string; name: string }[]>('/posting-categories');
  const supplier = `Drahtwerk Klinke ${run} GmbH`, number = `UE-${run}`;
  const { id } = await api.post<{ id: string }>('/vouchers', {
    type: 'purchaseinvoice', voucherStatus: 'open', voucherNumber: number, voucherDate: '2026-12-10T00:00:00.000+01:00', dueDate: '2027-01-15T00:00:00.000+01:00', totalGrossAmount: 1234.56, totalTaxAmount: 197.11, taxType: 'gross',
    useCollectiveContact: true, contactName: supplier, voucherItems: [{ amount: 1234.56, taxAmount: 197.11, taxRatePercent: 19, categoryId: categories.find((c) => c.name === 'Bürobedarf')!.id }],
  });
  const logbook = new Logbook(':memory:');
  const order: TransferOrder = { voucherId: id, supplier, number, transfer: { recipient: supplier, iban: inventedIban('4711'), cents: 123456, purpose: `USt November 2026, St.-Nr. 12/345/67890 ${run}` } };
  assert.deepEqual(await prepareTransfer(page, api, logbook, order, trigger, 'Test'), { outcome: 'done', detail: '' });
  assert.equal((await api.get<{ voucherStatus: string }>(`/vouchers/${id}`)).voucherStatus, 'open', 'vorbereitet ist nicht bezahlt');
  await assert.rejects(prepareTransfer(page, api, logbook, order, trigger, 'Test'), /schon vorbereitet/);
  // Auch ohne Logbuch sieht er es am Beleg.
  const fresh = new Logbook(':memory:');
  await assert.rejects(prepareTransfer(page, api, fresh, order, trigger, 'Test'), /schon eine Überweisung/);
  assert.equal(fresh.list().length, 0);
  logbook.close();
  fresh.close();
});
