import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { meansSeries, seriesIn } from '../src/core/series.ts';
import { createSeries, planSeries } from '../src/lexware/series.ts';
import { Logbook } from '../src/storage/logbook.ts';

test('eine Serie an Kunden erkennt der Code, andere Sätze nicht', () => {
  for (const text of ['Die Wartung rechne ich jeden Monat ab', 'Rechne die Wartung bei der Burg Zinne jeden Monat ab', 'Mach aus RE-7 eine Serienrechnung, monatlich', 'Stell der Mühle vierteljährlich eine Rechnung', 'Schreib der Burg jedes Quartal eine Rechnung']) assert.ok(meansSeries(text), text);
  for (const text of ['Die Miete geht jeden Monat ab', 'Leg einen Dauerbeleg für die Miete an, monatlich', 'Schreib eine Rechnung an die Burg', 'Zeig mir die Serienrechnung', 'Ich bekomme jeden Monat eine Rechnung vom Vermieter', 'Beende die Serienrechnung', 'Bereite die Abrechnung für den Monat vor']) assert.ok(!meansSeries(text), text);
});

test('liest Rhythmus, ersten und letzten Tag', () => {
  const today = '2026-12-26';
  assert.deepEqual(seriesIn('jeden Monat am 1.', today), { interval: 'monatlich', first: '2027-01-01' });
  assert.deepEqual(seriesIn('halbjährlich ab 15.02.2027 bis zum 31.12.2028', today), { interval: 'halbjährlich', first: '2027-02-15', last: '2028-12-31' });
  assert.match(seriesIn('Mach eine Serienrechnung', today) as string, /Wie oft/);
  assert.match(seriesIn('monatlich bis Sommer', today) as string, /mit dem ganzen Datum/);
  assert.match(seriesIn('monatlich am 1. bis 31.12.2026', today) as string, /vor der ersten Rechnung/);
});

