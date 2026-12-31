import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filingDay, filingDays, taxDays } from '../src/core/filingDay.ts';

test('die Voranmeldung ist am Zehnten fällig, am Wochenende und an Feiertagen am nächsten Werktag', () => {
  assert.equal(filingDay('2026-11'), '2026-12-10');
  assert.equal(filingDay('2026-12'), '2027-01-11', 'der Zehnte ist ein Sonntag');
  assert.equal(filingDay('2022-03'), '2022-04-11', 'Sonntag');
  assert.equal(filingDay('2023-03'), '2023-04-11', 'Ostermontag');
  assert.equal(filingDay('2018-04'), '2018-05-11', 'Himmelfahrt');
  assert.equal(filingDay('2019-05'), '2019-06-11', 'Pfingstmontag');
  assert.equal(filingDay('2026-11', true), '2027-01-11', 'mit Dauerfristverlängerung einen Monat später');
  assert.deepEqual(filingDays('2026-12-29').slice(1), ['November 2026: 10.12.2026 (schon vorbei), nur mit Dauerfristverlängerung 11.01.2027', 'Dezember 2026: 11.01.2027, nur mit Dauerfristverlängerung 10.02.2027']);
  assert.match(filingDays('2026-12-10')[1]!, /^November 2026: 10\.12\.2026, nur/, 'am letzten Tag ist sie noch nicht vorbei');
});

test('Steuertermine der nächsten zehn Wochen stehen nach Datum sortiert, jeder mit seiner Bedingung', () => {
  const days = taxDays('2026-12-29');
  assert.deepEqual(days.map((d) => d.slice(0, 40)), ['11.01.2027: Umsatzsteuer-Voranmeldung De', '10.02.2027: Umsatzsteuer-Voranmeldung Ja', '10.02.2027: Sondervorauszahlung zur Umsa', '15.02.2027: Vorauszahlung Gewerbesteuer,']);
  assert.match(days[0]!, /Dezember 2026, bei vierteljährlicher Abgabe das 4\. Quartal 2026, mit Dauerfristverlängerung erst am 10\.02\.2027$/);
  assert.ok(taxDays('2027-01-05').some((d) => d.startsWith('10.03.2027: Vorauszahlung Einkommensteuer')));
  assert.ok(taxDays('2026-08-10').some((d) => d.startsWith('17.08.2026: Vorauszahlung Gewerbesteuer')), 'der Fünfzehnte ist ein Samstag');
  assert.ok(taxDays('2027-01-11')[0]!.startsWith('11.01.2027'), 'was heute fällig ist, zählt noch');
});
