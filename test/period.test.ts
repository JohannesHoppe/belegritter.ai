import assert from 'node:assert/strict';
import { test } from 'node:test';
import { monthLabel, periodIn } from '../src/core/period.ts';

const today = '2026-12-24';
const cases: [string, string | undefined, string?][] = [
  ['Wie lief der November?', '2026-11'],
  ['Wie lief der letzte Monat?', '2026-11'],
  ['Zähl den laufenden Monat zusammen', '2026-12'],
  ['Ergebnis Februar 2025', '2025-02'],
  ['Was kam 2026-03 rein?', '2026-03'],
  ['Was kam 03/2026 rein?', '2026-03'],
  ['Belege von Oktober und November 2025', '2025-10', '2025-11'],
  ['Belege März bis Mai', '2026-03', '2026-05'],
  ['Belege Oktober 2025 bis Februar 2026', '2025-10', '2026-02'],
  ['alles aus den letzten drei Monaten', '2026-09', '2026-11'],
  ['die letzten 3 Monate', '2026-09', '2026-11'],
  ['Bewirtung im dritten Quartal', '2026-07', '2026-09'],
  ['Bewirtung Q1 2025', '2025-01', '2025-03'],
  ['alles vom letzten Jahr', '2025-01', '2025-12'],
  ['alles aus 2024', '2024-01', '2024-12'],
  ['dieses Jahr', '2026-01', '2026-12'],
  ['Rechnung über 2026 €', undefined],
  ['Maiers Rechnungen', undefined],
  ['Stell alles zusammen', undefined],
];
for (const [text, from, to = from] of cases) test(`Zeitraum: ${text}`, () => { assert.deepEqual(periodIn(text, today), from === undefined ? undefined : { from, to }); });

test('Zeiträume am Jahresanfang', () => {
  assert.deepEqual(periodIn('letzter Monat', '2027-01-05'), { from: '2026-12', to: '2026-12' });
  assert.deepEqual(periodIn('November', '2027-01-05'), { from: '2026-11', to: '2026-11' });
  assert.deepEqual(periodIn('letztes Quartal', '2027-01-05'), { from: '2026-10', to: '2026-12' });
  assert.deepEqual(periodIn('November bis Januar', '2027-02-05'), { from: '2026-11', to: '2027-01' });
  assert.equal(monthLabel('2026-03'), 'März 2026');
});
