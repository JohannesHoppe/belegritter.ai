import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { reviewTaxes } from '../src/flow/reviewTaxes.ts';

const names = ['Umsatzsteuer-Vorauszahlungen', 'Umsatzsteuer-Vorjahr', 'Einkommensteuer', 'Gewerbesteuer', 'KFZ-Steuer', 'Sonstige Ausgaben', 'Abfallbeseitigung', 'Buchführungskosten'];
const booked: [name: string, number: string, category: string, remark?: string][] = [
  ['Finanzamt Musterstadt', 'Umsatzsteuer-Voranmeldung Mai 2026', 'Umsatzsteuer-Vorauszahlungen'],
  ['Finanzamt Musterstadt', 'Umsatzsteuer 2025', 'Umsatzsteuer-Vorjahr'],
  ['Finanzamt Musterstadt', 'ESt 1', 'Sonstige Ausgaben', 'Einkommensteuer 2. Quartal'],
  ['Finanzamt Musterstadt', '4711', 'Sonstige Ausgaben'],
  ['Hauptzollamt', 'Kfz-Steuer MU-X 1', 'KFZ-Steuer'],
  ['Stadt Musterstadt', 'Gewerbesteuer 2026', 'Sonstige Ausgaben'],
  ['Stadt Musterstadt', 'Müll 2026', 'Abfallbeseitigung'],
  ['Kanzlei Muster', 'RE-1', 'Buchführungskosten'],
];
const entries = booked.map(([name, number], i): Entry => ({ id: String(i), type: 'purchaseinvoice', status: 'paid', name, number, date: '2026-05-04', created: '2026-05-04', grossCents: 10_000 }));

test('nennt nur Steuern an falscher Stelle, keine anderen Rechnungen der Stadt, und liest nur, was nach Steuer aussieht', async () => {
  const read: string[] = [];
  const api = { get: async <T>(where: string): Promise<T> => {
    if (where === '/posting-categories') return names.map((name) => ({ id: name, name })) as T;
    const id = where.slice('/vouchers/'.length), [, , categoryId, remark] = booked[Number(id)]!;
    read.push(id);
    return { voucherItems: [{ categoryId }], ...(remark ? { remark } : {}) } as T;
  } };
  const year = { from: '2026-01', to: '2026-12' }, review = async (company = false) => { const { seen, odd } = await reviewTaxes(api, entries, year, company); return [seen, odd.map((o) => [o.entry.id, o.categories.join(), o.expected])]; };
  assert.deepEqual(await review(), [6, [['2', 'Sonstige Ausgaben', 'Einkommensteuer'], ['3', 'Sonstige Ausgaben', undefined], ['5', 'Sonstige Ausgaben', 'Gewerbesteuer']]]);
  assert.equal(read.includes('7'), false, 'die Rechnung der Kanzlei geht hier niemanden etwas an');
  assert.deepEqual((await review(true))[1], [['3', 'Sonstige Ausgaben', undefined], ['5', 'Sonstige Ausgaben', 'Gewerbesteuer']]);
  assert.deepEqual(await reviewTaxes(api, entries, { from: '2025-01', to: '2025-12' }), { seen: 0, odd: [] });
});
