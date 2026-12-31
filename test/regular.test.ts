import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findRegular, monthly } from '../src/core/regular.ts';
import { monthsLater } from '../src/core/taxNotices.ts';

let id = 0;
const line = (name: string, date: string, cents: number, purpose = '') => ({ id: String(id++), name, date, cents: -cents, purpose });
const monthsOf = (name: string, day: string, amounts: number[], every = 1) => amounts.map((cents, i) => line(name, monthsLater(day, i * every), cents));
const short = (lines: ReturnType<typeof line>[], until: string) => findRegular(lines, until).map(({ name, cents, every, next, varies }) => [name, cents, every, next, ...(varies ? ['schwankt'] : [])]);

test('Miete, Versicherung und Domain: monatlich, im Quartal, einmal im Jahr', () => {
  const lines = [...monthsOf('Immobilien Muster GmbH', '2026-08-03', [80_000, 80_000, 80_000, 80_000]), ...monthsOf('Musterversicherung AG', '2026-04-01', [15_000, 15_000, 15_000], 3), ...monthsOf('Musterhost', '2025-03-10', [1200, 1200], 12)];
  assert.deepEqual(short(lines, '2026-11-20'), [['Immobilien Muster GmbH', 80_000, 1, '2026-12-03'], ['Musterversicherung AG', 15_000, 3, '2027-01-01'], ['Musterhost', 1200, 12, '2027-03-10']]);
  assert.equal(monthly({ cents: 15_000, every: 3 }), 5000);
});

test('ein Wochenende verschiebt den Tag, und nach einer Preiserhöhung zählt der höhere Betrag', () => {
  const lines = [line('Mustertel GmbH', '2026-08-28', 4000), line('Mustertel', '2026-09-30', 4000), line('Mustertel GmbH', '2026-10-28', 4300)];
  assert.deepEqual(short(lines, '2026-11-02'), [['Mustertel GmbH', 4300, 1, '2026-11-28', 'schwankt']]);
});

test('zwei Verträge beim selben Anbieter sind zwei feste Kosten, ein Kauf dazwischen gehört nicht dazu', () => {
  const lines = [...monthsOf('Mustertel', '2026-08-05', [2000, 2000, 2000]), ...monthsOf('Mustertel', '2026-08-12', [5000, 5000, 5000]), line('Mustertel', '2026-09-20', 60_000)];
  assert.deepEqual(short(lines, '2026-10-20'), [['Mustertel', 5000, 1, '2026-11-12'], ['Mustertel', 2000, 1, '2026-11-05']]);
});

test('schwankende Abschläge zählen mit, wechselnde Einkäufe und Tanken nicht', () => {
  assert.deepEqual(short(monthsOf('Stadtwerke Muster', '2026-07-15', [9000, 14_000, 11_000, 8000]), '2026-10-20'), [['Stadtwerke Muster', 14_000, 1, '2026-11-15', 'schwankt']]);
  assert.deepEqual(short(monthsOf('Baumarkt', '2026-07-15', [900, 14_000, 60_000, 8000]), '2026-10-20'), []);
  assert.deepEqual(short(['2026-08-01', '2026-08-09', '2026-08-30', '2026-09-04', '2026-10-11'].map((d) => line('Tankstelle', d, 7000)), '2026-10-20'), []);
});

test('was gekündigt ist, zählt nicht mehr, und zweimal ist noch keine Regel', () => {
  const gym = monthsOf('Fitness Muster', '2026-03-01', [3000, 3000, 3000, 3000]);
  assert.deepEqual(short(gym, '2026-07-12').length, 1, 'ein paar Tage Verspätung');
  assert.deepEqual(short(gym, '2026-08-01'), []);
  assert.deepEqual(short(monthsOf('Neu', '2026-09-01', [3000, 3000]), '2026-10-05'), []);
});

test('Einnahmen und Ausgenommenes bleiben draußen', () => {
  const lines = monthsOf('Finanzamt', '2026-08-10', [5000, 5000, 5000]);
  assert.deepEqual(findRegular(lines, '2026-10-20', (l) => l.name === 'Finanzamt'), []);
  assert.deepEqual(findRegular(lines.map((l) => ({ ...l, cents: -l.cents })), '2026-10-20'), []);
});

test('der Monatsletzte bleibt am Monatsende', () => {
  assert.equal(monthsLater('2026-01-31', 1), '2026-02-28');
  assert.equal(monthsLater('2026-11-30', 3), '2027-02-28');
  assert.equal(monthsLater('2026-12-15', 1), '2027-01-15');
});
