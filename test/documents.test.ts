import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { jpegToPdf } from '../src/documents/jpegToPdf.ts';
import { rotate } from '../src/documents/ocr/image.ts';
import { readPdfImages } from '../src/documents/pdfText.ts';
import { readDocument } from '../src/documents/readDocument.ts';
import { decodeJpegs } from '../testdaten/scans.ts';

const photo = new Uint8Array(await readFile(new URL('../testdaten/fremd/bons/eval-000020.jpg', import.meta.url)));

/** Fügt die Exif-Angabe „Orientation“ ein, wie sie Handys schreiben. */
function oriented(jpeg: Uint8Array, value: number): Uint8Array {
  const exif = Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from('Exif\0\0'), 0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, value, 0, 0, 0, 0, 0, 0, 0]);
  return Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
}

test('Fotos kommen unverändert an, auch gedrehte', async () => {
  const [[plain], [turned], [reference]] = await Promise.all([readPdfImages(jpegToPdf(photo)), readPdfImages(jpegToPdf(oriented(photo, 6))), decodeJpegs([photo])]);
  assert.deepEqual([plain!.width, plain!.height], [656, 891]);
  assert.ok(plain!.rgb.every((v, i) => Math.abs(v - reference!.rgb[i]!) <= 3));
  assert.deepEqual([turned!.width, turned!.height], [891, 656]);
  assert.ok(Buffer.from(turned!.rgb).equals(Buffer.from(rotate(plain!, 90).rgb)));
});

test('Drehen', () => {
  const image = { width: 2, height: 1, rgb: Uint8Array.from([1, 1, 1, 2, 2, 2]) };
  assert.deepEqual([rotate(image, 90).width, rotate(image, 90).height, ...rotate(image, 90).rgb], [1, 2, 1, 1, 1, 2, 2, 2]);
  assert.deepEqual([...rotate(image, 180).rgb], [2, 2, 2, 1, 1, 1]);
  assert.deepEqual([...rotate(image, 270).rgb], [2, 2, 2, 1, 1, 1]);
});

test('Unbekanntes und Kaputtes wird abgelehnt', async () => {
  await assert.rejects(readDocument(Buffer.from('\x89PNG'), '/modelle'), /dieses Format noch nicht/);
  await assert.rejects(readDocument(photo.subarray(0, 12), '/modelle'), /kein lesbares Foto/);
  await assert.rejects(readPdfImages(Buffer.from('%PDF-1.4 kaputt')), /ließen sich nicht lesen/);
});
