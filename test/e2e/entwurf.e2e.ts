/** Im Testkonto: Entwürfe von Rechnung und Angebot ändern, ohne sie abzuschließen. Legt je Lauf zwei Belege an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import type { ItemsWish } from '../../src/core/applyItems.ts';
import { changeDraft, planDraftChange } from '../../src/lexware/changeDraft.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { readCustomers } from '../../src/lexware/readBooks.ts';
import { salesPaths } from '../../src/lexware/sendSales.ts';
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

const none: ItemsWish = { change: [], remove: [], add: [] };
for (const [kind, tax, wishes] of [
  ['invoice', 'net', [{ ...none, change: [{ at: 0, quantity: 3 }], discount: { percent: 5 } }, { change: [{ at: 0, discountPercent: 10 }], remove: [1], add: [{ name: 'Einweisung', quantity: 2, unit: 'Stunde', unitCents: 8000 }, { name: 'Kurtaxe', quantity: 32, unit: 'Stück', unitCents: 200, taxPercent: 0 }] }, { ...none, discount: { cents: 0 } }]],
  ['quotation', 'gross', [{ ...none, change: [{ at: 0, unitCents: 123450 }], discount: { cents: 2000 } }, { ...none, remove: [1], add: [{ name: 'Anfahrt', quantity: 1, unit: 'pauschal', unitCents: 6000 }] }, { ...none, discount: { percent: 7.5 } }, { ...none, discount: { cents: 15000 } }]],
] as ['invoice' | 'quotation', 'net' | 'gross', ItemsWish[]][]) {
  test(`${kind}, ${tax}: jede Änderung steht danach genauso in Lexware, und es bleibt ein Entwurf`, async () => {
    const amount = tax === 'net' ? 'netAmount' : 'grossAmount', price = (value: number) => ({ currency: 'EUR', [amount]: value, taxRatePercentage: 19 });
    const { id } = await api.post<{ id: string }>(`/${salesPaths[kind]}`, {
      voucherDate: at, address: { contactId }, taxConditions: { taxType: tax }, totalPrice: { currency: 'EUR' }, introduction: 'Einleitung bleibt.', remark: 'Schluss bleibt.', ...(kind === 'quotation' ? { expirationDate: at } : { shippingConditions: { shippingType: 'service', shippingDate: at } }),
      lineItems: [{ type: 'custom', name: 'Workshop', description: 'Tag 1\nTag 2', quantity: 2, unitName: 'Tag', unitPrice: price(900) }, { type: 'text', name: 'Hinweis', description: 'Zwischentext' }, { type: 'custom', name: 'Buch', quantity: 1.5, unitName: 'Stück', unitPrice: price(33.33), discountPercentage: 10 }],
    });
    for (const fields of wishes) {
      const plan = await planDraftChange(api, { id, kind, wish: 'Ändere den Entwurf', fields });
      assert.deepEqual(await changeDraft(page, api, logbook, plan, user, { waitMs: 20_000 }), { outcome: 'done', detail: '' });
      const now = await api.get<{ voucherStatus: string; version: number; totalPrice: { totalGrossAmount: number }; introduction: string; lineItems: { type: string; description?: string }[] }>(`/${salesPaths[kind]}/${id}`);
      assert.deepEqual([now.voucherStatus, now.version > plan.version, Math.round(now.totalPrice.totalGrossAmount * 100), now.introduction, now.lineItems[0]!.description, now.lineItems.filter((i) => i.type === 'text').length], ['draft', true, plan.grossCents, 'Einleitung bleibt.', 'Tag 1\nTag 2', 1]);
    }
  });
}
