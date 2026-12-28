import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findMissing, type Payment } from '../src/core/expected.ts';
import { checkRule, containsName, type Rule } from '../src/core/rules.ts';
import { rules } from '../testdaten/regeln.ts';

test('die Regeln des Übungsbetriebs sind gültig', () => {
  for (const rule of rules) assert.deepEqual(checkRule(JSON.parse(JSON.stringify(rule))), rule);
});

test('Namen passen nur als ganze Wörter', () => {
  assert.ok(containsName('Telekom Deutschland GmbH', 'telekom'));
  assert.ok(containsName('AMAZON EU S.à r.l., Niederlassung', 'Amazon'));
  assert.ok(containsName('Steuerbüro  Federkiel'.normalize('NFD'), 'Steuerbüro Federkiel'));
  assert.ok(!containsName('Aralien Gärtnerei', 'Aral'));
  assert.ok(!containsName('Telekom', '...'));
});

test('Unklares wird abgelehnt', () => {
  const good = { type: 'book', name: 'A', text: 'A ist B.', when: { suppliers: ['A'] }, category: 'B', autonomous: false };
  assert.doesNotThrow(() => checkRule(good));
  const bad: [unknown, RegExp][] = [
    [null, /Regel fehlt/], [[], /Regel fehlt/], [{ ...good, type: 'pay' }, /unbekannte Art/], [{ ...good, name: ' ' }, /Name fehlt/], [{ ...good, text: undefined }, /Satz/],
    [{ ...good, when: {} }, /jeden Beleg/], [{ ...good, when: undefined }, /Bedingung fehlt/], [{ ...good, when: { suppliers: [] } }, /Lieferant fehlt/], [{ ...good, when: { suppliers: ['?'] } }, /Lieferant fehlt/],
    [{ ...good, when: { toCents: 1000 } }, /Betrag allein/], [{ ...good, when: { suppliers: ['A'], fromCents: 9.5 } }, /Untergrenze/], [{ ...good, when: { suppliers: ['A'], fromCents: 5, toCents: 4 } }, /über der Obergrenze/],
    [{ ...good, when: { supplier: 'A' } }, /unbekannte Angabe supplier/], [{ ...good, dueDay: 3 }, /unbekannte Angabe dueDay/], [{ ...good, category: '' }, /Kategorie fehlt/], [{ ...good, autonomous: 'ja' }, /selbstständig/],
    [{ type: 'expect', name: 'F', text: 'F.', payees: ['Finanzamt'], dueDay: 32 }, /Stichtag/],
  ];
  for (const [value, message] of bad) assert.throws(() => checkRule(value), message);
});

test('„Finanzamt spätestens am 10.“ meldet eine fehlende Zahlung rechtzeitig', () => {
  const rule: Rule = checkRule({ type: 'expect', name: 'Finanzamt', text: 'Das Finanzamt muss spätestens am 10. überwiesen sein.', payees: ['Finanzamt'], dueDay: 10 });
  const pay = (date: string, cents = -50000): Payment => ({ payee: 'FINANZAMT MUSTERSTADT', date, cents });
  const missing = (today: string, payments: Payment[], until = today, from = '2026-12-01') => findMissing([rule, ...rules], payments, today, { from, until }).map((m) => m.message);
  assert.deepEqual(missing('2026-12-06', []), []);
  assert.deepEqual(missing('2026-12-07', []), ['Keine Zahlung an Finanzamt gefunden, fällig ist sie am 10.12.2026.']);
  assert.deepEqual(missing('2026-12-11', []), ['Keine Zahlung an Finanzamt gefunden, fällig war sie am 10.12.2026.']);
  assert.deepEqual(missing('2026-12-11', [pay('2026-12-09')]), []);
  assert.equal(missing('2026-12-11', [pay('2026-11-09')]).length, 1, 'die Zahlung vom Vormonat zählt nicht');
  assert.equal(missing('2026-12-11', [pay('2026-12-09', 50000)]).length, 1, 'eine Erstattung ist keine Zahlung');
  assert.match(missing('2026-12-11', [], '2026-12-01')[0]!, /jüngste Umsatz, den ich kenne, ist vom 01\.12\.2026/);
  assert.match(findMissing([rule], [], '2026-12-08')[0]!.message, /weiß ich noch nicht, fällig ist sie am 10\.12\.2026\. Hol die Umsätze/);
  assert.deepEqual(missing('2027-01-02', [], '2027-01-02', '2026-12-01'), ['Keine Zahlung an Finanzamt gefunden, fällig war sie am 10.12.2026.'], 'bleibt über den Monatswechsel stehen');
  assert.deepEqual(missing('2027-01-02', [], '2027-01-02', '2026-12-15'), [], 'der Dezember ist nicht ganz bekannt');
  assert.deepEqual(missing('2027-01-02', [pay('2027-01-01')], '2027-01-02', '2026-12-01'), [], 'verspätet, aber bezahlt');
  const last = checkRule({ ...rule, dueDay: 31 });
  assert.equal(findMissing([last], [], '2027-02-26')[0]!.dueDate, '2027-02-28');
});

test('die Miete am Monatsersten: vorher gezahlt ist gezahlt, und eine nachgeholte deckt die alte Frist', () => {
  const rent: Rule = checkRule({ type: 'expect', name: 'Miete', text: 'Die Miete geht zum 1. raus.', payees: ['Hausverwaltung Zinne'], dueDay: 1 });
  const missing = (today: string, ...dates: string[]) => findMissing([rent], dates.map((date) => ({ payee: 'Hausverwaltung Zinne', date, cents: -85000 })), today, { from: '2026-09-01', until: today }).map((m) => m.dueDate);
  assert.deepEqual(missing('2026-12-15', '2026-10-30', '2026-11-30'), []);
  assert.deepEqual(missing('2026-11-29', '2026-10-30'), ['2026-12-01'], 'die Vorwarnung kommt auch vor dem Monatswechsel');
  assert.deepEqual(missing('2026-12-15', '2026-10-01', '2026-12-02'), ['2026-12-01'], 'das war die vom November');
  assert.deepEqual(missing('2026-12-15', '2026-12-01'), [], 'ein neuer Vertrag hat keine alte Frist');
  assert.deepEqual(missing('2027-01-15', '2026-10-01', '2026-12-01', '2027-01-01'), [], 'nach einem ausgelassenen Monat fehlt nicht für immer etwas');
});
