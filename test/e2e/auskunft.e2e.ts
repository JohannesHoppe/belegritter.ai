/** Stimmen die Auskünfte mit dem überein, was im Lexware-Testkonto liegt? Legt je Lauf eine Einnahme, eine Rechnung und eine Gutschrift an. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { countedInMonth, monthReport, openInvoices, type Entry } from '../../src/core/books.ts';
import { createReminder, planReminder } from '../../src/lexware/reminder.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { readContacts, readEntries, readTaxCents } from '../../src/lexware/readBooks.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

const month = '2026-10';

test('eine neue überfällige Einnahme erscheint in offenen Rechnungen und Monatsüberblick', async () => {
  const api = await openTestAccount();
  const report = async (entries: Entry[]) => monthReport(entries, month, await readTaxCents(api, countedInMonth(entries, month)));
  const earlier = await readEntries(api);
  const before = await report(earlier);
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const income = categories.find((c) => c.type === 'income' && c.name === 'Einnahmen');
  assert.ok(income, categories.filter((c) => c.type === 'income').map((c) => c.name).join(', '));

  const number = `AUSKUNFT-${Date.now()}`;
  const { id } = await api.post<{ id: string }>('/vouchers', {
    type: 'salesinvoice', voucherStatus: 'open', voucherNumber: number, voucherDate: `${month}-05`, dueDate: `${month}-19`, taxType: 'gross', useCollectiveContact: true,
    totalGrossAmount: 119, totalTaxAmount: 19, voucherItems: [{ amount: 119, taxAmount: 19, taxRatePercent: 19, categoryId: income.id }],
  });

  // Die Belegliste hinkt der Buchung bis zu einer Minute nach.
  let added: Entry | undefined;
  for (let i = 0; i < 30 && !added; i++) { await sleep(3000); added = (await readEntries(api)).find((e) => e.id === id); }
  assert.ok(added, 'Die Einnahme steht nach anderthalb Minuten noch nicht in der Belegliste.');
  // Nur diese Einnahme kommt dazu. Belege aus anderen Tests können in der Liste ebenso spät auftauchen.
  const entries = [...earlier, added];
  const after = await report(entries);

  const open = openInvoices(entries, '2026-12-23').flatMap((d) => d.invoices).find((i) => i.entry.id === id);
  assert.deepEqual([open?.entry.number, open?.openCents, open?.daysOverdue], [number, 11900, 65]);
  assert.equal(after.income.grossCents - before.income.grossCents, 11900);
  assert.equal(after.income.taxCents - before.income.taxCents, 1900);
  assert.equal(after.expenses.grossCents, before.expenses.grossCents);
});

test('festgeschriebene Rechnung mit Teilgutschrift: offener Rest und Monat stimmen', async () => {
  const api = await openTestAccount();
  const body = (netAmount: number) => ({
    voucherDate: `${month}-05T00:00:00.000+02:00`, address: { name: 'Burgbau Zinnen GmbH', street: 'Feldweg 2', zip: '12345', city: 'Musterstadt', countryCode: 'DE' },
    lineItems: [{ type: 'custom', name: 'Beratung', quantity: 1, unitName: 'Stunde', unitPrice: { currency: 'EUR', netAmount, taxRatePercentage: 19 } }],
    totalPrice: { currency: 'EUR' }, taxConditions: { taxType: 'net' }, shippingConditions: { shippingType: 'none' },
  });
  const invoice = await api.post<{ id: string }>('/invoices?finalize=true', body(100));
  const credit = await api.post<{ id: string }>(`/credit-notes?precedingSalesVoucherId=${invoice.id}&finalize=true`, body(40));

  const read = async () => (await readEntries(api)).filter((e) => [invoice.id, credit.id].includes(e.id));
  const settled = (list: Entry[]) => list.length === 2 && list.some((e) => e.openCents === 7140);
  let entries = await read();
  // Die Belegliste hinkt bis zu einer Minute nach.
  for (let i = 0; i < 20 && !settled(entries); i++) { await sleep(3000); entries = await read(); }
  assert.deepEqual(openInvoices(entries, '2026-12-23').map((d) => [d.name, d.openCents]), [['Burgbau Zinnen GmbH', 7140]]);
  // Mit Netto- wie mit Bruttopreisen nimmt Lexware die Erinnerung an, und eine zweite gibt es nicht.
  const gross = await api.post<{ id: string }>('/invoices?finalize=true', { ...body(0), taxConditions: { taxType: 'gross' }, lineItems: [{ type: 'custom', name: 'Beratung', quantity: 1, unitName: 'Stunde', unitPrice: { currency: 'EUR', grossAmount: 50, taxRatePercentage: 19 } }] });
  const logbook = new Logbook(':memory:');
  const today = new Date().toISOString().slice(0, 10);
  const remind = async (invoiceId: string) => createReminder(api, logbook, { plan: await planReminder(api, invoiceId, { kind: 'reminder', feeCents: 0 }, today), today, trigger: { kind: 'user', device: 'desktop' } });
  for (const id of [invoice.id, gross.id]) {
    const { outcome, detail } = await remind(id);
    assert.equal(outcome, 'done', detail);
    const { relatedVouchers } = await api.get<{ relatedVouchers: { id: string; voucherType: string }[] }>(`/invoices/${id}`);
    const { voucherStatus, totalPrice } = await api.get<{ voucherStatus: string; totalPrice: { totalGrossAmount: number; totalTaxAmount: number } }>(`/dunnings/${relatedVouchers.find((v) => v.voucherType === 'dun')!.id}`);
    assert.deepEqual([voucherStatus, totalPrice.totalGrossAmount, totalPrice.totalTaxAmount], ['draft', id === invoice.id ? 71.4 : 50, 0]);
    await assert.rejects(remind(id), /liegt in Lexware schon etwas/);
  }
  logbook.close();
  const { income } = monthReport(entries, month, await readTaxCents(api, entries));
  assert.deepEqual(income, { count: 2, grossCents: 7140, taxCents: 1140 });
});

test('Kontakte: jeder hat Kennung und Namen, auch der eine, den der Test selbst nachschlägt', async () => {
  const api = await openTestAccount(), contacts = await readContacts(api), name = 'Hausverwaltung Zinne GmbH';
  assert.deepEqual(contacts.filter((c) => !c.id || !c.name.trim()), []);
  const known = contacts.find((c) => c.name === name) ?? assert.fail(`Im Testkonto fehlt der Kontakt „${name}“.`);
  assert.equal((await api.get<{ company: { name: string } }>(`/contacts/${known.id}`)).company.name, name);
});
