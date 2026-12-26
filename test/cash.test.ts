import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cashIn } from '../src/core/cash.ts';

test('Bargeld: bezahlt, eingelegt oder entnommen', () => {
  for (const [text, wish] of [
    ['Den Beleg vom Baumarkt habe ich bar bezahlt', 'paid'], ['Die Mühle hat RE-1007 in bar bezahlt', 'paid'], ['Das Porto wurde aus der Kasse bezahlt', 'paid'], ['Von der Schmiede 119 € bar bekommen', 'paid'], ['Ich habe bar 20 € für die Rabenpost gezahlt', 'paid'],
    ['Ich habe 50 € privat in die Kasse gelegt', 'in'], ['Privateinlage 50 € in die Kasse', 'in'], ['50 € privat aus der Kasse genommen', 'out'], ['Privatentnahme von 30 € aus der Kasse', 'out'],
  ] as const) assert.equal(cashIn(text), wish, text);
  // Umbuchungen, privat Bezahltes, Fragen, Regeln und Aufträge für Rechnungen haben eigene Wege.
  for (const text of [
    'Ich habe 200 € abgehoben und in die Kasse gelegt', '200 € aus der Kasse zur Bank gebracht', 'Den Beleg habe ich privat bezahlt', 'Den Beleg habe ich bar aus eigener Tasche bezahlt', 'Wer hat bar bezahlt?', 'Tanken wird immer bar bezahlt',
    'Die Mühle hat nicht bar bezahlt', 'Schreib eine Rechnung an die Mühle, zahlbar in bar', 'Stimmt meine Kasse?', 'Die Rechnung vom Barbier ist bezahlt',
  ]) assert.equal(cashIn(text), undefined, text);
});
