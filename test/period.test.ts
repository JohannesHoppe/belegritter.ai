import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daysIn, monthLabel, periodIn } from '../src/core/period.ts';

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
  ['BWA vom November letzten Jahres', '2025-11'],
  ['Export für das erste Halbjahr 2026', '2026-01', '2026-06'],
  ['das zweite Halbjahr', '2026-07', '2026-12'],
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

const days: [string, string | undefined, string?][] = [
  ['Was hast du letzte Woche allein gebucht?', '2026-12-14', '2026-12-20'],
  ['Und diese Woche?', '2026-12-21', '2026-12-24'],
  ['Zeig mir gestern', '2026-12-23'],
  ['vorgestern', '2026-12-22'],
  ['Was hast du heute gemacht?', '2026-12-24'],
  ['am 14.12.', '2026-12-14'],
  ['am 31.12.', '2025-12-31'],
  ['am 14.12.2025', '2025-12-14'],
  ['in den letzten 3 Tagen', '2026-12-22', '2026-12-24'],
  ['vom 1.12. bis 5.12.', '2026-12-01', '2026-12-05'],
  ['vom 1.12. bis 5.12.2025', '2025-12-01', '2025-12-05'],
  ['die letzten drei Tage', '2026-12-22', '2026-12-24'],
  ['die letzten zwei Wochen', '2026-12-11', '2026-12-24'],
  ['im November', '2026-11-01', '2026-11-30'],
  ['Was hast du gebucht?', undefined],
];
for (const [text, from, to = from] of days) test(`Tage: ${text}`, () => { assert.deepEqual(daysIn(text, today), from === undefined ? undefined : { from, to }); });

test('die Woche beginnt am Montag, auch vom Sonntag aus gesehen', () => {
  assert.deepEqual(daysIn('diese Woche', '2026-12-27'), { from: '2026-12-21', to: '2026-12-27' });
  assert.deepEqual(daysIn('letzte Woche', '2026-12-28'), { from: '2026-12-21', to: '2026-12-27' });
});

test('ab, seit und über den Jahreswechsel', () => {
  const today = '2026-12-25';
  assert.deepEqual(periodIn('alles ab März 2026', today), { from: '2026-03', to: '2026-12' });
  assert.deepEqual(periodIn('seit 2025', today), { from: '2025-01', to: '2026-12' });
  assert.deepEqual(periodIn('im März 2026', today), { from: '2026-03', to: '2026-03' });
  assert.deepEqual(daysIn('vom 1. bis 5.12.', today), { from: '2026-12-01', to: '2026-12-05' });
  assert.deepEqual(daysIn('30.12. bis 2.1.2027', '2027-01-10'), { from: '2026-12-30', to: '2027-01-02' });
  assert.deepEqual(daysIn('seit dem 14.12.', today), { from: '2026-12-14', to: today });
  assert.deepEqual(daysIn('am 14.12.', today), { from: '2026-12-14', to: '2026-12-14' });
});