let browser: OpenBrowser, dir: string, page: Page, made: object[] = [], asks = false, status = 'open', keepsAuto = false;
const invoice = () => ({ voucherStatus: status, voucherNumber: 'RE-7', address: { contactId: 'k1', name: 'Burg Zinne' }, shippingConditions: { shippingType: 'serviceperiod' }, lineItems: [{ type: 'custom', name: 'Wartung', quantity: 1, lineItemAmount: 90 }], totalPrice: { currency: 'EUR', totalGrossAmount: 107.1 } });
const api = { get: async <T>(path: string): Promise<T> => {
  if (path === '/invoices/r1') return invoice() as T;
  if (path.startsWith('/recurring-templates?')) return { content: made, last: true } as T;
  throw new Error(`Unerwartet: ${path}`);
} };
const codes = { 'wöchentlich': 'WEEKLY', monatlich: 'MONTHLY', 'halbjährlich': 'BIANNUALLY', 'jährlich': 'ANNUALLY' };
/** Wie in Lexware ist zuerst „automatisch abschließen und versenden“ gewählt. */
const form = () => `<!doctype html><meta charset="utf-8"><h1>Serienrechnung erstellen</h1><p>Gesamtbetrag</p><p>107,10 €</p><input placeholder="tt.mm.jjjj"><input placeholder="tt.mm.jjjj">
<lx-select-box><span id="shown">monatlich</span><input placeholder="Wiederholungsintervall wählen"><a class="lx-select-toggle-button" style="display:inline-block;width:20px;height:20px"></a></lx-select-box><ul id="list" hidden>${Object.keys(codes).map((c) => `<li>${c}</li>`).join('')}</ul>
<input type="radio" name="autoFinalize" value="true" checked><input type="radio" name="autoFinalize" value="false"><button id="save">Vorlage speichern</button><div id="drawer" hidden><p>Noch 1 Punkt offen</p><p>Steuerangaben ergänzen</p><a>Mehr erfahren</a><button id="without">Ohne E-Rechnung speichern</button></div><script>
const el = (s) => document.querySelector(s), day = (i) => document.querySelectorAll('[placeholder="tt.mm.jjjj"]')[i].value.split('.').reverse().join('-');
el('.lx-select-toggle-button').onclick = () => { el('#list').hidden = false; };
for (const li of document.querySelectorAll('li')) li.onclick = () => { el('#shown').textContent = li.textContent; el('#list').hidden = true; };
const send = () => fetch('/save', { method: 'POST', body: JSON.stringify({ finalize: ${keepsAuto} || el('[value=true]').checked, shown: el('#shown').textContent, first: day(0), last: day(1) }) }).then(() => { location.hash = 'x'; history.pushState({}, '', '/RecurringTemplate/00000000-0000-0000-0000-000000000000'); });
el('#save').onclick = () => { if (${asks}) el('#drawer').hidden = false; else send(); };
el('#without').onclick = send;
</script>`;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    // Auch der Browser selbst kann etwas schicken. Gespeichert wird nur, was die Seite absendet.
    if (new URL(route.request().url()).pathname !== '/save') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: form() });
    const { finalize, shown, first, last } = route.request().postDataJSON() as { finalize: boolean; shown: keyof typeof codes; first: string; last: string };
    made.push({ id: `t${made.length + 1}`, address: { contactId: 'k1' }, totalPrice: { totalGrossAmount: 107.1 }, recurringTemplateSettings: { finalize, executionInterval: codes[shown], nextExecutionDate: first, ...(last ? { endDate: last } : {}), executionStatus: 'ACTIVE' } });
    return route.fulfill({ body: '' });
  });
});
after(async () => {
  await browser?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const order = { today: '2026-12-26', trigger: { kind: 'user', device: 'desktop' }, waitMs: 2000 } as const;

test('legt die Vorlage an, die nur Entwürfe erzeugt, und dieselbe kein zweites Mal', async () => {
  const wish = { interval: 'jährlich', first: '2027-02-15', last: '2028-02-15' } as const, plan = await planSeries(api, 'r1', wish), logbook = new Logbook(':memory:');
  assert.equal(plan.service, 'period');
  assert.deepEqual(await createSeries(page, api, logbook, plan, order), { outcome: 'done', detail: '' });
  assert.deepEqual(made.map((m) => (m as { recurringTemplateSettings: object }).recurringTemplateSettings), [{ finalize: false, executionInterval: 'ANNUALLY', nextExecutionDate: '2027-02-15', endDate: '2028-02-15', executionStatus: 'ACTIVE' }]);
  await assert.rejects(createSeries(page, api, logbook, plan, order), /läuft schon eine Serie/);
  made = [];
  await assert.rejects(createSeries(page, api, logbook, plan, { ...order, today: '2027-02-15' }), /nicht mehr in der Zukunft/);
});

test('fehlen Angaben für die E-Rechnung, speichert er erst nach einem zweiten Ja', async () => {
  asks = true;
  const plan = await planSeries(api, 'r1', { interval: 'monatlich', first: '2027-01-01' }), logbook = new Logbook(':memory:');
  assert.deepEqual((await createSeries(page, api, logbook, plan, order)).missing, ['Steuerangaben ergänzen']);
  assert.equal(made.length, 0);
  assert.equal((await createSeries(page, api, logbook, plan, { ...order, withoutEInvoice: true })).outcome, 'done');
  [made, asks] = [[], false];
});

test('würde die Vorlage doch von allein verschicken, schlägt er Alarm', async () => {
  keepsAuto = true;
  const plan = await planSeries(api, 'r1', { interval: 'monatlich', first: '2027-01-01' });
  assert.match((await createSeries(page, api, new Logbook(':memory:'), plan, order)).detail, /von allein verschicken/);
  [made, keepsAuto] = [[], false];
  status = 'draft';
  await assert.rejects(planSeries(api, 'r1', { interval: 'monatlich', first: '2027-01-01' }), /noch ein Entwurf/);
  status = 'open';
});
