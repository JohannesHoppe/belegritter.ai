/** Liest die echte Texterkennung die schlechtesten Scans? Braucht die Modelle, siehe `npm run modelle`. */
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { readText } from '../../src/core/readText.ts';
import { joinLines, straighten } from '../../src/documents/lines.ts';
import { readDocument } from '../../src/documents/readDocument.ts';
import { readImage } from '../../src/documents/ocr/ocr.ts';
import { grossCents, receipts } from '../../testdaten/belege.ts';
import { createScans, decodeJpegs } from '../../testdaten/scans.ts';

const directory = process.env.BELEGRITTER_MODELLE ?? new URL('../../data/modelle', import.meta.url).pathname;

test('Texterkennung in der Abschottung', { concurrency: 4 }, async (t) => {
  const scans = await createScans(receipts.map((receipt) => ({ receipt, level: 'schlecht' as const })), 7);
  const images = await decodeJpegs(scans.map((s) => s.jpeg));
  await Promise.all(scans.map(({ receipt: r }, i) => t.test(r.file, async () => {
    const text = joinLines(straighten(await readImage(images[i]!, directory)));
    const values = readText(text, 'Elektro Ritterberg');
    assert.deepEqual([values.number, values.date, values.grossCents, values.ibans], [r.number, r.date, grossCents(r), r.supplier.iban ? [r.supplier.iban] : []]);
    assert.deepEqual(values.positions.map((p) => [p.taxPercent, p.netCents]), r.positions.map((p) => [p.taxPercent, p.netCents]));
    // Ein verlesener Buchstabe im Namen führt nur zur Rückfrage, ein verlesener Betrag wäre ein Fehler.
    const name = r.supplier.name;
    assert.equal(values.supplier?.length, name.length, values.supplier);
    assert.ok([...name].filter((c, k) => c !== values.supplier![k]).length <= 1, values.supplier);
  })));
  await t.test('falsche Prüfsumme wird abgelehnt', () => assert.rejects(readImage(images[0]!, import.meta.dirname), /ließ sich nicht lesen/));
});

test('Fotos von Kassenbons, von der Datei bis zu den Angaben', { concurrency: 4 }, async (t) => {
  const source = new URL('../../testdaten/fremd/', import.meta.url);
  const tills = JSON.parse(await readFile(new URL('bons.json', source), 'utf8')) as { id: string; truth: { merchant: string; number: string; date: string; grossCents: number } }[];
  const files = await readdir(new URL('bons/', source));
  assert.equal(files.length, 8);
  await Promise.all(files.map((file) => t.test(file, async () => {
    const { truth } = tills.find((b) => `${b.id}.jpg` === file)!;
    const values = readText(await readDocument(await readFile(new URL(`bons/${file}`, source)), directory));
    assert.deepEqual([values.supplier, values.number, values.date, values.grossCents], [truth.merchant, truth.number, truth.date, truth.grossCents]);
  })));
});

test('Scan-PDF ohne Textebene, von einem fremden Programm erzeugt', async (t) => {
  const receipt = receipts[0]!;
  const [scan] = await createScans([{ receipt, level: 'schief' }]);
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(`<style>@page{margin:0}body{margin:0}img{width:210mm;display:block}</style><img src="data:image/jpeg;base64,${Buffer.from(scan!.jpeg).toString('base64')}">`);
  const pdf = await page.pdf({ format: 'A4', pageRanges: '1' });
  const values = readText(await readDocument(pdf, directory));
  assert.deepEqual([values.number, values.date, values.grossCents], [receipt.number, receipt.date, grossCents(receipt)]);
});
