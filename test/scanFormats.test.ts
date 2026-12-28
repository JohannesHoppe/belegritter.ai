import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPdfImage, readPdfText } from '../src/documents/pdfText.ts';

/** Zwei dunkle Balken auf hellem Grund, 64 mal 40 Punkte: einer liegt oben links, einer steht unten rechts. */
const isDark = (x: number, y: number) => (x >= 8 && x < 24 && y >= 6 && y < 14) || (x >= 40 && x < 44 && y >= 20 && y < 38);
const [w, h] = [64, 40];
const g4 = Buffer.from('/MwX///8fyUv////////xwAQAQ==', 'base64');
const jpeg2000 = Buffer.from('/0//UQApAAAAAABAAAAAKAAAAAAAAAAAAAAAQAAAACgAAAAAAAAAAAABBwEB/1IADAAAAAEAAgQEAAH/XAAKQEBISFBISFD/ZAAlAAFDcmVhdGVkIGJ5IE9wZW5KUEVHIHZlcnNpb24gMi41LjT/kAAKAAAAAAFtAAH/k9+DIBfdJfFOVi9X/KPt4gycAsl/5CTHIozJbsXFGLDruLkrKKR6U6nwpFf7V2KRHgC6jRZL1NT21l1V46gTJq8i2n2VvvI428UtKz7WGzt6kBcenCEHiZ006jT7iIPaCmpxJnzfWH/PwK5+BbH4EQAZGdSVhkGjnmxiWKXyFY0ILpzSCDUh5s+8clbfX9P4fKZz39oNVNUEpO0/LmcWNEJEH5+iutDqy9g6ziPpBzseESJBtwDpj8H9OYS0Kqw6ZbbhstwsbYN3vf8cJr+mBTeHMMMjj2MONBhJYKaRGQih9BaZggiQfqV6xs/Awn4FMPtEwI+exZgyVFQKOJJd/zTbfRhx0nARA5dF+WYijv6JIwm43vxpkArDD+K6qpch9B3VLS3QAFtHdyGcN87DPt3dUPa5preJ0zzHsUWhSOqPxx1AqOhl/z4hrR73IuopnMGP570Lc1xLey7HmHADS//Z', 'base64');

/** JBIG2 ohne Dateikopf, wie es in einem PDF steht: eine Seite und darauf ein Bereich, der genauso gepackt ist wie Fax G4 (ITU-T T.88, 7.4.6). */
function jbig2(): Buffer {
  const segment = (number: number, type: number, data: Buffer) => { const head = Buffer.alloc(11); head.writeUInt32BE(number); head.set([type, 0, 1], 4); head.writeUInt32BE(data.length, 7); return Buffer.concat([head, data]); };
  const page = Buffer.alloc(19), region = Buffer.alloc(18);
  page.writeUInt32BE(w); page.writeUInt32BE(h, 4);
  region.writeUInt32BE(w); region.writeUInt32BE(h, 4); region.set([0, 1], 16);
  return Buffer.concat([segment(0, 48, page), segment(1, 38, Buffer.concat([region, g4]))]);
}

