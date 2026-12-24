/** Stimmen die Auskünfte mit dem überein, was im Lexware-Testkonto liegt? Legt je Lauf eine Einnahme und einen Rechnungsentwurf an. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { countedInMonth, monthReport, openInvoices } from '../../src/core/books.ts';
import { readContacts, readEntries, readTaxCents } from '../../src/lexware/readBooks.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

const month = '2026-10';

test('eine neue überfällige Einnahme erscheint in offenen Rechnungen und Monatsüberblick', async () => {
  const api = await openTestAccount();
  const report = async () => {
    const entries = await readEntries(api);
    return { entries, month: monthReport(entries, month, await readTaxCents(api, countedInMonth(entries, month))) };
  };
  const before = await report();
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const income = categories.find((c) => c.type === 'income' && c.name === 'Einnahmen');
  assert.ok(income, categories.filter((c) => c.type === 'income').map((c) => c.name).join(', '));

  const number = `AUSKUNFT-${Date.now()}`;
  const { id } = await api.post<{ id: string }>('/vouchers', {
    type: 'salesinvoice', voucherStatus: 'open', voucherNumber: number, voucherDate: `${month}-05`, dueDate: `${month}-19`, taxType: 'gross', useCollectiveContact: true,
    totalGrossAmount: 119, totalTaxAmount: 19, voucherItems: [{ amount: 119, taxAmount: 19, taxRatePercent: 19, categoryId: income.id }],
  });

  let after = await report();
  // Die Belegliste kann der Buchung kurz nachlaufen.
  for (let i = 0; i < 5 && !after.entries.some((e) => e.id === id); i++) { await sleep(3000); after = await report(); }

  const open = openInvoices(after.entries, '2026-12-23').flatMap((d) => d.invoices).find((i) => i.entry.id === id);
  assert.deepEqual([open?.entry.number, open?.openCents, open?.daysOverdue], [number, 11900, 65]);
  assert.equal(after.month.income.grossCents - before.month.income.grossCents, 11900);
  assert.equal(after.month.income.taxCents - before.month.income.taxCents, 1900);
  assert.equal(after.month.expenses.grossCents, before.month.expenses.grossCents);
});

test('die Steuer einer in Lexware geschriebenen Rechnung lässt sich lesen', async () => {
  const api = await openTestAccount();
  const { id } = await api.post<{ id: string }>('/invoices', {
    voucherDate: `${month}-05T00:00:00.000+02:00`, address: { name: 'Burgbau Zinnen GmbH', street: 'Feldweg 2', zip: '12345', city: 'Musterstadt', countryCode: 'DE' },
    lineItems: [{ type: 'custom', name: 'Beratung', quantity: 2, unitName: 'Stunde', unitPrice: { currency: 'EUR', netAmount: 50, taxRatePercentage: 19 } }],
    totalPrice: { currency: 'EUR' }, taxConditions: { taxType: 'net' }, shippingConditions: { shippingType: 'none' },
  });
  let entry = (await readEntries(api)).find((e) => e.id === id);
  // Die Belegliste kann kurz nachlaufen.
  for (let i = 0; i < 5 && !entry; i++) { await sleep(3000); entry = (await readEntries(api)).find((e) => e.id === id); }
  assert.deepEqual([entry?.type, entry?.status, entry?.name, entry?.grossCents], ['invoice', 'draft', 'Burgbau Zinnen GmbH', 11900]);
  assert.equal((await readTaxCents(api, [entry!])).get(id), 1900);
});

test('Kontakte lassen sich lesen', async () => {
  assert.ok(Array.isArray(await readContacts(await openTestAccount())));
});
