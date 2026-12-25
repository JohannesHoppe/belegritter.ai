import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { readText } from '../src/core/readText.ts';
import { joinLines, straighten, type Recognized } from '../src/documents/lines.ts';

const foreign = (file: string) => readFile(new URL(`../testdaten/fremd/${file}`, import.meta.url), 'utf8');
const items = (text: string) => readText(text).positions.map((p) => [p.text, Math.round((p.netCents * (100 + p.taxPercent)) / 100), p.taxPercent]);

const differences = (a: string, b: string) => Math.abs(a.length - b.length) + [...a].filter((c, i) => i < b.length && c !== b[i]).length;

interface Till { id: string; truth: { merchant: string; number: string; date: string; grossCents: number; items: [string, number, number][] }; pieces: Recognized[] }

test('dreißig fotografierte Kassenbons: alles richtig oder leer, nie falsch', async () => {
  const tills = JSON.parse(await foreign('bons.json')) as Till[];
  assert.equal(tills.length, 30);
  let complete = 0;
  for (const { id, truth, pieces } of tills) {
    const text = joinLines(straighten(pieces));
    const values = readText(text);
    assert.deepEqual([values.number, values.date, values.grossCents], [truth.number, truth.date, truth.grossCents], id);
    assert.equal(values.supplier, truth.merchant, id);
    if (values.positions.length > 0) {
      const read = items(text);
      assert.deepEqual(read.map(([, ...amounts]) => amounts), truth.items.map(([, ...amounts]) => amounts), id);
      // Im Namen darf ein Buchstabe verlesen sein, etwa „Z00“ statt „ZOO“.
      read.forEach(([name], i) => assert.ok(differences(String(name), truth.items[i]![0]) <= 2, `${id}: ${name}`));
      complete++;
    }
  }
  assert.ok(complete >= 29, `Posten nur bei ${complete}`);
});

test('eine verlesene Ziffer ergibt nie einen falschen Betrag mit Posten', async () => {
  const tills = JSON.parse(await foreign('bons.json')) as Till[];
  for (const { id, truth, pieces } of tills) {
    const text = joinLines(straighten(pieces));
    for (const match of text.matchAll(/\d(?=[\d.]*,\d{2} EUR)|\d(?=\d? EUR)/g)) {
      const digit = (Number(match[0]) + 1) % 10;
      const changed = readText(text.slice(0, match.index) + digit + text.slice(match.index + 1));
      assert.ok(changed.grossCents === undefined || changed.grossCents === truth.grossCents, `${id} an Stelle ${match.index}`);
    }
  }
});

test('Bon mit Kennbuchstaben, Mengen und Steuertabelle', async () => {
  const text = await foreign('demo-bon.txt');
  assert.deepEqual(items(text), [['Druckerpapier A4 500 Blatt', 998, 19], ['Ordner breit', 747, 19], ['Kugelschreiber 10er', 595, 19], ['Fachbuch Buchführung', 2490, 7]]);
  assert.deepEqual([readText(text).number, readText(text).date, readText(text).grossCents], ['0004711', '2026-11-19', 4830]);
  assert.equal(readText(text).supplier, 'BEISPIEL BÜROBEDARF MUSTER');
});

const market = `Marktscheune Zinnenberg
UID Nr.: DE000000000
MILCH 3,5%  1,19 B
BATTERIEN AA  7,99 A
PFAND  0,25 A
RABATT  -1,00 A
--------
SUMME EUR  8,43
Geg. BAR EUR  10,00
Rückgeld BAR EUR  1,57
Steuer %  Netto  Steuer  Brutto
A= 19,0%  6,08  1,16  7,24
B= 7,0%  1,11  0,08  1,19
22.12.2026 14:31 Bon-Nr.:7788`;

test('Bon mit Pfand, Rabatt und Rückgeld', () => {
  const values = readText(market);
  assert.deepEqual([values.number, values.date, values.grossCents], ['7788', '2026-12-22', 843]);
  assert.deepEqual(items(market), [['MILCH 3,5%', 119, 7], ['BATTERIEN AA', 799, 19], ['PFAND', 25, 19], ['RABATT', -100, 19]]);
});

test('eine Frist in der Fußzeile ist nicht der Tag des Einkaufs', () => {
  const rest = 'Teeladen\nTee  2,00 EUR\nSUMME  2,00 EUR\nBAR  2,00 EUR\n';
  assert.equal(readText(`${rest}Gewinnspiel bis 31.01.2026 18:00 Uhr`).date, undefined);
  assert.equal(readText(`${rest}22.12.2025 14:31\nGewinnspiel bis zum 31.01.2026 18:00 Uhr`).date, '2025-12-22');
});

test('Tankbeleg', () => {
  const text = 'Tankstelle Zur Zugbrücke\nBeleg-Nr. 004711\n12.11.2026 07:45\nSäule 3 Diesel  82,00 EUR A\n50,31 l x 1,630 EUR/l\nTotal  82,00 EUR\nGirocard  82,00 EUR\nA 19,00% MwSt  13,09 EUR';
  assert.deepEqual([readText(text).number, readText(text).date, readText(text).grossCents], ['004711', '2026-11-12', 8200]);
  assert.deepEqual(items(text), [['Säule 3 Diesel', 8200, 19]]);
});

test('Händler: Kette und Inhaber zusammen, Begrüßung weg, sonst leer', () => {
  const rest = 'Tee  2,00 EUR\nSUMME  2,00 EUR\nBAR  2,00 EUR';
  const supplier = (head: string) => readText(`${head}\n${rest}`).supplier;
  assert.equal(supplier('Herzlich willkommen\nBURGMARKT\nZinnen oHG\nHauptstr. 5'), 'BURGMARKT Zinnen oHG');
  assert.equal(supplier('Tankstelle Zur Zugbrücke\nBeleg-Nr. 1'), 'Tankstelle Zur Zugbrücke');
  assert.equal(supplier('Hauptstr. 5\n12345 Musterstadt'), undefined, 'das Logo ist oft nur ein Bild');
  assert.equal(supplier('Heute im Angebot'), undefined, 'ohne Anschrift oder Datum darunter bleibt offen, wo der Kopf endet');
});

test('eine Netto-Summe wird nicht für den Betrag gehalten', () => {
  for (const text of [
    'Beratung  100,00 €\nSumme  100,00 €\nMwSt 19 %  19,00 €\nEndsumme  119,00 €',
    'Beratung  100,00 €\nSumme  100,00 €\nzzgl. Umsatzsteuer\nZahlbar sofort',
    'Beratung  100,00 €\nSumme  100,00 €\n19 % MwSt  100,00 €  19,00 €  119,00 €',
  ]) assert.equal(readText(text).grossCents, undefined, text);
});

test('unklare Verteilung der Steuersätze lässt die Posten leer', () => {
  const values = readText('Tee  2,00 EUR\nTasse  2,00 EUR\nSUMME  4,00 EUR\nENTH. MwSt 7%  0,13 EUR\nENTH. MwSt 19%  0,32 EUR\nBAR  4,00 EUR');
  assert.deepEqual([values.grossCents, values.positions], [400, []]);
});