type Part = string | { dict: string; data: Uint8Array | string };
/** Setzt ein PDF aus seinen Teilen zusammen. Teil 1 ist der Katalog, 2 die Seitenliste, 3 die Seite. */
function pdf(page: string, content: string, ...more: Part[]): Uint8Array {
  const parts: Part[] = ['<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [] >> >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /Contents 4 0 R ${page} >>`, { dict: '', data: content }, ...more];
  const chunks: Buffer[] = [Buffer.from('%PDF-1.7\n')], starts: number[] = [];
  let length = chunks[0]!.length;
  const push = (chunk: Buffer) => { chunks.push(chunk); length += chunk.length; };
  parts.forEach((part, i) => {
    starts.push(length);
    push(Buffer.from(`${i + 1} 0 obj\n`));
    if (typeof part === 'string') push(Buffer.from(part, 'latin1'));
    else { const data = Buffer.from(part.data as string, 'latin1'); push(Buffer.concat([Buffer.from(`<< ${part.dict} /Length ${data.length} >>\nstream\n`), data, Buffer.from('\nendstream')])); }
    push(Buffer.from('\nendobj\n'));
  });
  const table = length;
  push(Buffer.from(`xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${starts.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}trailer << /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`));
  return Buffer.concat(chunks);
}
const image = (filter: string, data: Uint8Array, more = '/ColorSpace /DeviceGray /BitsPerComponent 1') => ({ dict: `/Type /XObject /Subtype /Image /Width ${w} /Height ${h} ${more} /Filter ${filter}`, data });
const fax = `/CCITTFaxDecode /DecodeParms << /K -1 /Columns ${w} /Rows ${h} >>`;
const scanned = (content = 'q 640 0 0 400 0 0 cm /A Do Q', more = '') => [`/MediaBox [0 0 640 400] /Resources << /XObject << /A 5 0 R /B 6 0 R >> >> ${more}`, content] as const;

/** Wo es dunkel ist, geprüft an jedem Punkt. */
const matches = ({ width, height, rgb }: { width: number; height: number; rgb: Uint8Array }, dark = isDark) => width * height === w * h && Array.from({ length: w * h }, (_, i) => rgb[i * 3]! < 128 === dark(i % width, Math.floor(i / width))).every(Boolean);

test('schwarz-weiße Scans als Fax G4 und JBIG2 und Scans als JPEG 2000 werden gelesen', async () => {
  for (const [name, part] of [['Fax G4', image(fax, g4)], ['JBIG2', image('/JBIG2Decode', jbig2())], ['JPEG 2000', image('/JPXDecode', jpeg2000, '')]] as const) {
    const file = pdf(...scanned(), part);
    assert.deepEqual((await readPdfText(file)).scans, [{ at: 0, page: 1 }], name);
    assert.ok(matches(await readPdfImage(file)), name);
  }
});

test('liegt die Schrift als Maske über einem blassen Bild, liest er beides zusammen, und eine Maske allein auch', async () => {
  const mask = image(fax, g4, '/ImageMask true /BitsPerComponent 1'), pale = { dict: '/Type /XObject /Subtype /Image /Width 8 /Height 5 /ColorSpace /DeviceGray /BitsPerComponent 8', data: new Uint8Array(40).fill(230) };
  const both = await readPdfImage(pdf(...scanned('q 640 0 0 400 0 0 cm /B Do Q q 0.1 0.1 0.1 rg 640 0 0 400 0 0 cm /A Do Q'), mask, pale));
  assert.ok(matches(both));
  assert.deepEqual([both.rgb[0], both.rgb[(6 * w + 8) * 3]], [230, 26]);
  const alone = pdf(...scanned(), mask);
  assert.deepEqual((await readPdfText(alone)).pages, ['']);
  assert.ok(matches(await readPdfImage(alone)));
});

test('zwei Bilder nebeneinander sind kein Scan', async () => {
  await assert.rejects(readPdfImage(pdf(...scanned('q 320 0 0 400 0 0 cm /A Do Q q 320 0 0 400 320 0 cm /B Do Q'), image(fax, g4), image(fax, g4))), /ließen sich nicht lesen/);
});

test('ein gedreht oder gespiegelt eingelegtes Bild steht danach aufrecht', async () => {
  // Quer eingelegt, einmal von der Seite aufgerichtet und einmal schon beim Zeichnen.
  assert.ok(matches(await readPdfImage(pdf(...scanned('q 0 640 -400 0 400 0 cm /A Do Q', '/Rotate 90'), image(fax, g4)))));
  assert.ok(matches(await readPdfImage(pdf(...scanned('q 640 0 0 -400 0 400 cm /A Do Q'), image(fax, g4))), (x, y) => isDark(x, h - 1 - y)));
  const turned = await readPdfImage(pdf(...scanned(undefined, '/Rotate 90'), image(fax, g4)));
  assert.deepEqual([turned.width, turned.height], [h, w]);
  assert.ok(matches(turned, (x, y) => isDark(y, h - 1 - x)));
});

const font = '/Font << /F << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >>';

test('Querformat auf einer gedrehten Seite wird Zeile für Zeile gelesen', async () => {
  const line = (text: string, across: number, down: number) => `BT /F 10 Tf 0 1 -1 0 ${down} ${across} Tm (${text}) Tj ET`;
  const { pages } = await readPdfText(pdf(`/MediaBox [0 0 595 842] /Rotate 90 /Resources << ${font} >>`, [line('Rechnung', 50, 60), line('2026-17', 150, 60), line('Gesamtbetrag', 50, 90), line('119,00 EUR', 300, 90)].join('\n')));
  assert.deepEqual(pages, ['Rechnung  2026-17\nGesamtbetrag  119,00 EUR']);
});

test('was in einem Formular eingetragen ist, steht hinter seiner Beschriftung', async () => {
  const field = (rect: string, more: string) => `<< /Type /Annot /Subtype /Widget /F 4 /Rect [${rect}] ${more} >>`;
  const { pages } = await readPdfText(pdf(`/MediaBox [0 0 595 842] /Resources << ${font} >> /Annots [5 0 R 6 0 R 7 0 R 8 0 R]`, 'BT /F 10 Tf 50 700 Td (Anlass:) Tj 0 -30 Td (Betrag:) Tj 0 -30 Td (Privat) Tj ET',
    field('150 696 400 712', '/FT /Tx /T (anlass) /V (Projektbesprechung)'), field('150 666 400 682', '/FT /Tx /T (betrag) /V (119,00 EUR)'), field('150 636 162 648', '/FT /Btn /T (privat) /V /Off /AS /Off'), '<< /Type /Annot /Subtype /Widget /F 2 /Rect [150 600 400 612] /FT /Tx /T (geheim) /V (versteckt) >>'));
  assert.deepEqual(pages, ['Anlass:  Projektbesprechung\nBetrag:  119,00 EUR\nPrivat']);
});

test('nur Seiten ohne Text oder mit einer Zeile über einem ganzseitigen Bild liest er als Bild', async () => {
  const resources = `/MediaBox [0 0 640 400] /Resources << ${font} /XObject << /A 5 0 R >> >>`, draw = 'q 640 0 0 400 0 0 cm /A Do Q', write = (text: string) => `BT /F 10 Tf 20 20 Td (${text}) Tj ET`;
  assert.deepEqual((await readPdfText(pdf(resources, `${draw} ${write('Gescannt mit der Scan-App')}`, image(fax, g4)))).scans, [{ at: 0, page: 1 }]);
  assert.deepEqual((await readPdfText(pdf(resources, `${draw} ${write('Rechnung '.repeat(20))}`, image(fax, g4)))).scans, [], 'Briefpapier als Hintergrund');
  assert.deepEqual((await readPdfText(pdf(resources, `q 64 0 0 40 0 0 cm /A Do Q ${write('Rechnung T-1')}`, image(fax, g4)))).scans, [], 'ein Logo');
});
