/** Liest die echte Texterkennung die schlechtesten Scans? Braucht die Modelle, siehe `npm run modelle`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readText } from '../../src/core/readText.ts';
import { joinLines, straighten } from '../../src/documents/lines.ts';
import { readImage } from '../../src/documents/ocr/ocr.ts';
import { grossCents, receipts } from '../../testdaten/belege.ts';
import { createScans, decodeJpegs } from '../../testdaten/scans.ts';

const directory = process.env.BELEGRITTER_MODELLE ?? new URL('../../data/modelle', import.meta.url).pathname;

test('Texterkennung in der Abschottung', { concurrency: 4 }, async (t) => {
  const scans = await createScans(receipts.map((receipt) => ({ receipt, level: 'schlecht' as const })), 7);
  const images = await decodeJpegs(scans.map((s) => s.jpeg));
  await Promise.all(scans.map(({ receipt: r }, i) => t.test(r.file, async () => {
    const text = joinLines(straighten(await readImage(images[i]!, directory)));
    const values = readText(text);
    assert.deepEqual([values.number, values.date, values.grossCents, values.ibans], [r.number, r.date, grossCents(r), r.supplier.iban ? [r.supplier.iban] : []]);
    assert.deepEqual(values.positions.map((p) => [p.taxPercent, p.netCents]), r.positions.map((p) => [p.taxPercent, p.netCents]));
    // Ein verlesener Buchstabe im Namen führt nur zur Rückfrage, ein verlesener Betrag wäre ein Fehler.
    const name = r.supplier.name;
    const mistakes = (line: string) => line.length === name.length ? [...line].filter((c, k) => c !== name[k]).length : Infinity;
    assert.ok(Math.min(...text.split('\n').map(mistakes)) <= 1, text.split('\n')[0]);
  })));
  await t.test('falsche Prüfsumme wird abgelehnt', () => assert.rejects(readImage(images[0]!, import.meta.dirname), /ließ sich nicht lesen/));
});
