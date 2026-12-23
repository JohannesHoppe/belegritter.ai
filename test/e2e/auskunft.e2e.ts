/** Stimmen die Auskünfte mit dem überein, was im Lexware-Testkonto liegt? Legt je Lauf eine Einnahme an. */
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

test('Kontakte lassen sich lesen', async () => {
  assert.ok(Array.isArray(await readContacts(await openTestAccount())));
});
