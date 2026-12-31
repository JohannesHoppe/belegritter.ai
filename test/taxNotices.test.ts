import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handoverNotice, monthsLater, surchargeCents, taxNotices, type DueTax } from '../src/core/taxNotices.ts';

const tax = (over: Partial<DueTax> = {}): DueTax => ({ id: 'e1', name: 'Einkommensteuer', day: '2026-03-10', cents: 184_049, ...over });
const keys = (due: DueTax[], today: string, free?: number) => taxNotices(due, today, free).map((n) => n.key);

test('der Säumniszuschlag: 1 % je angefangenem Monat vom abgerundeten Betrag', () => {
  assert.equal(surchargeCents(184_049, 1), 1800);
  assert.equal(surchargeCents(184_049, 3), 5400);
  assert.equal(surchargeCents(4_999, 5), 0);
  assert.equal(monthsLater('2026-01-31', 1), '2026-02-28');
  assert.equal(monthsLater('2026-12-10', 2), '2027-02-10');
});

test('einmal kurz vorher, dann Ruhe, und wieder, bevor es teurer wird', () => {
  assert.deepEqual(keys([tax()], '2026-03-01'), []);
  assert.deepEqual(keys([tax()], '2026-03-06'), ['bald:e1']);
  assert.match(taxNotices([tax()], '2026-03-10')[0]!.text, /^Einkommensteuer: 1\.840,49.€, fällig ist sie heute\./);
  assert.deepEqual(keys([tax()], '2026-03-20'), []);
  assert.deepEqual(keys([tax()], '2026-04-07'), ['monat:e1:1']);
  assert.deepEqual(keys([tax()], '2026-04-10'), ['monat:e1:1']);
  assert.deepEqual(keys([tax()], '2026-04-11'), []);
  assert.deepEqual(keys([tax()], '2026-05-08'), ['monat:e1:2']);
  assert.match(taxNotices([tax()], '2026-04-07')[0]!.text, /bis zum 10\.04\.2026, sparst du dir weitere 18,00.€ Säumniszuschlag\.$/);
});

test('ist genug Geld da, sagt er es, sonst und ohne Kontostand nicht', () => {
  assert.deepEqual(keys([tax()], '2026-03-20', 184_049), ['luft:e1']);
  assert.deepEqual(keys([tax()], '2026-03-20', 184_048), []);
  assert.deepEqual(keys([tax()], '2026-03-20'), []);
});

test('nach dem ersten Monat nennt er Auswege, bei der Umsatzsteuer das Bußgeld', () => {
  assert.match(taxNotices([tax()], '2026-05-08')[0]!.text, /senken oder stunden.*Steuerberater/);
  const vat = taxNotices([tax({ vat: true })], '2026-05-08')[0]!;
  assert.match(vat.text, /Bußgeld/);
  assert.doesNotMatch(vat.text, /stunden/);
});

test('an die Daten für die Kanzlei erinnert er kurz vorher, solange der Monat nicht exportiert ist', () => {
  const at = (today: string, done = false) => handoverNotice(5, today, () => done).map((n) => n.key);
  assert.deepEqual([at('2027-01-01'), at('2027-01-02'), at('2027-01-05'), at('2027-01-06')], [[], ['kanzlei:2026-12'], ['kanzlei:2026-12'], []]);
  assert.deepEqual(at('2027-01-03', true), []);
  assert.deepEqual(handoverNotice(undefined, '2027-01-03', () => false), []);
});

test('er macht keine Vorwürfe', () => {
  for (const today of ['2026-03-06', '2026-04-07', '2026-05-08']) for (const { text } of taxNotices([tax(), tax({ id: 'u', vat: true })], today, 9e9)) assert.doesNotMatch(text, /vergessen|versäumt|leider|mahn|!/i);
});
