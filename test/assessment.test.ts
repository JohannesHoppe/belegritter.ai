import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readAssessment } from '../src/core/assessment.ts';

// Alle Bescheide sind erfunden. Sie ahmen verschiedene Aufmachungen nach, keinen echten Bescheid.
const read = (...lines: string[]) => {
  const { rates, unsure } = readAssessment(lines.join('\n'));
  return { rates: rates.map((r) => `${r.tax} ${r.day} ${r.cents}`), unsure: unsure.map((u) => u.day) };
};
const income = (cents: number, year = '2027') => ['03-10', '06-10', '09-10', '12-10'].map((d) => `income ${year}-${d} ${cents}`);
const trade = (cents: number) => ['02-15', '05-18', '08-16', '11-15'].map((d) => `trade 2027-${d} ${cents}`);

test('Finanzamt: je Termin eine Zeile mit Einkommensteuer, Soli, Kirchensteuer und Summe', () => {
  assert.deepEqual(read('Finanzamt Musterstadt', 'Bescheid für 2026 über Einkommensteuer, Solidaritätszuschlag und Kirchensteuer', 'Nachzahlung 2.400,00 € bis spätestens 14.01.2027',
    'Festsetzung der Vorauszahlungen für 2027', 'Fällig  Einkommensteuer  Solidaritätszuschlag  Kirchensteuer  Summe', '10.03.2027  1.500,00  82,50  135,00  1.717,50', '10.06.2027  1.500,00  82,50  135,00  1.717,50', '10.09.2027  1.500,00  82,50  135,00  1.717,50', '10.12.2027  1.500,00  82,50  135,00  1.717,50'), { rates: income(171_750), unsure: [] });
});

test('was vor dem Abschnitt über Vorauszahlungen steht, stört nicht', () => {
  assert.deepEqual(read('Bescheid für 2026 über Einkommensteuer', 'Beiträge zur Krankenversicherung  4.800,00', 'Vorauszahlungen 2027', '10.03.2027  500,00 €'), { rates: ['income 2027-03-10 50000'], unsure: [] });
});

test('ohne Summe zählt er die Steuern zusammen, auch bei vollen Euro ohne Zeichen', () => {
  assert.deepEqual(read('Vorauszahlungsbescheid', 'Vorauszahlungen 2027 in EUR', 'Einkommensteuer  Solidaritätszuschlag  Kirchensteuer', ...['10.03.', '10.06.', '10.09.', '10.12.'].map((d) => `${d}2027  1.500  82  135`)), { rates: income(171_700), unsure: [] });
});

test('die Termine stehen im Kopf der Tabelle', () => {
  const head = ['Vorauszahlungen zur Einkommensteuer 2027', '10.03.2027  10.06.2027  10.09.2027  10.12.2027'];
  assert.deepEqual(read(...head, 'Einkommensteuer  500,00  500,00  500,00  500,00', 'Kirchensteuer  45,00  45,00  45,00  45,00', 'insgesamt  545,00  545,00  545,00  545,00'), { rates: income(54_500), unsure: [] });
  assert.deepEqual(read(...head, 'Einkommensteuer  500,00  500,00  500,00  500,00', 'Kirchensteuer  45,00  45,00  45,00  45,00'), { rates: income(54_500), unsure: [] });
});

test('Gemeinde: Zeilen, ein Satz und Termine ohne Jahr', () => {
  const days = ['15.02.', '15.05.', '15.08.', '15.11.'];
  assert.deepEqual(read('Stadt Musterstadt', 'Gewerbesteuerbescheid', 'Vorauszahlungen für das Jahr 2027', ...days.map((d) => `fällig am ${d}2027: 1.300,00 EUR`)), { rates: trade(130_000), unsure: [] });
  assert.deepEqual(read('Gewerbesteuer', 'Bescheid vom 12.11.2026 über Vorauszahlungen 2027', ...days.map((d) => `${d}  1.300,00 €`)), { rates: trade(130_000), unsure: [] });
  assert.deepEqual(read('Gewerbesteuerbescheid', 'Die Vorauszahlungen 2027 betragen 5.200,00 €.', 'Bitte zahlen Sie je 1.300,00 € zum 15. Februar, 15. Mai,', '15. August und 15. November 2027.'), { rates: trade(130_000), unsure: [] });
  assert.deepEqual(read('Gewerbesteuer', 'Die Vorauszahlungen ab dem Jahr 2027', 'betragen 5.200,00 €, in vierteljährlichen Raten von je 1.300,00 € am 15. Februar, 15.', 'Mai, 15. August und 15. November 2027.'), { rates: trade(130_000), unsure: [] });
  assert.deepEqual(read('Gewerbesteuer Vorauszahlungen 2027', '15.02.2027 1.300,00 € 15.05.2027 1.300,00 € 15.08.2027 1.300,00 € 15.11.2027 1.300,00 €'), { rates: trade(130_000), unsure: [] });
});

test('fremde Abgaben mit denselben Terminen zählen nicht', () => {
  assert.deepEqual(read('Bescheid über Gemeindeabgaben, Vorauszahlungen 2027', 'Grundsteuer B', '15.02.2027  80,00 €', '15.05.2027  80,00 €', 'Gewerbesteuer', '15.02.2027  400,00 €', 'Abfallgebühren', '15.02.2027  60,00 €'), { rates: ['trade 2027-02-15 40000'], unsure: [] });
  assert.deepEqual(read('Abgabenbescheid 2027', 'Abgabeart  15.02.  15.05.  15.08.  15.11.', 'Grundsteuer B  80,00  80,00  80,00  80,00', 'Gewerbesteuer-Vorauszahlung  400,00  400,00  400,00  400,00', 'Summe  480,00  480,00  480,00  480,00'), { rates: trade(40_000), unsure: [] });
  assert.deepEqual(read('Umsatzsteuer-Vorauszahlung', '10.03.2027  612,30 €', 'Einkommensteuer siehe gesonderter Bescheid'), { rates: [], unsure: [] });
  assert.deepEqual(read('Rechnung', 'Einkommensteuer-Beratung', '10.03.2027  100,00 €'), { rates: [], unsure: [] });
});

test('was sich widerspricht, bleibt offen', () => {
  const head = ['Gewerbesteuer', 'Vorauszahlungen 2027'];
  assert.deepEqual(read(...head, '15.02.2027  500,00  800,00'), { rates: [], unsure: ['2027-02-15'] });
  assert.deepEqual(read(...head, '15.02.2027  500,00 €', '15.02.2027  800,00 €', '15.05.2027  800,00 €'), { rates: ['trade 2027-05-18 80000'], unsure: ['2027-02-15'] });
  assert.deepEqual(read(...head, 'Nachzahlung für 2025, fällig 15.02.2027  900,00 €', '15.02.2027  500,00 €'), { rates: ['trade 2027-02-15 50000'], unsure: [] });
});
