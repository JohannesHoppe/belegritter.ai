/**
 * Zeichnet die Beispielbilder des gespielten Servers nach `dev/frames/`. Nur nötig, wenn sich die
 * Bilder ändern sollen: `node dev/drawFrames.ts`. Benutzt das Playwright des Wurzelverzeichnisses
 * und das installierte Chrome. Alle Angaben sind erfunden.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const row = (cells: string[], mark = false) =>
  `<tr class="${mark ? 'mark' : ''}">${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
const receipts = [
  ['12.03.2026', 'Mustertel Telekom GmbH', 'TF-20411', '47,60 €'],
  ['10.03.2026', 'Steuerbüro Zahlemann', '2026-118', '214,20 €'],
  ['09.03.2026', 'Zunftbedarf Zinnkraut', 'Z-7731', '389,13 €'],
  ['06.03.2026', 'Tankstelle Volltank', '000512', '71,85 €'],
  ['03.03.2026', 'Musterpost Versand', 'RP-9920', '12,49 €'],
];
const payments = [
  ['14.03.2026', 'Mustertel Telekom GmbH', 'Rechnung TF-20411', '−47,60 €'],
  ['13.03.2026', 'Familie Mustermann', 'Rechnung RE-1042', '1.190,00 €'],
  ['11.03.2026', 'Steuerbüro Zahlemann', 'Rg. 2026-118', '−214,20 €'],
  ['10.03.2026', 'Musterbank', 'Kontoführung', '−9,90 €'],
];
const table = (rows: string[][], mark = -1) =>
  `<table>${rows.map((r, i) => row(r, i === mark)).join('')}</table>`;
const form = (category: string, saved: boolean) => `
  <div class="split"><div class="paper"><b>Mustertel Telekom GmbH</b><p>Rechnung TF-20411</p><i></i><i></i><i style="width:60%"></i><p class="sum">47,60 €</p></div>
  <div class="form"><label>Lieferant</label><p>Mustertel Telekom GmbH</p><label>Datum</label><p>12.03.2026</p><label>Betrag</label><p>47,60 €</p>
  <label>Kategorie</label><p class="${category ? 'mark' : ''}">${category || '&nbsp;'}</p><span class="btn">${saved ? '✓ Gespeichert' : 'Speichern'}</span></div></div>`;

const scenes: Record<string, [title: string, body: string]> = {
  anmelden: [
    'Anmelden',
    '<div class="form login"><label>E-Mail</label><p>&nbsp;</p><label>Passwort</label><p>&nbsp;</p><span class="btn">Anmelden</span></div>',
  ],
  belege: ['Belege', table(receipts)],
  beleg: ['Belege', table(receipts, 0)],
  formular: ['Beleg bearbeiten', form('', false)],
  kategorie: ['Beleg bearbeiten', form('Telekommunikation', false)],
  gespeichert: ['Beleg bearbeiten', form('Telekommunikation', true)],
  umsaetze: ['Kontoumsätze', table(payments)],
  umsatz: ['Kontoumsätze', table(payments, 0)],
};

const page = (title: string, body: string) => `<!doctype html><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;width:1280px;height:800px;font:20px Helvetica,Arial,sans-serif;color:#222;background:#f4f5f7;display:flex}
  aside{width:220px;background:#33404d;color:#fff;padding:28px}aside b{display:block;margin-bottom:32px}aside p{opacity:.75}
  main{flex:1;padding:32px 40px}h1{font-size:34px;margin:0 0 28px}table{width:100%;border-collapse:collapse;background:#fff}
  td{padding:22px 20px;border-bottom:1px solid #dde1e6}td:last-child{text-align:right;font-weight:700}.mark,.mark td{background:#fff0c2}
  .split{display:flex;gap:32px}.paper{flex:1;background:#fff;border:1px solid #cfd5db;padding:36px;height:600px}.paper i{display:block;height:10px;background:#dde1e6;margin:22px 0}
  .sum{font-size:30px;text-align:right;margin-top:80px}.form{flex:1}.login{width:420px;margin:60px auto}label{display:block;color:#5a6570;margin-bottom:6px;font-size:17px}
  .form p{margin:0 0 20px;padding:14px;background:#fff;border:1px solid #cfd5db;border-radius:6px}.btn{display:inline-block;background:#2f6f5e;color:#fff;padding:14px 26px;border-radius:6px}
</style><aside><b>Beispielbild</b><p>Belege</p><p>Kontoumsätze</p><p>Kontakte</p></aside><main><h1>${title}</h1>${body}</main>`;

mkdirSync(new URL('./frames/', import.meta.url), { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const tab = await browser.newPage({ viewport: { width: 1280, height: 800 } });
for (const [name, [title, body]] of Object.entries(scenes)) {
  await tab.setContent(page(title, body));
  const path = new URL(`./frames/${name}.jpg`, import.meta.url).pathname;
  await tab.screenshot({ path, type: 'jpeg', quality: 60 });
}
await browser.close();
