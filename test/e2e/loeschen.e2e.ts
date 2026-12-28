/** Im Testkonto: Entwürfe jeder Art und einen doppelten Eingangsbeleg anlegen und wieder löschen. Der andere bleibt liegen. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import { isGone } from '../../src/lexware/bin.ts';
import { deleteDraft } from '../../src/lexware/deleteDraft.ts';
import { deleteReceipt, viewDoubled } from '../../src/lexware/deleteReceipt.ts';
import { viewDraft } from '../../src/lexware/finishDraft.ts';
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
  test(`${kind}: Lexware kennt den Entwurf danach nicht mehr`, async () => {
    const { id } = await api.post<{ id: string }>(`/${salesPaths[kind]}`, {
      voucherDate: at, address: { contactId }, taxConditions: { taxType: 'net' }, ...(kind === 'deliveryNote' ? {} : { totalPrice: { currency: 'EUR' } }), ...(kind === 'quotation' ? { expirationDate: at } : { shippingConditions: { shippingType: 'service', shippingDate: at } }),
      lineItems: [{ type: 'custom', name: 'Leitung prüfen', quantity: 1.5, unitName: 'Stunde', unitPrice: { currency: 'EUR', netAmount: 33.33, taxRatePercentage: 19 }, discountPercentage: 10 }],
    });
    const shown = await viewDraft(api, { id, kind }), { outcome, detail } = await deleteDraft(page, api, logbook, shown, user);
    assert.deepEqual([outcome, detail, await isGone(api, { id, kind })], ['done', '', true]);
  });
}

test('ein doppelter Eingangsbeleg geht, der andere bleibt', async () => {
  const number = `DO-${Date.now()}`, category = (await api.get<{ id: string; name: string }[]>('/posting-categories')).find((c) => c.name === 'Porto')!.id;
  const make = async (status: string) => ({ id: (await api.post<{ id: string }>('/vouchers', {
    type: 'purchaseinvoice', voucherStatus: status, voucherNumber: number, voucherDate: at, dueDate: at, totalGrossAmount: 3, totalTaxAmount: 0, taxType: 'gross', useCollectiveContact: true,
    voucherItems: [{ amount: 3, taxAmount: 0, taxRatePercent: 0, categoryId: category }],
  })).id, type: 'purchaseinvoice', status, names: ['Rabenpost'], number, created: at, grossCents: 300 });
  const keep = await make('open'), drop = await make('unchecked');
  const { outcome, detail } = await deleteReceipt(page, api, logbook, await viewDoubled(api, { drop, keep }), user);
  assert.deepEqual([outcome, detail, await isGone(api, { id: drop.id, kind: 'receipt' }), await isGone(api, { id: keep.id, kind: 'receipt' })], ['done', '', true, false]);
});
