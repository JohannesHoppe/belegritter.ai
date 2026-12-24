import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { readText } from '../src/core/readText.ts';
import { joinLines } from '../src/documents/lines.ts';
import { ocrReadable } from '../src/documents/ocr/ocr.ts';
import { pdfReadable, readPdfText } from '../src/documents/pdfText.ts';
import { sandboxArgs } from '../src/documents/sandbox.ts';
import { grossCents, receipts } from '../testdaten/belege.ts';
import { createReceipts } from '../testdaten/erzeugen.ts';

test('alle erfundenen Belege: vom PDF bis zu den Angaben', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-pdf-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const files = await createReceipts(dir);
  await Promise.all(receipts.map(async (r, i) => {
    const { pages } = await readPdfText(await readFile(files[i]!));
    assert.deepEqual(readText(pages.join('\n'), 'Elektro Ritterberg'), {
      supplier: r.supplier.name,
      kind: r.kind === 'Gutschrift' ? 'creditNote' : 'invoice', number: r.number, date: r.date, grossCents: grossCents(r),
      ibans: r.supplier.iban ? [r.supplier.iban] : [], positions: r.positions,
    }, r.file);
  }));
});

test('kaputte, zu große und zu langsame PDFs werden abgelehnt', async () => {
  await assert.rejects(readPdfText(Buffer.from('kein PDF')), /ließ sich nicht lesen/);
  await assert.rejects(readPdfText(new Uint8Array(20 * 1024 * 1024 + 1)), /größer als 20 MB/);
  await assert.rejects(readPdfText(Buffer.from('%PDF-1.7'), { timeoutMs: 1 }), /zu lange/);
});

test('die Leseprozesse dürfen weder Dateien lesen noch schreiben noch Programme starten', async () => {
  const attempts = {
    lesen: `require('fs').readFileSync(${JSON.stringify(join(import.meta.dirname, 'pdfText.test.ts'))})`,
    schreiben: `require('fs').writeFileSync(${JSON.stringify(join(tmpdir(), 'belegritter-verboten'))}, '')`,
    starten: `require('child_process').execFileSync(process.execPath, ['-v'])`,
  };
  const probe = Object.entries(attempts).map(([name, code]) => `try { ${code}; r.${name} = 'erlaubt' } catch (e) { r.${name} = e.code }`).join('\n');
  for (const readable of [pdfReadable, ocrReadable('/modelle')]) {
    const { stdout } = await promisify(execFile)(process.execPath, [...sandboxArgs(readable), '-e', `const r = {};${probe}\nconsole.log(JSON.stringify(r))`], { env: {} });
    assert.deepEqual(JSON.parse(stdout), { lesen: 'ERR_ACCESS_DENIED', schreiben: 'ERR_ACCESS_DENIED', starten: 'ERR_ACCESS_DENIED' });
  }
});

test('Textstücke werden nach ihrer Lage zu Zeilen', () => {
  const piece = (text: string, x: number, y: number, width: number) => ({ text, x, y, width, height: 10 });
  assert.equal(joinLines([piece('39,90 €', 300, 99, 40), piece('unten', 0, 50, 30), piece('Ge', 0, 100, 12), piece('samt', 12, 100, 25), piece('netto', 40, 100, 25)]), 'Gesamt netto  39,90 €\nunten');
  assert.equal(joinLines([]), '');
});
