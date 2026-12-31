import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { dueTaxes, lateRates, rateDays, rateStates, withoutReceipt, type Rate } from '../src/core/taxPlan.ts';

const rate = (tax: Rate['tax'], day: string, euros: number, paid = false): Rate => ({ tax, day, cents: euros * 100, ...(paid ? { paid: true as const } : {}) });
const line = (date: string, euros: number, purpose = '', name = 'Finanzamt Musterstadt') => ({ name, purpose, date, cents: -euros * 100 });
const bill = (status: string, euros: number, due: string): Entry => ({ id: `${status}-${due}`, type: 'purchaseinvoice', status, name: 'Finanzamt Musterstadt', created: due, due, grossCents: euros * 100, openCents: status === 'open' ? euros * 100 : 0 });
const states = (rates: Rate[], lines: ReturnType<typeof line>[], today: string, until?: string, entries: Entry[] = []) => rateStates({ rates }, lines, entries, today, until).map((r) => r.state);

test('die Termine stehen im Gesetz, am Wochenende gilt der nächste Werktag', () => {
  assert.deepEqual(rateDays('income', '2027'), ['2027-03-10', '2027-06-10', '2027-09-10', '2027-12-10']);
  assert.deepEqual(rateDays('trade', '2027'), ['2027-02-15', '2027-05-18', '2027-08-16', '2027-11-15']);
});

test('eine Zahlung gilt für eine Rate, die älteste zuerst', () => {
  const rates = [rate('income', '2026-06-10', 500), rate('income', '2026-03-10', 500), rate('income', '2026-09-10', 500)];
  assert.deepEqual(states(rates, [line('2026-03-24', 500), line('2026-06-09', 500)], '2026-08-01', '2026-07-31'), ['paid', 'paid', 'open']);
  assert.deepEqual(states(rates, [line('2026-03-24', 500)], '2026-08-01', '2026-07-31'), ['paid', 'late', 'open']);
});

test('überfällig ist eine Rate erst, wenn auch die Umsätze danach bekannt sind', () => {
  const rates = [rate('trade', '2026-11-16', 300)];
  assert.deepEqual(states(rates, [], '2026-11-16', '2026-11-16'), ['open']);
  assert.deepEqual(states(rates, [], '2026-11-20', '2026-11-19'), ['late']);
  assert.deepEqual(states(rates, [], '2026-11-20', '2026-11-10'), ['unknown']);
  assert.deepEqual(states(rates, [], '2026-11-20'), ['unknown']);
});

test('eine andere Steuer, ein anderer Empfänger oder Betrag zählt nicht', () => {
  const rates = [rate('income', '2026-12-10', 300)];
  for (const wrong of [line('2026-12-10', 300, 'Gewerbesteuer 4. Quartal', 'Stadt Musterstadt'), line('2026-12-10', 300, 'Rechnung 7', 'Holz GmbH'), line('2026-12-10', 299), line('2026-10-01', 300)]) assert.deepEqual(states(rates, [wrong], '2026-12-31', '2026-12-30'), ['late']);
  assert.deepEqual(states(rates, [line('2026-12-28', 300, 'EINKOMMENSTEUER IV/26', 'Landeskasse')], '2026-12-31', '2026-12-30'), ['paid']);
  assert.deepEqual(states([rate('income', '2026-12-10', 300, true)], [], '2026-12-31', '2026-12-30'), ['paid'], 'der Nutzer sagt, dass sie bezahlt ist');
  assert.deepEqual(states(rates, [], '2026-12-31', '2026-12-30', [bill('paid', 300, '2026-12-10')]), ['paid']);
});

test('ein Beleg fehlt ab zwei Wochen vor dem Termin, bis einer da ist', () => {
  const rates = [rate('income', '2026-12-10', 300), rate('trade', '2026-11-16', 200, true), rate('income', '2026-09-10', 300, true), rate('income', '2027-03-10', 300)];
  const missing = (today: string, entries: Entry[] = []) => withoutReceipt(rateStates({ rates }, [], entries, today, today), entries, today).map((r) => `${r.tax} ${r.day}`);
  assert.deepEqual(missing('2026-11-25'), ['trade 2026-11-16'], 'privat bezahlte Gewerbesteuer braucht einen Beleg, Einkommensteuer nicht');
  assert.deepEqual(missing('2026-11-26'), ['trade 2026-11-16', 'income 2026-12-10']);
  const debit = (state: string) => withoutReceipt(rateStates({ rates: [rate('income', '2026-12-10', 300)] }, [{ ...line('2026-12-10', 300, 'Steuer', 'Finanzamt Musterstadt'), state }], [], '2026-12-31', '2026-12-30'), [], '2026-12-31').length;
  assert.deepEqual([debit('open'), debit('assigned')], [1, 0], 'war die Abbuchung schneller, braucht sie ihren Beleg noch');
  assert.deepEqual(missing('2026-12-31', [bill('open', 300, '2026-12-10'), bill('paid', 200, '2026-11-16')]), []);
});

test('dieselbe Rate steht nicht zweimal als überfällig da', () => {
  const rated = rateStates({ rates: [rate('income', '2026-12-10', 300)] }, [], [], '2026-12-31', '2026-12-30');
  assert.deepEqual(lateRates(rated, []).map((r) => r.id), ['rate:income:2026-12-10']);
  assert.equal(lateRates(rated, [])[0]!.what, 'Einkommensteuer');
  assert.equal(lateRates(rated, [], true)[0]!.what, 'Körperschaftsteuer');
  assert.deepEqual(lateRates(rated, [bill('open', 300, '2026-12-10')]), []);
});

test('fällig ist jede Steuer einmal, als Beleg oder als Rate, und Unsicheres gar nicht', () => {
  const rates = [rate('income', '2026-12-10', 300), rate('trade', '2026-11-16', 200)];
  const due = (until: string, open: Entry[]) => dueTaxes(rateStates({ rates }, [], [], '2026-12-31', until), open).map((d) => [d.id, d.cents]);
  assert.deepEqual(due('2026-12-30', []), [['rate:trade:2026-11-16', 20_000], ['rate:income:2026-12-10', 30_000]]);
  assert.deepEqual(due('2026-12-30', [bill('open', 300, '2026-12-10')]), [['rate:trade:2026-11-16', 20_000], ['open-2026-12-10', 30_000]]);
  assert.deepEqual(due('2026-12-01', []), [['rate:trade:2026-11-16', 20_000]]);
});
