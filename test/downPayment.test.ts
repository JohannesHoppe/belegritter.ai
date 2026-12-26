import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { downPaymentIn, meansDownPayment } from '../src/core/downPayment.ts';
import { createClosing, createDownPayment, openProjects, planClosing, planDownPayment, projectsWithDownPayments, type Project } from '../src/lexware/downPayment.ts';
import { Logbook } from '../src/storage/logbook.ts';

test('Abschlag und Schlussrechnung erkennt der Code, andere Sätze nicht', () => {
  for (const text of ['Stell der Burg Zinne einen Abschlag über 2.000 €', 'Schreib eine Abschlagsrechnung an die Mühle', 'Berechne der Mühle 30 % Anzahlung', 'Kannst du der Mühle einen Abschlag stellen?']) assert.equal(meansDownPayment(text), 'downPayment', text);
  for (const text of ['Schreib die Schlussrechnung für die Burg', 'Mach die Schlussrechnung, alle bezahlten Abschläge abziehen']) assert.equal(meansDownPayment(text), 'closingInvoice', text);
  for (const text of ['Zeig mir die Abschlagsrechnung', 'Verschick die Abschlagsrechnung an die Burg', 'Hat die Burg den Abschlag bezahlt?', 'Mahn den Abschlag an', 'Schreib eine Rechnung an die Burg', 'Storniere die Schlussrechnung', 'Was ist eine Schlussrechnung?']) assert.equal(meansDownPayment(text), undefined, text);
});

test('liest Betrag, Prozentsatz und Netto oder Brutto', () => {
  assert.deepEqual(downPaymentIn('Abschlag über 2.000 € netto'), { cents: 200000, prices: 'net', free: false });
  assert.deepEqual(downPaymentIn('Abschlag 1.190 € brutto ohne Angebot'), { cents: 119000, prices: 'gross', free: true });
  assert.deepEqual(downPaymentIn('30 % Abschlag'), { percent: 30, free: false });
  assert.deepEqual(downPaymentIn('2.000 € plus 19 % MwSt'), { cents: 200000, free: false });
  for (const text of ['ein Abschlag', '100 € oder 200 € Abschlag', '10 % oder 20 % Abschlag']) assert.deepEqual(downPaymentIn(text), { free: false }, text);
});

/** Ein kleines Lexware: ein Angebot, seine Abschläge und das Formular dazu. */
interface Down { id: string; voucherStatus: string; gross: number }
let taxType = 'net', rates = [19], downs: Down[] = [], invoice: { claimed: number } | undefined, saves = 0, off = 0, stored = true;
const project: Project = { id: 'q1', type: 'quotation', number: 'AG-1', customer: 'Burg Zinne', grossCents: 595000 };
const related = () => [...downs.map(({ id }) => ({ id, voucherType: 'downpaymentinvoice' })), ...(invoice ? [{ id: 'i1', voucherNumber: 'RE-9', voucherType: 'invoice' }] : [])];
const api = { get: async <T>(path: string): Promise<T> => {
  const down = downs.find((d) => path === `/down-payment-invoices/${d.id}`);
  const found = path === '/quotations/q1' ? {
    voucherStatus: 'open', voucherNumber: 'AG-1', address: { contactId: 'k1', name: 'Burg Zinne' }, taxConditions: { taxType }, relatedVouchers: related(),
    lineItems: rates.map((r) => ({ type: 'custom', name: 'Zugbrücke', quantity: 1, lineItemAmount: 5000, unitPrice: { taxRatePercentage: r } })), totalPrice: { currency: 'EUR', totalNetAmount: 5000, totalGrossAmount: 5950 },
  } : down ? { voucherStatus: down.voucherStatus, voucherNumber: `RE-${down.id}`, totalPrice: { totalGrossAmount: down.gross / 100 }, relatedVouchers: [{ id: 'q1', voucherType: 'quotation' }] }
    : path === '/invoices/i1' ? { voucherStatus: 'draft', closingInvoice: true, claimedGrossAmount: invoice!.claimed / 100 }
      : path === '/contacts/k1' ? { roles: { customer: { number: 10009 } } } : path === '/profile' ? { taxType: 'net' }
        : path.startsWith('/contacts?') ? { content: [{ id: 'k1', archived: false, company: { name: 'Burg Zinne' }, addresses: { billing: [{ countryCode: 'DE' }] }, roles: { customer: { number: 10009 } } }], last: true }
          : path.startsWith('/voucherlist?voucherType=downpaymentinvoice') ? { content: downs.map(({ id }) => ({ id, contactId: 'k1' })) } : undefined;
  if (!found) throw new Error(`Unerwartet: ${path}`);
  return structuredClone(found) as T;
} };

