/** Im Testkonto: Entwürfe von Rechnung und Angebot ändern, ohne sie abzuschließen. Legt je Lauf zwei Belege an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import { changeDraft, planDraftChange } from '../../src/lexware/changeDraft.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { readCustomers } from '../../src/lexware/readBooks.ts';
import { salesPaths } from '../../src/lexware/sendSales.ts';
import { checkAccount } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

const user = { kind: 'user', device: 'desktop' } as const, logbook = new Logbook(':memory:'), at = `${new Date().toISOString().slice(0, 10)}T12:00:00.000+01:00`;
let api: PublicApi, page: Page, close = async () => {}, contactId = '';
before(async () => {
  api = await openTestAccount();
  contactId = (await readCustomers(api)).find((c) => c.country === 'DE')!.id;
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  await checkAccount(page, 'Elektro Ritterberg');
});
after(async () => { await close(); logbook.close(); });

for (const [kind, tax, wishes] of [
  ['invoice', 'net', ['Mach aus zwei Tagen drei und gib 5 % Rabatt auf alles', 'Ohne das Buch, plus 2 Stunden Einweisung zu je 80 €, 10 % Rabatt auf den Workshop', 'Ohne Rabatt']],
  ['quotation', 'gross', ['Workshop zu je 1.234,50 € und 20 € Rabatt auf alles', 'plus Anfahrt für 60 € und ohne das Buch', 'mit 7,5 % Rabatt auf alles', '150 € Rabatt auf alles']],
] as const) {
  test(`${kind}, ${tax}: jede Änderung steht danach genauso in Lexware, und es bleibt ein Entwurf`, async () => {
    const amount = tax === 'net' ? 'netAmount' : 'grossAmount', price = (value: number) => ({ currency: 'EUR', [amount]: value, taxRatePercentage: 19 });
    const { id } = await api.post<{ id: string }>(`/${salesPaths[kind]}`, {
      voucherDate: at, address: { contactId }, taxConditions: { taxType: tax }, totalPrice: { currency: 'EUR' }, introduction: 'Einleitung bleibt.', remark: 'Schluss bleibt.', ...(kind === 'quotation' ? { expirationDate: at } : { shippingConditions: { shippingType: 'service', shippingDate: at } }),
      lineItems: [{ type: 'custom', name: 'Workshop', description: 'Tag 1\nTag 2', quantity: 2, unitName: 'Tag', unitPrice: price(900) }, { type: 'text', name: 'Hinweis', description: 'Zwischentext' }, { type: 'custom', name: 'Buch', quantity: 1.5, unitName: 'Stück', unitPrice: price(33.33), discountPercentage: 10 }],
    });
    for (const wish of wishes) {
      const plan = await planDraftChange(api, { id, kind, wish });
      assert.deepEqual(await changeDraft(page, api, logbook, plan, user, { waitMs: 20_000 }), { outcome: 'done', detail: '' }, wish);
      const now = await api.get<{ voucherStatus: string; version: number; totalPrice: { totalGrossAmount: number }; introduction: string; lineItems: { type: string; description?: string }[] }>(`/${salesPaths[kind]}/${id}`);
      assert.deepEqual([now.voucherStatus, now.version > plan.version, Math.round(now.totalPrice.totalGrossAmount * 100), now.introduction, now.lineItems[0]!.description, now.lineItems.filter((i) => i.type === 'text').length], ['draft', true, plan.grossCents, 'Einleitung bleibt.', 'Tag 1\nTag 2', 1], wish);
    }
  });
}
