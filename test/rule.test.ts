import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleRule } from '../src/rule.ts';
import { describeRule } from '../src/core/describeRule.ts';
import type { Rule } from '../src/core/rules.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';

const phone: Rule = { type: 'book', name: 'Telefon', text: 'Turmfunk ist immer Telekommunikation.', when: { suppliers: ['Turmfunk'] }, category: 'Telekommunikation', autonomous: false };

test('die Regel wird aus dem beschrieben, was sie tut', () => {
  assert.equal(describeRule(phone), 'Belege von „Turmfunk“ bekommen die Kategorie „Telekommunikation“. Jeden Treffer zeige ich dir vorher.');
  assert.equal(describeRule({ ...phone, when: { suppliers: ['Aral', 'Esso', 'Shell'], words: ['Diesel'], toCents: 999 }, contact: 'Tanken', autonomous: true }),
    'Belege von „Aral“, „Esso“ oder „Shell“ bis 9,99 € mit „Diesel“ in der Position bekommen die Kategorie „Telekommunikation“ und laufen unter dem Sammelkontakt „Tanken“. Das darf ich ohne Rückfrage buchen, wenn sonst nichts auffällt.');
  assert.equal(describeRule({ type: 'ask', name: 'x', text: 'x', when: { fromCents: 10001, toCents: 20000 } }), 'Belege von 100,01 € bis 200,00 € buche ich nie selbst, sondern lege sie dir vor.');
  assert.equal(describeRule({ type: 'expect', name: 'x', text: 'x', payees: ['Finanzamt'], dueDay: 10 }), 'Jeden Monat bis zum 10. muss eine Zahlung an „Finanzamt“ vom Konto gegangen sein. Fehlt sie, melde ich mich.');
});

test('neue Regel: zeigen, bestätigen, speichern; ohne Ja bleibt alles, wie es ist', async () => {
  const store = new RuleStore(':memory:');
  const shown: string[] = [];
  let yes = false;
  const run = (...args: string[]) => handleRule(args, { store, translate: async () => phone, show: (t) => shown.push(t), confirm: async () => {
    assert.match(shown.at(-1)!, /Turmfunk.*\n.*Belege von „Turmfunk“ bekommen/, 'erst zeigen, dann fragen');
    return yes;
  } });
  await run('Turmfunk ist immer Telekommunikation.');
  assert.deepEqual(store.list(), []);
  yes = true;
  await run('Turmfunk ist immer Telekommunikation.');
  assert.deepEqual(store.list().map((r) => r.rule), [phone]);
  await run('Turmfunk ist immer Telekommunikation.');
  assert.equal(store.list().length, 1, 'dieselbe Regel nicht doppelt');
  assert.match(shown.at(-1)!, /Das sagt schon Regel 1/);

  yes = false;
  await run('loeschen', '1');
  assert.equal(store.list().length, 1);
  yes = true;
  await run('loeschen', '1');
  assert.deepEqual(store.list(), []);
  await assert.rejects(run('loeschen', '1'), /gibt es nicht/);
  for (const wrong of [[], ['lsite'], ['liste', 'x']]) await assert.rejects(run(...wrong), /So geht es/);
  store.close();
});