test('rechnet den Abschlag wie das Angebot, auch bei Prozent und umgekehrter Angabe', async () => {
  const totals = async (wish: object) => (await planDownPayment(api, { free: false, ...wish }, { project }, '2026-12-25')).totals;
  assert.deepEqual(await totals({ cents: 200000 }), { netCents: 200000, taxCents: 38000, grossCents: 238000 });
  assert.deepEqual(await totals({ percent: 40 }), { netCents: 200000, taxCents: 38000, grossCents: 238000 });
  assert.deepEqual(await totals({ cents: 238000, prices: 'gross' }), { netCents: 200000, taxCents: 38000, grossCents: 238000 });
  taxType = 'gross';
  assert.deepEqual(await totals({ cents: 200000, prices: 'net' }), { netCents: 200000, taxCents: 38000, grossCents: 238000 });
  taxType = 'net';
});

test('lehnt ab, was Lexware nicht kann oder was nicht passt', async () => {
  const refuses = (why: RegExp, cents = 100000) => assert.rejects(planDownPayment(api, { cents, free: false }, { project }, '2026-12-25'), why);
  await refuses(/mehr als die/, 600000);
  rates = [19, 7]; await refuses(/mehrere Steuersätze/); rates = [19];
  taxType = 'constructionService13b'; await refuses(/eigene Steuerregeln/); taxType = 'net';
  await assert.rejects(planClosing(api, project), /keinen Abschlag/);
  downs = [{ id: 'd1', voucherStatus: 'draft', gross: 238000 }, { id: 'd2', voucherStatus: 'open', gross: 1000 }, { id: 'd3', voucherStatus: 'voided', gross: 5000 }];
  await assert.rejects(planClosing(api, project), /RE-d1.*noch ein Entwurf.*RE-d2.*noch nicht ganz bezahlt/);
  const entry = (id: string, type: string) => ({ id, type, status: 'open', number: id, name: 'Burg Zinne', grossCents: 595000, created: '2026-12-01' }) as never;
  assert.deepEqual((await projectsWithDownPayments(api, [entry('d1', 'downpaymentinvoice'), entry('d2', 'downpaymentinvoice')])).map((p) => p.number), ['AG-1']);
  assert.equal((await openProjects(api, [entry('q1', 'quotation')])).length, 1);
  invoice = { claimed: 0 };
  assert.deepEqual([await openProjects(api, [entry('q1', 'quotation')]), await projectsWithDownPayments(api, [entry('d1', 'downpaymentinvoice')])], [[], []]);
  await refuses(/schon die Rechnung RE-9/);
  invoice = undefined; downs = [];
});

