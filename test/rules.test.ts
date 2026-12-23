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
  const missing = (today: string, payments: Payment[], readUntil = today) => findMissing([rule, ...rules], payments, today, readUntil).map((m) => m.message);
  assert.deepEqual(missing('2026-12-06', []), []);
  assert.deepEqual(missing('2026-12-07', []), ['Keine Zahlung an Finanzamt gefunden, fällig ist sie am 2026-12-10.']);
  assert.deepEqual(missing('2026-12-11', []), ['Keine Zahlung an Finanzamt gefunden, fällig war sie am 2026-12-10.']);
  assert.deepEqual(missing('2026-12-11', [pay('2026-12-09')]), []);
  assert.equal(missing('2026-12-11', [pay('2026-11-09')]).length, 1, 'die Zahlung vom Vormonat zählt nicht');
  assert.equal(missing('2026-12-11', [pay('2026-12-09', 50000)]).length, 1, 'eine Erstattung ist keine Zahlung');
  assert.match(missing('2026-12-11', [], '2026-12-01')[0]!, /nur bis 2026-12-01 bekannt/);
  const last = checkRule({ ...rule, dueDay: 31 });
  assert.equal(findMissing([last], [], '2027-02-26', '2027-02-26')[0]!.dueDate, '2027-02-28');
});
