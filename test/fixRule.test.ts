import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixRule } from '../src/core/fixRule.ts';
import type { BookRule } from '../src/core/rules.ts';

test('die berichtigte Regel behält ihre Bedingungen, nennt die neue Kategorie und fragt wieder vor jeder Buchung', () => {
  const rule: BookRule = { type: 'book', name: 'Turmfunk', text: 'Turmfunk ist immer telekommunikation, außer im Mai.', when: { suppliers: ['Turmfunk'], toCents: 9900 }, category: 'Telekommunikation', autonomous: true };
  assert.deepEqual(fixRule(rule, 'Internet'), { ...rule, text: 'Turmfunk ist immer Internet, außer im Mai.', category: 'Internet', autonomous: false });
  assert.equal(fixRule({ ...rule, text: 'Turmfunk ist Telefon.' }, 'Internet').text, 'Turmfunk ist Internet.');
  const taxi: BookRule = { ...rule, name: 'Taxi Rabe', text: 'Rechnungen von Taxi Rabe sind immer Taxi.', when: { suppliers: ['Taxi Rabe'] }, category: 'Taxi' };
  assert.equal(fixRule(taxi, 'Fahrtkosten').text, 'Taxi Rabe ist Fahrtkosten.', 'der Name des Lieferanten bleibt');
});
