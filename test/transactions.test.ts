import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { assignTransaction, checkAccount, readTransactions } from '../src/lexware/transactions.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { Logbook } from '../src/storage/logbook.ts';

interface Line { id: string; date: string; name: string; purpose: string; amount: string; assignment?: string }
interface Fake { lines: Line[]; vouchers: { id: string; number: string; cents: number; status?: string; invoiceCents?: number }[]; signedOut?: boolean; status?: number; ignoreClick?: boolean; perPage?: number }

let browser: OpenBrowser, dir: string, page: Page, fake: Fake, clicks: number;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  // Nachgebaute Seiten: gleiche Merkmale wie in Lexware, erfundene Daten. Keine Anfrage verlässt den Rechner.
  await browser.context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/zuordnen') {
      clicks++;
      if (!fake.ignoreClick) for (const n of url.searchParams.getAll('nr')) fake.vouchers.find((v) => v.number === n)!.status = 'paid';
      return route.fulfill({ body: '' });
    }
    const body = fake.signedOut ? '<input name="password">' : url.pathname === '/dashboard/' ? '<h1>Elektro Ritterberg</h1>' : transactionsPage(fake);
    return route.fulfill({ status: fake.status ?? 200, contentType: 'text/html; charset=utf-8', body });
  });
  page = browser.context.pages()[0]!;
});
after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });

function transactionsPage({ lines, vouchers, perPage = 50 }: Fake): string {
  const data = JSON.stringify({ lines, perPage, vouchers: vouchers.map((v) => ({ ...v, amount: [v.cents, ...(v.invoiceCents ? [v.invoiceCents] : [])].map((c) => `<h4>${(c / 100).toFixed(2).replace('.', ',')}\u00a0€</h4>`).join('') })) });
  return `<h1>Finanzen</h1><div role="grid"><div class="MuiDataGrid-virtualScroller" style="height:200px;overflow:auto"><div id="all"></div></div></div><p id="count"></p><button aria-label="Zur nächsten Seite">›</button><div id="d"></div>
<script>const {lines, vouchers, perPage} = ${data}; let start = 0; const box = document.querySelector('.MuiDataGrid-virtualScroller'), all = document.querySelector('#all');
const draw = () => { const part = lines.slice(start, start + perPage), first = Math.floor(box.scrollTop / 40);
  document.querySelector('#count').textContent = part.length ? (start + 1) + '–' + (start + part.length) + ' von ' + lines.length : '0–0 von 0';
  all.style = 'height:' + part.length * 40 + 'px;position:relative';
  all.innerHTML = part.map((l, i) => i < first || i > first + 7 ? '' : '<div role="row" style="position:absolute;top:' + i * 40 + 'px" data-id="' + l.id + '"><div data-field="account"><div aria-label="Übungskonto"></div></div><div data-field="recipientOrSenderName"><p>' + l.name + '</p><div><p>' + l.date + '</p><p>' + l.purpose + '</p></div></div><div data-field="amount"><h4>' + l.amount + '</h4></div><div data-field="assignment">' + (l.assignment ?? '<p onclick="show(\\'' + l.id + '\\')">Manuell zuordnen</p>') + '</div></div>').join(''); };
box.onscroll = draw; document.querySelector('[aria-label^=Zur]').onclick = () => { start += perPage; box.scrollTop = 0; draw(); }; draw();
const chosen = new Set(); const show = (id) => { const l = lines.find((x) => x.id === id); chosen.clear(); const cents = (t) => Number(t.replace(/[^\\d]/g, ''));
  document.querySelector('#d').innerHTML = '<div role="dialog"><h2>Umsatz zuordnen</h2><button aria-label="Schließen" onclick="document.querySelector(\\'#d\\').innerHTML=\\'\\'">x</button><h4>' + l.name + '</h4><h4>' + l.amount + '</h4><p>' + l.date + '</p><input placeholder="Erfasste Belege"><table><tbody></tbody></table><p id="s"></p><button id="go">Zuordnen</button></div>';
  const list = (q) => { document.querySelector('tbody').innerHTML = vouchers.filter((v) => v.number.startsWith(q)).map((v) => '<tr><td><input type="checkbox" value="' + v.number + '"><div data-testid="vouchers-number"><p>' + v.number + '</p></div><div data-testid="vouchers-amount">' + v.amount + '</div></td></tr>').join('');
    document.querySelectorAll('[type=checkbox]').forEach((c) => c.onchange = () => { chosen.add(c.value); const sum = vouchers.filter((v) => chosen.has(v.number)).reduce((s, v) => s + v.cents, 0), left = Math.abs(cents(l.amount) - sum);
      document.querySelector('#s').textContent = chosen.size + (chosen.size === 1 ? ' gewählter Beleg ' : ' gewählte Belege ') + 'Noch offen: ' + (left / 100).toFixed(2).replace('.', ',') + ' €'; }); };
  list(''); document.querySelector('[placeholder]').oninput = (e) => setTimeout(() => list(e.target.value), 100);
  document.querySelector('#go').onclick = () => fetch('/zuordnen?' + [...chosen].map((n) => 'nr=' + n).join('&')); };
</script>`;
}

