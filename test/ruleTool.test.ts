import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ruleFrom, type RuleFields } from '../src/agent/ruleTool.ts';
import { fuelStations } from '../src/core/catalog.ts';

const categories = ['Bürobedarf', 'Telekommunikation', 'Privat', 'Privatentnahmen'];
const fields = (over: Partial<RuleFields>): RuleFields => ({ ersetzt: '', art: 'kategorie', satz: 'Turmfunk ist immer Telekommunikation', titel: 'Telefon', lieferanten: ['Turmfunk'], tankstellen: false, woerter: [], ohneRueckfrage: false, abEuro: null, bisEuro: null, vorTag: null, kategorie: 'telekommunikation', tagImMonat: null, verwendungszweck: '', iban: '', ...over });
const base = { name: 'Telefon', text: 'Turmfunk ist immer Telekommunikation' };

test('baut aus Feldern jede Art von Regel, und von allein bucht nur eine, der es der Nutzer erlaubt', () => {
  assert.deepEqual(ruleFrom(fields({}), categories), { type: 'book', ...base, when: { suppliers: ['Turmfunk'] }, category: 'Telekommunikation', autonomous: false });
  assert.deepEqual(ruleFrom(fields({ lieferanten: [], tankstellen: true, bisEuro: 9.99, kategorie: 'privat' }), categories), { type: 'book', ...base, when: { suppliers: fuelStations, toCents: 999 }, category: 'Privatentnahmen', autonomous: false });
  assert.equal((ruleFrom(fields({ ohneRueckfrage: true }), categories) as { autonomous: boolean }).autonomous, true, 'nur wenn der Nutzer es sagt');
  assert.deepEqual(ruleFrom(fields({ art: 'vorlegen', abEuro: 250.01 }), []), { type: 'ask', ...base, when: { suppliers: ['Turmfunk'], fromCents: 25_001 } });
  assert.deepEqual(ruleFrom(fields({ art: 'vorlegen', lieferanten: [], vorTag: '2026-07-01' }), []), { type: 'ask', ...base, when: { before: '2026-07-01' } });
  assert.throws(() => ruleFrom(fields({ vorTag: '2026-07-01' }), categories), /nur art vorlegen/);
  assert.deepEqual(ruleFrom(fields({ art: 'frist', tagImMonat: 3 }), []), { type: 'expect', ...base, payees: ['Turmfunk'], dueDay: 3 });
  assert.deepEqual(ruleFrom(fields({ art: 'ueberweisung_vorbereiten', verwendungszweck: 'Rechnung {Belegnummer}' }), []), { type: 'transfer', ...base, when: { suppliers: ['Turmfunk'] }, prepare: 'always', purpose: 'Rechnung {Belegnummer}' });
  assert.deepEqual(ruleFrom(fields({ art: 'nie_ueberweisen' }), []), { type: 'transfer', ...base, when: { suppliers: ['Turmfunk'] }, prepare: 'never' });
});

test('Unbekanntes und Unvollständiges geht mit einem Hinweis zurück', () => {
  for (const [over, why] of [[{ kategorie: 'Handy' }, /gibt es in Lexware nicht.*Bürobedarf; Telekommunikation; Privat/], [{ lieferanten: [] }, /ohne Bedingung/], [{ lieferanten: [], bisEuro: 10 }, /Lieferanten oder ein Wort/], [{ art: 'frist' }, /Stichtag/], [{ art: 'ueberweisung_vorbereiten', iban: 'DE00' }, /IBAN/], [{ art: 'ueberweisung_vorbereiten', verwendungszweck: '{Quatsch}' }, /Platzhalter/]] satisfies [Partial<RuleFields>, RegExp][]) assert.throws(() => ruleFrom(fields(over), categories), why);
});
