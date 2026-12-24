import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { grossCents, netCents, receipts, taxCents, type Receipt } from './belege.ts';

export const OUT_DIR = join(import.meta.dirname, '..', 'data', 'testbelege');

export const euro = (cents: number) => (cents / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const day = (iso: string) => iso.split('-').reverse().join('.');

export function html(r: Receipt): string {
  const rows = r.positions.map((p) => `<tr><td>${p.text}</td><td>${p.taxPercent} %</td><td>${euro(p.netCents)}</td></tr>`).join('');
  const taxes = [...taxCents(r)].map(([rate, cents]) => `<tr><td colspan="2">Umsatzsteuer ${rate} %</td><td>${euro(cents)}</td></tr>`).join('');
  return `<!doctype html><html lang="de"><meta charset="utf-8"><style>
    body{font:12pt Helvetica,Arial,sans-serif;margin:18mm}table{width:100%;border-collapse:collapse;margin:8mm 0}
    td,th{padding:2mm;border-bottom:1px solid #ccc;text-align:left}td:last-child,th:last-child{text-align:right}</style>
    <strong>${r.supplier.name}</strong><br>${r.supplier.address}
    ${r.kind === 'Quittung' ? '' : `<p>${(r.recipient ?? ['Elektro Ritterberg', 'Burgweg 1', '12345 Musterstadt']).join('<br>')}</p>`}
    <h1>${r.kind}</h1><p>${r.kind}snummer: ${r.number}<br>Datum: ${day(r.date)}</p>
    <table><tr><th>Leistung</th><th>USt.</th><th>Netto</th></tr>${rows}
    <tr><td colspan="2">Summe netto</td><td>${euro(netCents(r))}</td></tr>${taxes}
    <tr><td colspan="2"><strong>Gesamtbetrag brutto</strong></td><td><strong>${euro(grossCents(r))}</strong></td></tr></table>
    ${r.supplier.iban ? `<p>Zahlbar innerhalb von 14 Tagen auf IBAN ${r.supplier.iban}</p>` : '<p>Bezahlt mit Karte</p>'}
    ${r.note ? `<p>${r.note}</p>` : ''}<p><small>Erfundener Beleg für Tests</small></p></html>`;
}

export async function createReceipts(outDir = OUT_DIR): Promise<string[]> {
  await mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    const files: string[] = [];
    for (const r of receipts) {
      const path = join(outDir, `${r.file}.pdf`);
      await page.setContent(html(r));
      await page.pdf({ path, format: 'A4' });
      files.push(path);
    }
    return files;
  } finally {
    await browser.close();
  }
}

if (import.meta.main) for (const f of await createReceipts()) console.log(f);
