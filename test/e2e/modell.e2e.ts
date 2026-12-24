/** Versteht ein echtes lokales Modell die Sätze? Braucht Ollama und das Modell aus BELEGRITTER_MODELL. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { localModel } from '../../src/agent/localModel.ts';
import { translateRule } from '../../src/agent/translateRule.ts';
import type { Rule } from '../../src/core/rules.ts';

const model = localModel(process.env.BELEGRITTER_MODELL_URL ?? 'http://127.0.0.1:11434/v1', process.env.BELEGRITTER_MODELL ?? 'gemma3');
/** Alle Kategorien für Ausgaben, wie Lexware Office sie im Testkonto führt. */
const categories = JSON.parse(await readFile(new URL('../fixtures/kategorien.json', import.meta.url), 'utf8')) as string[];

const has = (rule: Rule, type: Rule['type'], supplier: string, category?: string) =>
  rule.type === type && (rule.type === 'expect' ? rule.payees : rule.when.suppliers)?.includes(supplier) && (category === undefined || (rule.type === 'book' && rule.category === category && rule.when.words === undefined));
const cases: [string, (rule: Rule) => unknown][] = [
  ['Neue Regel: Wenn du eine Tankquittung unter 10 € hast, buche es immer als privat.', (r) => has(r, 'book', 'Aral', 'Privatentnahmen') && r.type === 'book' && r.when.toCents === 999],
  ['Neue Regel: Wenn du etwas bei Amazon hast über 100 €, dann nicht automatisch buchen, sondern mir vorlegen.', (r) => has(r, 'ask', 'Amazon') && r.type === 'ask' && r.when.fromCents === 10001],
  ['Neue Regel: Rechnungen von der Telekom sind immer Telekommunikation.', (r) => has(r, 'book', 'Telekom', 'Telekommunikation') && r.type === 'book' && r.when.toCents === undefined],
  ['Neue Regel: Das Finanzamt muss spätestens am 10. des Monats überwiesen sein. Wenn du so etwas nicht findest, dann weise mich darauf hin.', (r) => has(r, 'expect', 'Finanzamt') && r.type === 'expect' && r.dueDay === 10],
  ['Turmhost ist immer Internet', (r) => has(r, 'book', 'Turmhost', 'Internet')],
  ['Rechnungen vom Steuerbüro Federkiel ab 1.000 € sind der Jahresabschluss', (r) => has(r, 'book', 'Steuerbüro Federkiel', 'Abschluss- und Prüfungskosten') && r.type === 'book' && r.when.fromCents === 100000],
  ['Belege von der Deutschen Post gehören zum Porto', (r) => has(r, 'book', 'Deutsche Post', 'Porto')],
  ['Alles von Raubritter Werbeartikel will ich selbst sehen', (r) => has(r, 'ask', 'Raubritter Werbeartikel')],
  ['Turmfunk ist mein Handyvertrag', (r) => has(r, 'book', 'Turmfunk') && r.type === 'book' && ['Mobil', 'Telekommunikation'].includes(r.category)],
  ['Rechnungen von Burgdruck sind Visitenkarten', (r) => has(r, 'book', 'Burgdruck', 'Geschäftspapier/Visitenkarten')],
  ['Was von Stadtwerke Zinnenberg kommt, ist Strom', (r) => has(r, 'book', 'Stadtwerke Zinnenberg', 'Strom, Wasser, Gas')],
  ['Der Waschpark Zugbrücke ist Autowäsche', (r) => has(r, 'book', 'Waschpark Zugbrücke') && r.type === 'book' && ['Fahrzeugpflege', 'Fahrzeugkosten'].includes(r.category)],
];

for (const [sentence, correct] of cases) {
  test(sentence, async (t) => {
    const rule = await translateRule(sentence, categories, model);
    t.diagnostic(JSON.stringify(rule));
    assert.ok(correct(rule));
  });
}