let browser: OpenBrowser, dir: string, page: Page;
/** Wie das Formular in Lexware: Beträge rechnet es erst nach dem Verlassen des Feldes aus. */
const form = (type: string, free: boolean) => `<!doctype html><meta charset="utf-8"><h1>Rechnung erstellen</h1><input name="address.name"><div role="listbox"></div><input name="customerNo" value="${free ? '' : '10009'}">
${type === 'Invoice' ? `<p>Gesamtbetrag</p><p>5.950,00 €</p><p>Forderungsbetrag</p><p>${((595000 - downs.reduce((s, d) => s + d.gross, 0) + off) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €</p>` : '<input name="netPrice"><p>Gesamtbetrag</p><p id="sum">0,00 €</p>'}<button id="save">Zwischenspeichern</button><script>
const el = (s) => document.querySelector(s); let gross = 0;
el('[name="address.name"]').oninput = (e) => { el('[role=listbox]').innerHTML = e.target.value === 'Burg Zinne' ? '<div role="option">Burg Zinne<br>Weg 1 - 10008</div><div role="option">Burg Zinne<br>Burgweg 1 - 10009</div>' : ''; for (const o of document.querySelectorAll('[role=option]')) o.onclick = () => { el('[name=customerNo]').value = o.textContent.slice(-5); }; };
if (el('[name=netPrice]')) el('[name=netPrice]').onchange = (e) => { gross = Math.round(Number(e.target.value.replace(',', '.')) * 119) + ${off}; el('#sum').textContent = (gross / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 }) + ' €'; };
el('#save').onclick = () => fetch('/save', { method: 'POST', body: String(gross) });
</script>`;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', async (route) => {
    const request = route.request();
    if (new URL(request.url()).pathname === '/save') {
      saves++;
      if (stored) { if (closing) invoice = { claimed: 595000 - downs.reduce((s, d) => s + d.gross, 0) }; else downs.push({ id: `d${downs.length + 1}`, voucherStatus: 'draft', gross: Number(request.postData()) }); }
      return route.fulfill({ body: '' });
    }
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: form(closing ? 'Invoice' : 'DownPaymentInvoice', free) });
  });
});
after(async () => {
  await browser?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
// Was hinter dem „#“ steht, kommt beim Server nicht an. Deshalb sagt der Test, welches Formular er meint.
let closing = false, free = false;
const order = { trigger: { kind: 'user', device: 'desktop' }, today: '2026-12-25', waitMs: 1500 } as const;

test('legt den Abschlag an, mit und ohne Angebot, und danach die Schlussrechnung', async () => {
  const logbook = new Logbook(':memory:'), plan = await planDownPayment(api, { cents: 200000, free: false }, { project }, order.today);
  assert.deepEqual(await createDownPayment(page, api, logbook, plan, order), { outcome: 'done', detail: '' });
  // Seit der Frage hängt schon ein Abschlag daran.
  await assert.rejects(createDownPayment(page, api, logbook, plan, order), /etwas geändert/);
  free = true;
  const alone = await planDownPayment(api, { cents: 10000, free: true }, { customer: 'Burg Zinne' }, order.today);
  assert.equal((await createDownPayment(page, api, logbook, alone, order)).outcome, 'done');
  [downs, closing] = [[{ ...downs[0]!, voucherStatus: 'paid' }], true];
  const last = await planClosing(api, project);
  assert.deepEqual([last.claimCents, last.deducted], [357000, [{ number: 'RE-d1', grossCents: 238000 }]]);
  assert.equal((await createClosing(page, api, logbook, last, order)).outcome, 'done');
  [closing, free, invoice, downs] = [false, false, undefined, []];
});

test('rechnet Lexware anders, wird nichts gespeichert, und Unklares sperrt den zweiten Versuch', async () => {
  const logbook = new Logbook(':memory:'), plan = await planDownPayment(api, { cents: 200000, free: false }, { project }, order.today), was = saves;
  stored = false;
  assert.match((await createDownPayment(page, api, logbook, plan, order)).detail, /bisher nicht zu sehen/);
  await assert.rejects(createDownPayment(page, api, logbook, plan, order), /blieb offen/);
  assert.equal(saves, was + 1);
  [stored, off] = [true, 1];
  await assert.rejects(createDownPayment(page, api, new Logbook(':memory:'), plan, order), /Lexware kommt auf 2\.380,01.€ statt auf 2\.380,00.€\. Gespeichert ist nichts/);
  assert.equal(saves, was + 1);
  off = 0;
});
