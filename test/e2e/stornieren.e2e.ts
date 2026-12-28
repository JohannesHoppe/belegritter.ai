/** Im Testkonto: eigene Rechnungen stornieren und neu anlegen, ganz und zum Teil gutschreiben. An einen Kunden geht dabei nichts. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import { cancelInvoice, draftFollowUp, viewInvoice, whyNotCancel } from '../../src/lexware/correctInvoice.ts';
import { readCustomers } from '../../src/lexware/readBooks.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { previewMail } from '../../src/lexware/sendSales.ts';
import { checkAccount } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

const user = { kind: 'user', device: 'desktop' } as const, today = new Date().toISOString().slice(0, 10), logbook = new Logbook(':memory:');
let api: PublicApi, page: Page, close = async () => {}, contactId = '';
async function invoice(taxType: 'net' | 'gross', price: number): Promise<string> {
  const at = `${today}T12:00:00.000+01:00`;
  return (await api.post<{ id: string }>('/invoices?finalize=true', {
    voucherDate: at, title: 'Rechnung', address: { contactId }, totalPrice: { currency: 'EUR' }, taxConditions: { taxType }, shippingConditions: { shippingType: 'service', shippingDate: at },
    lineItems: [{ type: 'custom', name: 'Beratung', quantity: 3, unitName: 'Stunde', discountPercentage: 0, unitPrice: { currency: 'EUR', [`${taxType}Amount`]: price, taxRatePercentage: 19 } }],
  })).id;
}

before(async () => {
  api = await openTestAccount();
  // Ohne Rechnungsadresse nimmt Lexware keine Rechnung an.
  contactId = (await readCustomers(api)).find((c) => c.country === 'DE')!.id;
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  await checkAccount(page, await testAccount(api));
});
after(async () => { await close(); logbook.close(); });

test('stornieren, mit und ohne Grund, und danach neu anlegen', async () => {
  for (const reason of ['Weil die Adresse falsch ist', '']) {
    const id = await invoice('net', 33.33);
    assert.deepEqual(await cancelInvoice(page, api, logbook, await viewInvoice(api, id), reason, user), { outcome: 'done', detail: '' });
    const voided = await viewInvoice(api, id);
    assert.equal(voided.status, 'voided');
    assert.deepEqual(await draftFollowUp(api, logbook, voided, { kind: 'copy' }, today, user), { outcome: 'done', detail: '' });
  }
});

test('gutschreiben: ein Teil netto und brutto, der ganze Rest, danach geht kein Storno mehr', async () => {
  for (const type of ['net', 'gross'] as const) {
    const id = await invoice(type, 40), seen = await viewInvoice(api, id);
    for (const grossCents of [1000, 3333, 4999, seen.grossCents]) assert.deepEqual(await draftFollowUp(api, logbook, seen, { kind: 'credit', grossCents }, today, user), { outcome: 'done', detail: '' }, `${type} ${grossCents}`);
    assert.match((await whyNotCancel(api, seen))!, /schon eine Gutschrift/);
  }
});

test('eine Gutschrift zu einer bezahlten Rechnung, und ihre E-Mail lässt sich ansehen', async () => {
  const { content } = await api.get<{ content: { id: string }[] }>('/voucherlist?voucherType=invoice&voucherStatus=paid&size=1');
  const paid = await viewInvoice(api, content[0]?.id ?? assert.fail('Im Testkonto fehlt eine bezahlte Rechnung'));
  assert.deepEqual(await draftFollowUp(api, logbook, paid, { kind: 'credit', grossCents: 100 }, today, user), { outcome: 'done', detail: '' });
  const drafts = await api.get<{ content: { id: string }[] }>('/voucherlist?voucherType=creditnote&voucherStatus=draft&size=1');
  const mail = await previewMail(page, api, { id: drafts.content[0]!.id, kind: 'creditNote' });
  assert.ok(mail.draft && mail.subject && mail.attachments.length === 1);
});

test('auch Auftragsbestätigung und Lieferschein lassen sich als E-Mail ansehen', async () => {
  for (const [type, kind, attachment] of [['orderconfirmation', 'orderConfirmation', /^Auftragsbestaetigung_/], ['deliverynote', 'deliveryNote', /^Lieferschein_/]] as const) {
    const { content } = await api.get<{ content: { id: string }[] }>(`/voucherlist?voucherType=${type}&voucherStatus=open&size=1`);
    const mail = await previewMail(page, api, { id: content[0]?.id ?? assert.fail(`Im Testkonto fehlt: ${type}. Legt npm run test:rechnung an.`), kind });
    assert.match(mail.attachments[0]!, attachment);
    assert.equal(mail.grossCents > 0, type === 'orderconfirmation');
  }
});
