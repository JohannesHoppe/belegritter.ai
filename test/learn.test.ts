import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Booked } from '../src/core/decide.ts';
import { suggestRules } from '../src/core/learn.ts';
import { checkRule } from '../src/core/rules.ts';

let id = 0;
const booked = (supplier: string, category: string | string[], ...euros: number[]): Booked[] =>
  euros.map((e) => ({ id: `${supplier}-${++id}`, kind: 'invoice', supplier, grossCents: Math.round(e * 100), ibans: [], positions: [], categories: [category].flat() }));
const summary = (list: Booked[], rules = [] as Parameters<typeof suggestRules>[1]) =>
  suggestRules(list, rules).map((s) => [s.rule.text, s.evidence.length, s.deviating.length]);

test('immer gleich gebuchte Lieferanten werden zur Regel, die häufigsten zuerst', () => {
  const list = [...booked('Turmhost', 'Webhosting', 9, 9, 12), ...booked('Turmfunk', 'Telekommunikation', 40, 40, 40, 41)];
  assert.deepEqual(summary(list), [
    ['Rechnungen von Turmfunk sind immer Telekommunikation.', 4, 0], ['Rechnungen von Turmhost sind immer Webhosting.', 3, 0],
  ]);
  for (const { rule } of suggestRules(list, [])) {
    assert.equal(rule.autonomous, false);
    assert.deepEqual(checkRule(rule), rule);
  }
});

test('zu wenige oder uneinheitliche Belege ergeben keinen Vorschlag', () => {
  assert.deepEqual(summary(booked('Selten', 'Porto', 5, 5)), []);
  assert.deepEqual(summary([...booked('Kaufhaus', 'Büro', 5, 50, 20), ...booked('Kaufhaus', 'Material', 10, 30, 40)]), []);
  assert.deepEqual(summary(booked('Großhandel', ['Material', 'Fachliteratur'], 100, 200, 300)), []);
});

test('ein einzelner abweichender Beleg wird genannt: Ausnahme oder alter Fehler', () => {
  const wrong = booked('Turmhost', 'Reisekosten', 9);
  const [suggestion] = suggestRules([...booked('Turmhost', 'Webhosting', 9, 9, 9, 9), ...wrong], []);
  assert.deepEqual(suggestion!.deviating, [wrong[0]!.id]);
});

test('nach Betrag getrennte Kategorien ergeben zwei Regeln mit Lücke dazwischen', () => {
  assert.deepEqual(summary([...booked('Federkiel', 'Buchführung', 180, 180, 214), ...booked('Federkiel', 'Jahresabschluss', 2100, 2400)]), [
    ['Rechnungen von Federkiel bis 214,00 € sind immer Buchführung.', 3, 0], ['Rechnungen von Federkiel ab 2.100,00 € sind immer Jahresabschluss.', 2, 0],
  ]);
});

test('was eine Regel schon abdeckt, wird nicht noch einmal vorgeschlagen', () => {
  const list = booked('Turmhost GmbH', 'Webhosting', 9, 9, 12);
  const [suggestion] = suggestRules(list, []);
  assert.deepEqual(summary(list, [suggestion!.rule]), []);
});

test('auch was schon eine Regel hat, zählt beim Anteil mit', () => {
  const fuel = booked('Aral', 'Kraftstoff', ...Array.from({ length: 20 }, () => 80)), snacks = booked('Aral', 'Privatentnahmen', 85, 90, 95);
  const rule = checkRule({ type: 'book', name: 'Aral', text: 'Aral ist Kraftstoff', when: { suppliers: ['Aral'] }, category: 'Kraftstoff', autonomous: false }) as Parameters<typeof suggestRules>[1][number];
  assert.deepEqual(summary([...fuel, ...snacks], [rule]).filter(([text]) => String(text).includes('immer Privatentnahmen.') && !String(text).includes(' ab ')), []);
});

test('aus Zahlungen ans Finanzamt lernt er nichts, denn dort zählt die feste Kategorie jeder Steuer', () => {
  assert.deepEqual(summary([...booked('Finanzamt Musterstadt', 'Sonstige Ausgaben', 500, 500, 500), ...booked('Finanzkasse Musterstadt', 'Beratung', 90, 90, 90)]), []);
  assert.equal(summary(booked('Finanzamtliche Fachbücher', 'Fachliteratur', 20, 20, 20)).length, 1);
});
