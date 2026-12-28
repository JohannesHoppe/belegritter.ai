import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { readText } from '../src/core/readText.ts';
import { joinLines } from '../src/documents/lines.ts';
import { ocrReadable } from '../src/documents/ocr/ocr.ts';
import { pdfReadable, readPdfText } from '../src/documents/pdfText.ts';
import { runSandboxed, sandboxArgs } from '../src/documents/sandbox.ts';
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

test('aus der Umgebung erfahren die Leseprozesse nichts, auch keinen Schlüssel', async (t) => {
  process.env.BELEGRITTER_PROBE = 'erfundener-schluessel';
  t.after(() => { delete process.env.BELEGRITTER_PROBE; });
  const script = new URL('fixtures/sandboxEnvironment.ts', import.meta.url);
  const names = await runSandboxed<string[]>(script, new Uint8Array(), { readable: [fileURLToPath(script)], timeoutMs: 20_000, tooLong: 'zu lange', failed: 'gescheitert' });
  // Diese Angaben gibt Node unter Windows jedem Prozess mit, auch bei leerer Umgebung. macOS ergänzt eine zur Zeichenkodierung.
  const system = process.platform === 'win32' ? ['HOMEDRIVE', 'HOMEPATH', 'LOGONSERVER', 'PATH', 'SYSTEMDRIVE', 'SYSTEMROOT', 'TEMP', 'USERDOMAIN', 'USERNAME', 'USERPROFILE', 'WINDIR'] : ['__CF_USER_TEXT_ENCODING'];
  assert.deepEqual(names.filter((n) => !system.includes(n.toUpperCase())), []);
});

test('schreibt ein Leseprozess etwas anderes als erwartet, scheitert nur dieses Lesen', async () => {
  const script = new URL('fixtures/noJson.ts', import.meta.url);
  await assert.rejects(runSandboxed(script, new Uint8Array(), { readable: [fileURLToPath(script)], timeoutMs: 20_000, tooLong: 'zu lange', failed: 'gescheitert' }), /gescheitert/);
});

test('Textstücke werden nach ihrer Lage zu Zeilen', () => {
  const piece = (text: string, x: number, y: number, width: number) => ({ text, x, y, width, height: 10 });
  assert.equal(joinLines([piece('39,90 €', 300, 99, 40), piece('unten', 0, 50, 30), piece('Ge', 0, 100, 12), piece('samt', 12, 100, 25), piece('netto', 40, 100, 25)]), 'Gesamt netto  39,90 €\nunten');
  assert.equal(joinLines([]), '');
});

test('eine leere Seite zählt nicht, eine mit Zeichnung oder Bild schon', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const pagesOf = async (second: string) => {
    await page.setContent(`<p>Rechnung T-1</p><div style="break-before: page">${second}</div>`);
    return (await readPdfText(await page.pdf({ format: 'A4' }))).pages;
  };
  for (const empty of ['', '&nbsp;']) assert.deepEqual(await pagesOf(empty), ['Rechnung T-1']);
  assert.deepEqual(await pagesOf('<div style="height: 1px; background: #000; print-color-adjust: exact"></div>'), ['Rechnung T-1', '']);
  assert.deepEqual(await pagesOf('<svg width="50" height="50"><path d="M0 0L40 40" stroke="black"/></svg>'), ['Rechnung T-1', '']);
});

test('ein Stopp beendet das Lesen sofort', async () => {
  const control = new AbortController(), began = Date.now();
  setTimeout(() => { control.abort(new Error('Angehalten.')); }, 10);
  await assert.rejects(readPdfText(new Uint8Array(1000), { signal: control.signal }), /Angehalten/);
  assert.ok(Date.now() - began < 5000);
});
