/** G1 im Lexware-Testkonto: Ein Geschäftsessen bekommt mit der Buchung Anlass und Teilnehmer in die Beschreibung. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeMeal, mealLimits } from '../../src/core/businessMeal.ts';
import { bookVoucher } from '../../src/lexware/bookVoucher.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

test('G1: Anlass und Teilnehmer stehen nach dem Buchen am Beleg, auch in voller Länge', async () => {
  const api = await openTestAccount(), logbook = new Logbook(':memory:'), run = Date.now();
  const names = 'Kunigunde Morgenstern, Götz Übermut, ';
  const remark = describeMeal({ occasion: 'Folgeauftrag '.repeat(9).slice(0, mealLimits.occasion - 1).padEnd(mealLimits.occasion, 'x'), guests: names.repeat(9).slice(0, mealLimits.guests - 1).padEnd(mealLimits.guests, 'x') });
  const categories = await api.get<{ id: string; name: string }[]>('/posting-categories');
  const { id } = await api.post<{ id: string }>('/vouchers', {
    type: 'purchaseinvoice', voucherStatus: 'unchecked', voucherNumber: `GE-${run}`, voucherDate: '2026-12-10T00:00:00.000+01:00', dueDate: '2026-12-10T00:00:00.000+01:00', totalGrossAmount: 119, totalTaxAmount: 19, taxType: 'gross',
    useCollectiveContact: true, contactName: 'Gasthof Fallgitter', voucherItems: [{ amount: 119, taxAmount: 19, taxRatePercent: 19, categoryId: categories.find((c) => c.name === 'Bürobedarf')!.id }],
  });
  const booking = await bookVoucher(api, logbook, {
    voucherId: id, fresh: true, supplier: 'Gasthof Fallgitter', remark, shares: [{ category: 'Bewirtungskosten (mit Geschäftspartnern)', taxPercent: 19, grossCents: 11900, rule: '' }], trigger: { kind: 'user', device: 'desktop' }, reason: 'Testlauf',
  });
  assert.deepEqual([booking.outcome, booking.detail], ['done', '']);
  assert.equal((await api.get<{ remark: string }>(`/vouchers/${id}`)).remark, remark);
  logbook.close();
});
