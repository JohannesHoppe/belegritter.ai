/** Im Testkonto: Entwürfe jeder Art fertigstellen, ohne sie zu verschicken. Legt je Lauf fünf Belege an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import { finishDraft, viewDraft } from '../../src/lexware/finishDraft.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { readCustomers } from '../../src/lexware/readBooks.ts';
import { salesPaths, type SalesKind } from '../../src/lexware/sendSales.ts';
import { checkAccount } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

const user = { kind: 'user', device: 'desktop' } as const, logbook = new Logbook(':memory:'), at = `${new Date().toISOString().slice(0, 10)}T12:00:00.000+01:00`;
let api: PublicApi, page: Page, close = async () => {}, contactId = '';
before(async () => {
  api = await openTestAccount();
  contactId = (await readCustomers(api)).find((c) => c.country === 'DE')!.id;
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  await checkAccount(page, await testAccount(api));
});
after(async () => { await close(); logbook.close(); });

for (const kind of ['invoice', 'quotation', 'orderConfirmation', 'deliveryNote', 'creditNote'] as SalesKind[]) {
  test(`${kind}: erst die Rückfrage von Lexware, dann fertig`, async () => {
    const { id } = await api.post<{ id: string }>(`/${salesPaths[kind]}`, {
      voucherDate: at, address: { contactId }, taxConditions: { taxType: 'net' }, ...(kind === 'deliveryNote' ? {} : { totalPrice: { currency: 'EUR' } }), ...(kind === 'quotation' ? { expirationDate: at } : { shippingConditions: { shippingType: 'service', shippingDate: at } }),
      lineItems: [{ type: 'custom', name: 'Leitung prüfen', quantity: 1.5, unitName: 'Stunde', unitPrice: { currency: 'EUR', netAmount: 33.33, taxRatePercentage: 19 }, discountPercentage: 10 }],
    });
    // Im Testkonto fehlt die Firmenanschrift, deshalb hält er beim ersten Mal an.
    const { lacks } = await finishDraft(page, api, logbook, await viewDraft(api, { id, kind }), [], user);
    assert.ok(lacks?.includes('details'));
    const shown = await viewDraft(api, { id, kind }), done = await finishDraft(page, api, logbook, shown, ['details', 'eInvoice'], user);
    assert.deepEqual([done.outcome, done.detail], ['done', '']);
    assert.match(done.number ?? '', /\d/);
    await assert.rejects(viewDraft(api, { id, kind }), /schon fertig/);
  });
}
