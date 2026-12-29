import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { qrCode } from '../src/core/qr.ts';

const print = (text: string) => createHash('sha256').update(qrCode(text).map((row) => row.map(Number).join('')).join('\n')).digest('hex').slice(0, 16);

test('zeichnet genau die Muster, die ein QR-Leser richtig gelesen hat', () => {
  assert.deepEqual([['belegritter.ai', 21], ['x'.repeat(122), 45], ['Ä9'.repeat(60), 53], [`https://handy.belegritter.ai/#${'Ab3_-'.repeat(35)}`, 57], ['x'.repeat(331), 69]].map(([text, size]) => [qrCode(text as string).length === size, print(text as string)]), [[true, '6df1a2b5f61589cb'], [true, '91c925bdfb77e72b'], [true, '64059e5a4ec4e13c'], [true, 'bff983049669cbad'], [true, '4e71bbf98fe1cf36']]);
});

test('was nicht hineinpasst, sagt er, statt etwas wegzulassen', () => {
  assert.throws(() => qrCode('x'.repeat(332)), /zu lang/);
});
