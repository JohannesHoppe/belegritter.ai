import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import { jpegToPdf } from '../src/documents/jpegToPdf.ts';
import { pngToPdf } from '../src/documents/pngToPdf.ts';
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
  await assert.rejects(readDocument(Buffer.from('GIF89a'), '/modelle'), /dieses Format nicht/);
  await assert.rejects(readDocument(Buffer.from('\0\0\0\x18ftypheic'), '/modelle'), /als JPEG speichern/);
  await assert.rejects(readDocument(photo.subarray(0, 12), '/modelle'), /kein lesbares Foto/);
  await assert.rejects(readPdfImages(Buffer.from('%PDF-1.4 kaputt')), /ließen sich nicht lesen/);
});

/** Baut ein PNG, dessen Zeilen reihum alle fünf Filter benutzen. */
function png(width: number, height: number, type: number, bits: number, raw: Uint8Array, { palette, interlaced = 0 }: { palette?: number[]; interlaced?: number } = {}): Uint8Array {
  const samples = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type]!;
  const unit = Math.max(1, (samples * bits) >> 3);
  const row = Math.ceil((width * samples * bits) / 8);
  const lines: number[] = [];
  for (let y = 0; y < height; y++) {
    const filter = y % 5;
    lines.push(filter);
    for (let x = 0; x < row; x++) {
      const a = x >= unit ? raw[y * row + x - unit]! : 0, b = y ? raw[(y - 1) * row + x]! : 0, c = y && x >= unit ? raw[(y - 1) * row + x - unit]! : 0;
      const p = a + b - c, near = [a, b, c].sort((m, n) => Math.abs(p - m) - Math.abs(p - n))[0]!;
      lines.push((raw[y * row + x]! - [0, a, b, (a + b) >> 1, near][filter]!) & 255);
    }
  }
  const chunk = (name: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([bits, type, 0, 0, interlaced], 8);
  const packed = deflateSync(Uint8Array.from(lines));
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), ...(palette ? [chunk('PLTE', Uint8Array.from(palette))] : []), chunk('IDAT', packed.subarray(0, 9)), chunk('IDAT', packed.subarray(9)), chunk('IEND', new Uint8Array())]);
}

test('PNG in allen üblichen Farbformaten, Durchsichtiges liegt auf Weiß', async () => {
  const noise = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 73 + (i >> 3) * 31) % 256);
  const [w, h] = [16, 10];
  const rgb = noise(w * h * 3), gray = noise(w * h), alpha = noise(w * h * 4), bits = noise(2 * h);
  const read = async (file: Uint8Array) => { const [page] = await readPdfImages(pngToPdf(file)); return [page!.width, page!.height, ...page!.rgb]; };
  const expect = (pixel: (i: number) => number[]) => [w, h, ...Array.from({ length: w * h }, (_, i) => pixel(i)).flat()];
  const white = (v: number, a: number) => Math.round((v * a + 255 * (255 - a)) / 255);
  assert.deepEqual(await read(png(w, h, 2, 8, rgb)), expect((i) => [...rgb.subarray(i * 3, i * 3 + 3)]));
  assert.deepEqual(await read(png(w, h, 0, 8, gray)), expect((i) => Array(3).fill(gray[i])));
  assert.deepEqual(await read(png(w, h, 3, 8, gray.map((v) => v % 2), { palette: [10, 20, 30, 200, 210, 220] })), expect((i) => gray[i]! % 2 ? [200, 210, 220] : [10, 20, 30]));
  assert.deepEqual(await read(png(w, h, 0, 1, bits)), expect((i) => Array(3).fill((bits[i >> 3]! >> (7 - (i & 7))) & 1 ? 255 : 0)));
  assert.deepEqual(await read(png(w, h, 6, 8, alpha)), expect((i) => [0, 1, 2].map((c) => white(alpha[i * 4 + c]!, alpha[i * 4 + 3]!))));
  assert.deepEqual(await read(png(w, h, 4, 8, alpha.subarray(0, w * h * 2))), expect((i) => Array(3).fill(white(alpha[i * 2]!, alpha[i * 2 + 1]!))));
});

test('PNG: kaputte, riesige und schrittweise ladende Bilder werden abgelehnt', () => {
  const good = png(4, 4, 6, 8, new Uint8Array(64));
  assert.throws(() => pngToPdf(good.subarray(0, 50)), /kein lesbares PNG/);
  assert.throws(() => pngToPdf(png(4, 4, 6, 8, new Uint8Array(64), { interlaced: 1 })), /schrittweises Laden/);
  const huge = Buffer.from(good);
  huge.writeUInt32BE(100_000, 16); huge.writeUInt32BE(100_000, 20);
  assert.throws(() => pngToPdf(huge), /zu groß/);
  const lying = Buffer.from(good);
  lying.writeUInt32BE(2, 20);
  assert.throws(() => pngToPdf(lying), /kein lesbares PNG/, 'mehr Daten als angekündigt');
});
