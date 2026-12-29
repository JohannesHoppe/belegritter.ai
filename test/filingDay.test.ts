import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filingDay, filingDays } from '../src/core/filingDay.ts';

test('die Voranmeldung ist am Zehnten fällig, am Wochenende und an Feiertagen am nächsten Werktag', () => {
  assert.equal(filingDay('2026-11'), '2026-12-10');
  assert.equal(filingDay('2026-12'), '2027-01-11', 'der Zehnte ist ein Sonntag');
  assert.equal(filingDay('2022-03'), '2022-04-11', 'Sonntag');
  assert.equal(filingDay('2023-03'), '2023-04-11', 'Ostermontag');
  assert.equal(filingDay('2018-04'), '2018-05-11', 'Himmelfahrt');
  assert.equal(filingDay('2019-05'), '2019-06-11', 'Pfingstmontag');
  assert.equal(filingDay('2026-11', true), '2027-01-11', 'mit Dauerfristverlängerung einen Monat später');
  assert.deepEqual(filingDays('2026-12-29').slice(1), ['November 2026: 10.12.2026, mit Dauerfristverlängerung 11.01.2027', 'Dezember 2026: 11.01.2027, mit Dauerfristverlängerung 10.02.2027']);
});
