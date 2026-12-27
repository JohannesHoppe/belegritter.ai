import assert from 'node:assert/strict';
import { test } from 'node:test';
import { factsText, isStale, storedFacts } from '../src/core/companyFacts.ts';
import { OwnStore } from '../src/storage/ownStore.ts';

const stored = { organizationId: 'burg', readOn: '2026-12-20', facts: { legalForm: 'Freiberufler', profit: 'cash', vatDue: 'payment', chart: 'SKR 04' } } as const;

test('gemerkte Angaben gelten einen Monat und nur für denselben Betrieb', () => {
  assert.deepEqual(['2026-12-19', '2026-12-20', '2027-01-18', '2027-01-19'].map((day) => isStale(stored, day)), [true, false, false, true]);
  assert.equal(isStale(undefined, '2026-12-20'), true);
  const store = new OwnStore(':memory:', 'company');
  assert.equal(storedFacts(store.own, 'burg'), undefined);
  store.own = JSON.stringify(stored);
  assert.deepEqual(storedFacts(store.own, 'burg'), stored);
  assert.equal(storedFacts(store.own, 'turm'), undefined);
  for (const broken of ['{', 'null', '{"organizationId":"burg"}']) assert.equal(storedFacts(broken, 'burg'), undefined, broken);
  store.close();
});

test('der Assistent erfährt Rechtsform, Gewinnermittlung und wann die Umsatzsteuer fällig wird', () => {
  assert.match(factsText(stored.facts, false), /Freiberufler.*EÜR.*Ist-Versteuerung.*SKR 04/);
  assert.doesNotMatch(factsText(stored.facts, true), /Versteuerung/, 'ohne Umsatzsteuer sagt die Angabe nichts');
  assert.match(factsText({ legalForm: 'Gesellschaft mit beschränkter Haftung (GmbH)', profit: 'balance', vatDue: 'invoice' }, false), /Bilanz.*Soll-Versteuerung/);
});