const api = { get: async <T>(path: string) => {
  if (path === '/posting-categories') return [] as T;
  const v = fake.vouchers.find((x) => path.endsWith(`/${x.id}`))!;
  if (path.startsWith('/payments/')) return { openAmount: v.cents / 100 } as T;
  if (v.invoiceCents) {
    if (path.startsWith('/vouchers/')) throw new LexwareError('nicht gefunden', 404);
    return { voucherStatus: v.status ?? 'open', voucherNumber: v.number, address: { name: 'Burgbau' }, totalPrice: { totalGrossAmount: v.invoiceCents / 100 } } as T;
  }
  return { type: 'purchaseinvoice', voucherStatus: v.status ?? 'overdue', voucherNumber: v.number, contactName: 'Turmfunk', totalGrossAmount: v.cents / 100, voucherItems: [] } as T;
} };
const line = (id: string, amount: string, more: Partial<Line> = {}): Line => ({ id, date: '12.10.2026', name: 'Turmfunk', purpose: 'Danke', amount: `${amount}\u00a0€`, ...more });
const set = (f: Fake) => { fake = f; clicks = 0; };
const user = { kind: 'user', device: 'desktop' } as const;

test('liest alle Umsätze, auch lange Listen über mehrere Seiten, mit ihrem Stand', async () => {
  set({ vouchers: [], perPage: 50, lines: [
    line('a', '-1.234,56'), line('b', '71,40', { assignment: '<p>1 Zuordnung</p>' }), line('c', '-7,90', { assignment: '<h4>Nebenkosten</h4><button aria-label="Vorschlag annehmen"></button>' }),
    ...Array.from({ length: 60 }, (_, i) => line(`n${i}`, '-1,00')),
  ] });
  const read = await readTransactions(page);
  assert.equal(read.length, 63);
  assert.deepEqual(read[0], { id: 'a', account: 'Übungskonto', state: 'open', date: '2026-10-12', name: 'Turmfunk', purpose: 'Danke', cents: -123456 });
  assert.deepEqual(read.slice(1, 3).map((t) => [t.state, t.cents]), [['assigned', 7140], ['suggested', -790]]);
  set({ vouchers: [], lines: [] });
  assert.deepEqual(await readTransactions(page), []);
});

test('hält an: abgemeldet, abgelehnt, unbekannte Seite, falsches Konto', async () => {
  set({ vouchers: [], lines: [], signedOut: true });
  await assert.rejects(readTransactions(page), /nicht angemeldet/);
  set({ vouchers: [], lines: [], status: 403 });
  await assert.rejects(readTransactions(page), /abgelehnt \(403\)/);
  set({ vouchers: [], lines: [line('a', '-1,00', { assignment: '<p>Etwas Neues</p>' })] });
  await assert.rejects(readTransactions(page), /anders aus als erwartet/);
  await checkAccount(page, 'Elektro Ritterberg');
  await assert.rejects(checkAccount(page, 'Andere Firma'), /anderes Lexware-Konto/);
});

test('eine Zahlung für zwei Belege: genaue Nummern, erst rechnen, dann klicken, dann zurücklesen', async () => {
  // Der Umsatz steht so weit unten, dass die Seite ihn erst beim Blättern und Rollen zeichnet.
  set({ perPage: 30, lines: [...Array.from({ length: 50 }, (_, i) => line(`n${i}`, '-1,00')), line('a', '-79,80')], vouchers: [{ id: '1', number: 'T-1', cents: 3990 }, { id: '10', number: 'T-10', cents: 3990 }] });
  const logbook = new Logbook(':memory:');
  const transaction = (await readTransactions(page)).at(-1);
  assert.deepEqual(await assignTransaction(page, api, logbook, { transaction: transaction!, voucherIds: ['1', '10'], trigger: user, reason: 'Passt.' }), { outcome: 'done', detail: '' });
  assert.deepEqual(logbook.list().map((e) => [e.voucherId, e.before.status, e.after.status, e.outcome]), [['1', 'open', 'paid', 'done'], ['10', 'open', 'paid', 'done']]);
  assert.match(logbook.list()[0]!.reason, /Zahlung vom 12\.10\.2026 über -79,80 €/);
  await assert.rejects(assignTransaction(page, api, logbook, { transaction: transaction!, voucherIds: ['1'], trigger: user, reason: '' }), /Status paid/);
  assert.equal(clicks, 1);
  logbook.close();
});

test('Zahlungseingang für den offenen Rest einer in Lexware geschriebenen Rechnung', async () => {
  set({ lines: [line('a', '71,40')], vouchers: [{ id: 'r', number: 'RE-3', cents: 7140, invoiceCents: 11900 }] });
  const logbook = new Logbook(':memory:');
  const [transaction] = await readTransactions(page);
  assert.equal((await assignTransaction(page, api, logbook, { transaction: transaction!, voucherIds: ['r'], trigger: user, reason: '' })).outcome, 'done');
  assert.equal(logbook.list()[0]!.subject, 'Burgbau, Nr. RE-3, 71,40 €');
  logbook.close();
});

test('klickt nicht, wenn etwas nicht passt, und merkt sich Unklares', async () => {
  set({ lines: [line('a', '-39,90')], vouchers: [{ id: '1', number: 'T-1', cents: 3990 }, { id: 'x', number: 'T-1', cents: 3990 }, { id: '2', number: 'T-2', cents: 100 }, { id: '3', number: 'T-3', cents: 3990 }] });
  const logbook = new Logbook(':memory:');
  const [transaction] = await readTransactions(page);
  const go = (ids: string[], t = transaction!) => assignTransaction(page, api, logbook, { transaction: t, voucherIds: ids, trigger: user, reason: '', waitMs: 0 });
  await assert.rejects(go(['2']), /nicht genau den Betrag/);
  await assert.rejects(go(['1']), /mehrfach/);
  await assert.rejects(go(['3'], { ...transaction!, name: 'Ganz Anders' }), /nicht mehr so da/);
  await assert.rejects(go(['3'], { ...transaction!, state: 'suggested' }), /schlägt selbst etwas vor/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  fake.ignoreClick = true;
  assert.equal((await go(['3'])).outcome, 'unclear');
  await assert.rejects(go(['3']), /unklarem Ergebnis/);
  assert.equal(clicks, 1);
  logbook.close();
});
