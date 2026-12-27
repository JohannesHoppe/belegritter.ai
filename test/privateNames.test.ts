import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Aliases } from '../src/core/aliases.ts';
import { looksLikePerson, privateNames } from '../src/core/privateNames.ts';
import { sensitiveWork, tradeNames, type About } from '../src/knowledge/trades.ts';
import { AboutStore } from '../src/server/aboutStore.ts';

test('erkennt Menschen am Namen und lässt Betriebe stehen', () => {
  for (const name of ['Konrad Federkiel', 'FEDERKIEL, KONRAD', 'Dr. Berta Sandkorn', 'Hanna von der Mühlen', 'Familie Zugbrücke', 'Jule Neuhaus']) assert.equal(looksLikePerson(name), true, name);
  for (const name of ['Stadtwerke Beispielstadt', 'Tischlerei Hobelspan', 'Turmfunk Telekom GmbH', 'Finanzamt Musterstadt', 'Praxisbedarf Rollkur', 'Amboss & Söhne', 'PayPal', 'Akademie Kreuzband']) assert.equal(looksLikePerson(name), false, name);
});

test('wer nur auf einer Rechnung oder am Konto steht, geht nicht mit Namen hinaus', () => {
  const lists = { customers: ['Konrad Federkiel', 'Federkiel', 'Krankenkasse Burgwacht'], payers: ['Emil Tannenzapfen', 'Rollkur Matten'], companies: ['Rollkur Matten'] };
  assert.deepEqual(privateNames({ ...lists, strict: false }), ['Konrad Federkiel', 'Emil Tannenzapfen']);
  assert.deepEqual(privateNames({ ...lists, strict: true }), ['Konrad Federkiel', 'Federkiel', 'Emil Tannenzapfen'], 'in einer Praxis zählt jeder Kunde, der kein Betrieb ist');
  const aliases = new Aliases();
  aliases.learn(privateNames({ ...lists, strict: true }).map((name) => ({ name })));
  assert.doesNotMatch(aliases.hide('Konrad Federkiel, RE-0085: 184,50 €; Emil Tannenzapfen, 120,00 €'), /Federkiel|Konrad|Emil|Tannenzapfen/);
});

test('weiß, bei welchen Berufen die Daten besonders heikel sind', () => {
  const by = (about: Partial<About>) => sensitiveWork({ trades: [], text: '', ...about });
  assert.deepEqual(tradeNames.filter((name) => by({ trades: [name] })), ['heilberuf', 'therapie', 'kanzlei']);
  for (const text of ['Ich bin Hebamme.', 'Wir sind ein kleiner Pflegedienst', 'Tierärztin auf dem Land', 'Ich mache Ergotherapie', 'Rechtsanwältin für Familienrecht', 'Ich bin Steuerberater']) assert.equal(by({ text }), true, text);
  for (const text of ['Ich baue Webseiten für Handwerker.', 'Ich repariere Fahrräder.', 'Meine Steuerberaterin macht den Jahresabschluss.', 'Notarztwagen lackiere ich nicht']) assert.equal(by({ text }), false, text);
  assert.equal(new AboutStore({ own: JSON.stringify({ trades: ['heilberuf'], text: '' }) }).sensitive, true);
});
