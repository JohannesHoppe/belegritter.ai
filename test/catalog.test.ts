import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog } from '../src/core/catalog.ts';
import { decide, type Receipt } from '../src/core/decide.ts';
import { checkRule, type Rule } from '../src/core/rules.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';

const pick = (...names: string[]): Rule[] => names.map((n) => catalog.find((e) => e.rule.name === n)!.rule);
const receipt = (supplier: string, text: string, euros: number): Receipt => ({
  id: 'x', kind: 'invoice', supplier, number: '1', date: '2026-12-01', grossCents: Math.round(euros * 119), ibans: [], positions: [{ text, netCents: euros * 100, taxPercent: 19 }],
});
const result = (r: Receipt, rules: Rule[]) => {
  const { action, shares, contact, questions } = decide(r, { rules, booked: [], today: '2026-12-23' });
  return [action, shares[0]?.category, contact, ...questions.map((q) => q.reason)];
};

test('jede mitgelieferte Regel ist gültig und hat einen eigenen Namen', () => {
  for (const { rule } of catalog) assert.deepEqual(checkRule(JSON.parse(JSON.stringify(rule))), rule);
  assert.equal(new Set(catalog.map((e) => e.rule.name)).size, catalog.length);
});

test('eingeschaltet ist nur, was eine Kategorie festlegt; auch das fragt anfangs nach', () => {
  const on = catalog.filter((e) => e.state === 'on').map((e) => e.rule);
  assert.ok(on.every((r) => r.type === 'book' && r.contact === undefined));
  assert.deepEqual(result(receipt('Telekom Deutschland GmbH', 'Anschluss', 40), on), ['ask', 'Telekommunikation', undefined, 'fewComparisons']);
});

test('von Anfang an gelten nur diese vier Regeln, und keine davon bucht den ersten Beleg allein', () => {
  const on = catalog.filter((e) => e.state === 'on').map((e) => e.rule);
  assert.deepEqual(on.map((r) => r.name), ['Telefon und Internet', 'Briefporto', 'Bahnfahrkarte', 'Kraftstoff']);
  for (const rule of on) {
    assert.ok(rule.type === 'book');
    for (const supplier of rule.when.suppliers!) assert.deepEqual(result(receipt(supplier, rule.when.words?.[0] ?? 'Leistung', 5), on), ['ask', rule.category, undefined, 'fewComparisons'], supplier);
  }
});

test('was nur vorgeschlagen wird, zeigt nach dem Übernehmen jeden Treffer, bis der Nutzer es freigibt', () => {
  for (const { rule } of catalog.filter((e) => e.state === 'offered')) assert.ok(rule.type !== 'book' || !rule.autonomous, rule.name);
});

test('Tanken: unter dem Sammelkontakt bis 250 €, darüber einzeln', () => {
  const rules = pick('Kraftstoff', 'Tanken als Sammelkontakt', 'Kleinkram von der Tankstelle');
  assert.deepEqual(result(receipt('Aral Station Musterstadt', 'Diesel 50 l', 70), rules), ['ask', 'Kraftstoff/Ladestrom', 'Tanken', 'notAutonomous']);
  assert.deepEqual(result(receipt('Aral Station Musterstadt', 'Diesel 200 l', 280), rules), ['ask', 'Kraftstoff/Ladestrom', undefined, 'fewComparisons']);
  assert.deepEqual(result(receipt('Shell', '2 Kaffee', 5), rules), ['ask', 'Privatentnahmen', undefined, 'notAutonomous']);
  assert.deepEqual(result(receipt('Shell', 'Frostschutz', 30), rules), ['ask', undefined, undefined, 'noRule']);
});

test('ein Beleg mit zwei verschiedenen Kontakten wird vorgelegt', () => {
  const [collective] = pick('Tanken als Sammelkontakt');
  const wash: Rule = { type: 'book', name: 'Wäsche', text: 'Autowäsche.', when: { words: ['Wäsche'], toCents: 25000 }, category: 'Fahrzeugpflege', autonomous: true };
  const both = { ...receipt('Aral', 'Diesel', 50), grossCents: 7140, positions: [{ text: 'Diesel', netCents: 5000, taxPercent: 19 }, { text: 'Wäsche', netCents: 1000, taxPercent: 19 }] };
  assert.deepEqual(result(both, [collective!, wash]), ['ask', 'Kraftstoff/Ladestrom', undefined, 'contact', 'notAutonomous']);
});

test('die mitgelieferten Regeln kommen nur beim ersten Start', () => {
  const store = new RuleStore(':memory:');
  store.installDefaults(catalog);
  assert.equal(store.list().length, catalog.filter((e) => e.state === 'on').length);
  for (const { id, version } of store.list()) store.remove(id, version);
  store.installDefaults(catalog);
  assert.deepEqual(store.list(), []);
  store.close();
});
