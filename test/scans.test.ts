import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { readText } from '../src/core/readText.ts';
import { joinLines, straighten, type Recognized } from '../src/documents/lines.ts';
import { grossCents, receipts } from '../testdaten/belege.ts';
import { createScans, photograph } from '../testdaten/scans.ts';

/** Aufgezeichnete Ausgaben echter Texterkennungen zu den dreißig erfundenen Scans, samt ihrer Lesefehler. */
for (const [name, file] of [['Apple Vision', 'scan-ocr.json'], ['PP-OCRv6', 'scan-ppocr.json']] as const) test(`${name}: Nummer, Datum, Betrag und IBAN aus dreißig Scans, auch aus schiefen und verrauschten`, async () => {
  const recorded = JSON.parse(await readFile(new URL(`fixtures/${file}`, import.meta.url), 'utf8')) as { scan: string; pieces: Recognized[] }[];
  assert.equal(recorded.length, 30);
  let positions = 0;
  let suppliers = 0;
  for (const { scan, pieces } of recorded) {
    const r = receipts.find((x) => scan.startsWith(`${x.file}.`))!;
    const values = readText(joinLines(straighten(pieces)), 'Elektro Ritterberg');
    assert.deepEqual([values.number, values.date, values.grossCents, values.ibans], [r.number, r.date, grossCents(r), r.supplier.iban ? [r.supplier.iban] : []], scan);
    // Ein verlesener Buchstabe im Namen ist erlaubt, denn dann passt keine Regel. Ein anderer Name wäre ein Fehler.
    if (values.supplier !== undefined) assert.ok(values.supplier.length === r.supplier.name.length && [...values.supplier].filter((c, i) => c !== r.supplier.name[i]).length <= 2, `${scan}: ${values.supplier}`);
    suppliers += Number(values.supplier === r.supplier.name);
    const sums = (list: typeof r.positions | typeof values.positions) => list.map((p) => [p.taxPercent, p.netCents]);
    positions += Number(JSON.stringify(sums(values.positions)) === JSON.stringify(sums(r.positions)));
  }
  assert.ok(suppliers >= 28, `Lieferant nur bei ${suppliers} von 30`);
  assert.ok(positions >= 29, `Positionen nur bei ${positions} von 30`);
});

test('ein falsch aufgenommenes Bild zählt nicht', async () => {
  const shots = ['gekachelt', 'richtig', 'richtig'];
  assert.equal((await photograph({ screenshot: async () => Buffer.from(shots.shift()!) }, 'png')).toString(), 'richtig');
  let n = 0;
  await assert.rejects(photograph({ screenshot: async () => Buffer.from(String(n++)) }, 'png'), /jedes Mal anders/);
});

test('Scans sind Bilder und mit demselben Startwert gleich', async () => {
  const wanted = [{ receipt: receipts[0]!, level: 'schlecht' as const }];
  const [first, again, other] = await Promise.all([createScans(wanted), createScans(wanted), createScans(wanted, 2)]);
  assert.deepEqual([...first![0]!.jpeg.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  assert.ok(Buffer.from(first![0]!.jpeg).equals(again![0]!.jpeg));
  assert.ok(!Buffer.from(first![0]!.jpeg).equals(other![0]!.jpeg));
});
