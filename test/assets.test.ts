import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAsset, needsAsset, tooSmallForAsset } from '../src/core/assets.ts';

test('Anlagevermögen: genau die Kategorien aus Lexware, nicht die ähnlich klingenden', () => {
  for (const name of ['Betriebs-und Geschäftsausstattung', 'Betriebs- und Geschäftsausstattung', 'Geringwertige Wirtschaftsgüter', 'KFZ', 'Werkzeuge']) assert.ok(isAsset(name), name);
  for (const name of ['Werkzeuge und Kleingeräte', 'Anschaffungen', 'Anlagen und Maschinen', 'Wartungskosten für Hard- und Software', 'Fahrzeugkosten']) assert.ok(!isAsset(name), name);
});

test('zu klein für eine Anlage: Es zählt der Nettopreis bis 250 €', () => {
  const small = (category: string, grossCents: number, taxPercent = 19) => tooSmallForAsset({ category, grossCents, taxPercent });
  assert.deepEqual([small('Werkzeuge', 29_750), small('Werkzeuge', 29_752), small('Werkzeuge', 25_000, 0), small('Bürobedarf', 1000)], [true, false, true, false]);
});

test('bis 250 € netto ist es eine Ausgabe, darüber fehlt noch die Anlage, nie beides', () => {
  const both = (category: string, grossCents: number, taxPercent: number) => { const share = { category, grossCents, taxPercent }; return [tooSmallForAsset(share), needsAsset(share)]; };
  assert.deepEqual(both('Software', 1143, 0), [true, false]);
  assert.deepEqual(both('Werkzeuge', 29750, 19), [true, false]);
  assert.deepEqual(both('Werkzeuge', 29800, 19), [false, true]);
  assert.deepEqual(both('Telekommunikation', 99900, 19), [false, false]);
});
