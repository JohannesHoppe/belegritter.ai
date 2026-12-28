/** Im Testkonto: ein Angebot und eine Rechnung wie beim letzten Mal, für einen neuen Kunden. Nur über die Public API. Verschickt nichts. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planNew, saveContact } from '../../src/lexware/editContact.ts';
import { copySales, viewTemplate } from '../../src/lexware/salesDraft.ts';
import { readCustomers } from '../../src/lexware/readBooks.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

test('neuer Kunde, dann Angebot und Rechnung nach Vorlage', async () => {
  const api = await openTestAccount(), logbook = new Logbook(':memory:'), user = { kind: 'user', device: 'desktop' } as const, today = new Date().toISOString().slice(0, 10), at = `${today}T12:00:00.000+01:00`;
  const contactId = (await readCustomers(api)).find((c) => c.country === 'DE')!.id;
  const plan = await planNew(api, { name: `Gasthof Fallgitter ${Date.now() % 1e7} GmbH`, role: 'customer' }, { address: { street: 'Am Wall 3', zip: '12345', city: 'Zinnstadt' } });
  assert.ok(!('exists' in plan));
  const { outcome, id } = await saveContact(api, logbook, plan, user);
  assert.deepEqual([outcome, typeof id], ['done', 'string']);
  for (const [kind, path] of [['quotation', 'quotations'], ['invoice', 'invoices']] as const) {
    const { id: template } = await api.post<{ id: string }>(`/${path}?finalize=true`, {
      voucherDate: at, address: { contactId }, introduction: 'Nur für den ersten Kunden', remark: 'Alter Schluss', taxConditions: { taxType: 'net' }, totalPrice: { currency: 'EUR', totalDiscountPercentage: 5 }, ...(kind === 'quotation' ? { expirationDate: at } : { shippingConditions: { shippingType: 'service', shippingDate: at } }),
      paymentConditions: { paymentTermLabel: 'Zahlbar in 10 Tagen', paymentTermDuration: 10 },
      lineItems: [{ type: 'custom', name: 'Leitung prüfen', description: 'Mit Protokoll', quantity: 1.5, unitName: 'Stunde', unitPrice: { currency: 'EUR', netAmount: 33.33, taxRatePercentage: 19 }, discountPercentage: 10 }, { type: 'text', name: 'Hinweis', description: 'Termin nach Absprache' }],
    });
    const shown = await viewTemplate(api, { id: template, kind }), texts = { introduction: 'Guten Tag,\nwir bieten an:', remark: 'Bis bald', items: [{ name: 'Leitung prüfen in Zinnstadt', description: 'Mit neuem Protokoll' }, { name: 'Hinweis', description: 'Termin nach Absprache' }] }, made = await copySales(api, logbook, shown, { id: id!, name: plan.name }, texts, today, user);
    assert.deepEqual([made.outcome, made.detail], ['done', '']);
    const other = await viewTemplate(api, { id: template, kind }, { change: [{ item: 'Leitung prüfen', quantity: 4, unitCents: 4150 }], remove: [], add: [{ name: 'Schulung', quantity: 2, unit: 'Tag', unitCents: 33333, taxPercent: 0 }], discount: { percent: 7.5 } }), changed = await copySales(api, logbook, other, { id: id!, name: plan.name }, {}, today, user);
    assert.deepEqual([other.changes?.said.length, changed.outcome, changed.detail], [4, 'done', ''], 'Lexware kommt auf dieselbe Summe');
    const copy = await viewTemplate(api, { id: made.id!, kind }), full = await api.get<{ introduction?: string; remark?: string; paymentConditions: { paymentTermDuration: number }; lineItems: { name: string; description?: string }[] }>(`/${path}/${made.id}`);
    assert.deepEqual([copy.customer, copy.city, copy.grossCents, copy.texts.items], [plan.name, 'Zinnstadt', shown.grossCents, texts.items]);
    assert.deepEqual([full.introduction, full.remark, full.paymentConditions.paymentTermDuration, full.lineItems.length], [texts.introduction, texts.remark, 10, 2]);
  }
});
