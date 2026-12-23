import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseEuro, parseRules } from '../src/core/rules.ts';

const minimal = '# Telefon\nImmer Telekommunikation.\n\nLieferant: Turmfunk\nKategorie: Telekommunikation\n';

test('die Regeln des Übungsbetriebs sind lesbar', () => {
  const rules = parseRules(readFileSync(new URL('../testdaten/regeln.md', import.meta.url), 'utf8'));
  assert.equal(rules.length, 7);
  assert.deepEqual(rules[2], {
    name: 'Jahresabschluss', text: 'Eine sehr große Rechnung vom Steuerbüro ist der Jahresabschluss.',
    supplier: 'Steuerbüro Federkiel', category: 'Jahresabschluss', autonomous: true, fromCents: 100000,
  });
  assert.deepEqual(rules[4]!.words, ['Kaffee', 'Brötchen']);
});

test('ohne Angabe bucht eine Regel nicht selbstständig', () => {
  assert.equal(parseRules(minimal)[0]!.autonomous, false);
});

test('Windows-Zeilenenden, BOM und zerlegte Umlaute stören nicht', () => {
  const source = '\uFEFF' + (minimal + 'Selbstständig: ja\n').normalize('NFD').replaceAll('\n', '\r\n');
  assert.equal(parseRules(source)[0]!.autonomous, true);
});

test('Beträge nur in deutscher Schreibweise', () => {
  assert.equal(parseEuro('1.000 €'), 100000);
  assert.equal(parseEuro('14,80 €'), 1480);
  assert.equal(parseEuro('1.234.567,89'), 123456789);
  for (const bad of ['1.5', '1,5', '-3', 'zehn', '']) assert.throws(() => parseEuro(bad), /nicht verstanden/);
});

test('Unklares bricht ab, mit Namen der Regel', () => {
  const cases: [string, RegExp][] = [
    ['Text ohne Überschrift', /Vor der ersten Überschrift/],
    ['# \nLieferant: X\nKategorie: Y', /Der Name fehlt/],
    ['# A\nKategorie: Y', /„A“: „Lieferant“ fehlt/],
    ['# A\nLieferant: X', /„Kategorie“ fehlt/],
    [minimal + 'Selbständig: ja', /kein bekanntes Feld/],
    [minimal + 'Selbstständig: vielleicht', /ja oder nein/],
    [minimal + 'Kategorie: Z', /zweimal/],
    [minimal + 'Ab:', /leer/],
    [minimal + 'Ab: viel', /nicht verstanden/],
    [minimal + 'Ab: 20 €\nBis: 10 €', /größer/],
    [minimal + 'Wörter: a,,b', /leeres Wort/],
    [minimal + minimal, /gibt es zweimal/],
  ];
  for (const [source, message] of cases) assert.throws(() => parseRules(source), message);
});
