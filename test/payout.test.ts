import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { continuesPayout, feeTaxIn, longestSentence, meansPayout, planPayout } from '../src/core/payout.ts';

const line = (id: string, cents: number, name = 'Stripe Payments Europe', state = 'open') => ({ id, account: 'Burgbank', date: '2026-12-15', cents, name, purpose: 'Payout', state });
const entry = (number: string, openCents: number, more: Partial<Entry> = {}): Entry => ({ id: number, type: 'invoice', status: 'open', name: 'Mühle Grünwald', number, created: '', grossCents: openCents, openCents, ...more });
const books = [entry('RE-1', 8000), entry('RE-2', 6000, { status: 'overdue', name: 'Schmiede Amboss' }), entry('GU-1', 2000, { type: 'creditnote' }), entry('ST-77', 500, { type: 'purchaseinvoice', name: 'Stripe' }), entry('RE-0', 999, { status: 'paid', openCents: 0 })];
type L = ReturnType<typeof line>;
const plan = (said: string | string[], all: L[], entries = books) => {
  const found = planPayout({ all, entries, said: [said].flat(), fits: () => true });
  return 'plan' in found ? [found.plan.payout.id, found.plan.entries.map((e) => e.id).join(), found.plan.feeCents] : 'no' in found ? found.no : 'choose' in found ? found.choose.map((c) => c.id) : `offen: ${found.open.map((e) => e.id).join()}`;
};

test('Rechnungen, Erstattung und Gebührenbeleg ergeben die Auszahlung, der Rest ist die Gebühr', () => {
  assert.deepEqual(plan('Auszahlung von Stripe: RE-1 und RE-2', [line('a', 13500)]), ['a', 'RE-1,RE-2', 500]);
  assert.deepEqual(plan('Auszahlung von Stripe: ST-77, GU-1, RE-1, RE-2', [line('a', 11500)]), ['a', 'RE-1,RE-2,ST-77,GU-1', 0], 'eine Rechnung steht immer vorn');
  assert.deepEqual(plan(['Auszahlung von Stripe', 'RE-1, RE-2'], [line('a', 13500)]), ['a', 'RE-1,RE-2', 500], 'die Nummern kommen erst danach');
});

test('eine eingefügte Abrechnung: Er findet die Belege an der Nummer oder an Kunde und Betrag', () => {
  const report = ['Auszahlung von Stripe', 'date;customer;description;gross;fee;net', '2026-12-10;Mühle Grünwald;Invoice RE-1;80.00;2.80;77.20', '2026-12-11;Schmiede Amboss;Order 5521;60.00;2.20;57.80', 'Total payout 135.00'].join('\n');
  assert.deepEqual(plan(report, [line('a', 13500), line('b', 9900)]), ['a', 'RE-1,RE-2', 500]);
  const twice = [...books, entry('RE-3', 6000, { name: 'Schmiede Amboss' })];
  assert.match(plan(report, [line('a', 13500)], twice) as string, /80,00.*fehlt also noch eine Rechnung/, 'zwei gleiche Rechnungen: Er rät nicht');
});

test('Nummern nur aus Ziffern sind kein Teil von Beträgen, Tagen und längeren Nummern', () => {
  const entries = [entry('100', 5000), entry('2026', 100)];
  assert.deepEqual(plan('Auszahlung von Stripe: 100', [line('a', 4900)], entries), ['a', '100', 100]);
  assert.equal(plan('Auszahlung von Stripe über 100,00 € am 14.12.2026, Beleg 1.100 und 100-7', [line('a', 4900)], entries), 'offen: 100,2026');
});

test('was nicht aufgeht, bucht er nicht', () => {
  assert.equal(plan('Welche Rechnungen stecken in der Auszahlung von Stripe?', [line('a', 13500)]), 'offen: RE-1,RE-2');
  assert.match(plan('Auszahlung von Stripe: RE-1', [line('a', 13500)]) as string, /fehlt also noch eine Rechnung/);
  assert.match(plan('Auszahlung von Stripe: RE-1, RE-2', [line('a', 9000)]) as string, /So viel behält kein Anbieter/);
  assert.match(plan('Auszahlung von Etsy: RE-1', [line('a', 13500)]) as string, /keine offene Auszahlung von Etsy/);
  assert.match(plan('Auszahlung von Stripe: RE-1', [line('a', 7800, 'Stripe', 'assigned'), line('b', -7800)]) as string, /keine offene Auszahlung/);
  assert.match(plan('Auszahlung von Stripe: RE-1', [line('a', 7800)], [entry('RE-1', 8000), entry('RE-1', 100, { id: 'x' })]) as string, /mehrfach/);
  assert.match(plan('Auszahlung von Stripe', [line('a', 7800)], []) as string, /keine Rechnung offen/);
});

test('hat der Anbieter ein eigenes Konto, ist die Auszahlung eine Umbuchung', () => {
  assert.match(plan('Auszahlung von PayPal: RE-1', [line('a', 7800, 'PayPal'), { ...line('b', 8000, 'Mühle Grünwald'), account: 'PayPal Ritterberg' }]) as string, /eine Umbuchung/);
});

test('mehrere Auszahlungen: Betrag oder Summe entscheiden, sonst fragt er', () => {
  const all = [line('a', 13500), line('b', 7700), line('c', 7700)];
  assert.deepEqual(plan('Auszahlung von Stripe: RE-1, RE-2', all), ['a', 'RE-1,RE-2', 500]);
  assert.deepEqual(plan('Auszahlung von Stripe: RE-1', all), ['a', 'b', 'c']);
  assert.deepEqual(plan('Auszahlung von Stripe über 77,00 €: RE-1', all.slice(0, 2)), ['b', 'RE-1', 300]);
});

test('was eine Auszahlung meint und was darauf antwortet', () => {
  for (const text of ['Welche Rechnungen stecken in der Auszahlung von Stripe?', 'Die eBay-Auszahlung vom 14.12.: RE-1, RE-2', 'In der Auszahlung stecken RE-1 und RE-2', 'Payout Etsy RE-1']) assert.ok(meansPayout(text), text);
  for (const text of ['Zeig mir die Auszahlung von Stripe', 'Neue Regel: Auszahlungen von Stripe sind Einnahmen', 'Die Auszahlung vom Darlehen ist da', 'Zahlung von Stripe', 'Was hat Stripe gekostet?']) assert.ok(!meansPayout(text), text);
  for (const text of ['mit Steuer', 'Ohne Umsatzsteuer.', 'ohne', 'RE-1, RE-2 und RE-3', 'Die Rechnungen RE-1 und GU-2', 'am 14.12.', '135,00 €', 'x'.repeat(longestSentence + 1)]) assert.ok(continuesPayout(text), text.slice(0, 40));
  for (const text of ['Zeig mir RE-1', 'Storniere die Rechnung RE-1', 'Danke', 'Schreib eine Rechnung über 20 €', 'ja']) assert.ok(!continuesPayout(text), text);
});

test('zur Steuer zählt nur, was der Nutzer sagt, und das Letzte gilt', () => {
  assert.equal(feeTaxIn(['Auszahlung von Stripe: RE-1']), undefined);
  assert.equal(feeTaxIn(['Auszahlung von Stripe mit Steuer: RE-1', 'ohne Steuer']), 'without');
  assert.equal(feeTaxIn(['mit deutscher Umsatzsteuer']), 'with');
  assert.equal(feeTaxIn([`Betrag ohne Steuer ${'x'.repeat(longestSentence)}`]), undefined);
});
