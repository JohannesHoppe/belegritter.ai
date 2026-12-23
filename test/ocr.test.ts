import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readText } from '../src/core/readText.ts';
import { decodeLine, readCharacters } from '../src/documents/ocr/characters.ts';
import { cut, findBoxes, smallestBox } from '../src/documents/ocr/image.ts';
import { readImage } from '../src/documents/ocr/ocr.ts';

test('Zeichenliste und Entschlüsselung einer Zeile', () => {
  const characters = readCharacters("a: 1\nPostProcess:\n  character_dict:\n  - '!'\n  - ''''\n  - ä\nEnde: 1\n");
  assert.deepEqual(characters, ['!', "'", 'ä']);
  assert.throws(() => readCharacters('leer'), /fehlt/);
  const steps = [3, 3, 0, 3, 4, 1];
  const scores = new Float32Array(steps.length * 5);
  steps.forEach((c, i) => { scores[i * 5 + c] = 1; });
  assert.deepEqual(decodeLine(scores, steps.length, 5, characters), { text: 'ää !', confidence: 1 });
});

test('Zeilen werden gefunden, auch schiefe, und Flecken ignoriert', () => {
  const map = new Float32Array(200 * 100);
  for (let x = 20; x < 180; x++) for (let y = 0; y < 10; y++) map[(Math.round(30 + x * 0.1) + y) * 200 + x] = 0.9;
  map[95 * 200 + 5] = 1;
  const boxes = findBoxes(map, 200, 100, { grow: 0 });
  assert.equal(boxes.length, 1);
  const [a, b, , d] = boxes[0]!;
  assert.ok(Math.abs((b.y - a.y) / (b.x - a.x) - 0.1) < 0.02);
  assert.ok(Math.abs(Math.hypot(d.x - a.x, d.y - a.y) - 10) < 2);
  assert.deepEqual(smallestBox([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 2 }]).map((p) => [Math.round(p.x), Math.round(p.y)]), [[0, 0], [4, 0], [4, 2], [0, 2]]);
});

test('Ausschneiden trifft die richtigen Punkte', () => {
  const rgb = Uint8Array.from({ length: 4 * 2 * 3 }, (_, i) => Math.floor(i / 3) * 10);
  const part = cut({ width: 4, height: 2, rgb }, [{ x: 1, y: 1 }, { x: 3, y: 1 }, { x: 3, y: 2 }, { x: 1, y: 2 }], 2, 1);
  assert.deepEqual([...part], [50, 50, 50, 60, 60, 60]);
});

test('ein Punkt statt des Kommas ist eindeutig, ein verlesenes Minus nicht', () => {
  const gross = (amount: string) => readText(`Gesamtbetrag brutto  ${amount} €`).grossCents;
  assert.deepEqual(['40.76', '1.596.64', '1.596,64', '-34.90'].map(gross), [4076, 159664, 159664, -3490]);
  assert.deepEqual(['.41,53', '1.596', '1.59.64'].map(gross), [undefined, undefined, undefined]);
});

test('zu große Bilder werden abgelehnt', async () => {
  await assert.rejects(readImage({ width: 10_000, height: 10_000, rgb: new Uint8Array() }, '/modelle'), /40 Megapixel/);
});
