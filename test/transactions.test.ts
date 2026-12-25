import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { feeAccount } from '../src/core/withoutReceipt.ts';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { assignCategory, assignTransaction, checkAccount, enterCash, importTransactions, NotSignedIn, openLexware, readAssignments, readCash, readCounter, readTransactions, releaseTransaction, resolveMovements, type Transaction } from '../src/lexware/transactions.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { Logbook, type LogEntry } from '../src/storage/logbook.ts';

interface Line { id: string; date: string; name: string; purpose: string; amount: string; assignment?: string }
interface Fake { /** Was auf dem Dashboard als Name des Betriebs steht. */ company?: string; /** Vorgemerkte Umsätze eines Lexware Geschäftskontos stehen in einer eigenen Tabelle darüber. */ reserved?: boolean; /** Kennt Lexware zur Differenz nur eine Möglichkeit, bucht es ohne Nachfrage. */ single?: boolean; lines: Line[]; vouchers: { id: string; number: string; cents: number; status?: string; invoiceCents?: number; /** So oft lädt die Seite noch, bevor die Suche den Beleg kennt. */ lateFor?: number }[]; signedOut?: boolean; status?: number; ignoreClick?: boolean; /** So oft lädt die Seite noch, bevor eine Zuordnung zu sehen ist. */ slow?: number; soon?: () => void; perPage?: number; cash?: { date: string; name: string; note: string; amount: string }[] }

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
    if (url.pathname === '/loesen') {
      clicks++;
      if (!fake.ignoreClick) fake.soon = () => { delete fake.lines.find((l) => l.id === url.searchParams.get('id'))!.assignment; };
      return route.fulfill({ body: '' });
    }
    if (url.pathname === '/neu') {
      clicks++;
      const row = JSON.parse(url.searchParams.get('zeile')!);
      if (!fake.ignoreClick) for (const r of row.rows ?? []) fake.lines.push(line(`i${fake.lines.length}`, r[3], { date: r[0], name: r[1], purpose: r[2] }));
      if (!fake.ignoreClick && row.privat) fake.soon = () => { fake.lines.find((l) => l.id === row.privat)!.assignment = !row.left ? '<p>1 Zuordnung</p>' : partly(row.privat, row.left); };
      if (!fake.ignoreClick && row.cash) fake.cash!.push(row.cash);
      return route.fulfill({ body: '' });
    }
    if (fake.soon && (fake.slow ?? 0) <= 0) { fake.soon(); delete fake.soon; } else if (fake.soon) fake.slow!--;
    const body = fake.signedOut ? '<input name="password">' : url.pathname.startsWith('/sign-in') ? '<h2>Anmeldung in zwei Schritten</h2>' : url.pathname === '/dashboard/' ? `<h1><span style="display:inline-flex">${fake.company ?? 'Elektro Ritterberg'}<span>Zoe Zinne</span></span></h1>` : url.pathname.endsWith('/accounts') ? accountsPage() : url.pathname.startsWith('/cashboxes') ? cashPage(fake.cash ?? []) : transactionsPage(fake);
    return route.fulfill({ status: fake.status ?? 200, contentType: 'text/html; charset=utf-8', body });
  });
  page = browser.context.pages()[0]!;
});
after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });

function transactionsPage({ lines, vouchers: all, perPage = 50, reserved, single = false }: Fake): string {
  const vouchers = all.filter((v) => !v.lateFor || v.lateFor-- <= 0);
  const data = JSON.stringify({ lines, perPage, vouchers: vouchers.map((v) => ({ ...v, amount: [v.cents, ...(v.invoiceCents ? [v.invoiceCents] : [])].map((c) => `<h4>${(c / 100).toFixed(2).replace('.', ',')}\u00a0€</h4>`).join('') })) });
  return `<h1>Finanzen</h1>${reserved ? '<div role="grid"><div class="MuiDataGrid-virtualScroller"><div role="row" data-id="v1"><div data-field="assignment">vorgemerkt</div></div></div></div>' : ''}<div role="grid"><div class="MuiDataGrid-virtualScroller" style="height:200px;overflow:auto"><div id="all"></div></div></div><p id="count"></p><button aria-label="Zur nächsten Seite">›</button><div id="d"></div>
<script>const {lines, vouchers, perPage} = ${data}; let start = 0; const box = [...document.querySelectorAll('.MuiDataGrid-virtualScroller')].at(-1), all = document.querySelector('#all');
const draw = () => { const part = lines.slice(start, start + perPage), first = Math.floor(box.scrollTop / 40);
  document.querySelector('#count').textContent = part.length ? (start + 1) + '–' + (start + part.length) + ' von ' + lines.length : '0–0 von 0';
  all.style = 'height:' + part.length * 40 + 'px;position:relative';
  all.innerHTML = part.map((l, i) => i < first || i > first + 7 ? '' : '<div role="row" style="position:absolute;top:' + i * 40 + 'px" data-id="' + l.id + '"><div data-field="account"><div aria-label="Übungskonto"></div></div><div data-field="recipientOrSenderName"><p>' + l.name + '</p><div><p>' + l.date + '</p><p>' + l.purpose + '</p></div></div><div data-field="amount"><h4>' + l.amount + '</h4></div><div data-field="assignment">' + (l.assignment ?? '<p onclick="show(\\'' + l.id + '\\')">Manuell zuordnen</p>') + '</div></div>').join(''); };
box.onscroll = draw; document.querySelector('[aria-label^=Zur]').onclick = () => { start += perPage; box.scrollTop = 0; draw(); }; draw();
const pickTax = () => { options.innerHTML = '<div role="option">19%</div><div role="option" onclick="tax.value=0;options.innerHTML=String()">Keine</div>'; };
let gap = false; const again = (id, open) => { document.querySelector('#d').innerHTML = '<div role="dialog"><button onclick="show(\\'' + id + '\\',' + open + ')">Weitere Zuordnung</button></div>'; };
const chosen = new Set(); const show = (id, open) => { const l = lines.find((x) => x.id === id); chosen.clear(); const rest = open ?? Number(l.amount.replace(/[^\\d]/g, '')); const cents = (t) => Number(t.replace(/[^\\d]/g, ''));
  document.querySelector('#d').innerHTML = '<div role="dialog"><h2>Umsatz zuordnen</h2><button aria-label="Schließen" onclick="document.querySelector(\\'#d\\').innerHTML=\\'\\'">x</button><h4>' + l.name + '</h4><h4>' + l.amount + '</h4><p>' + l.date + '</p><button role="tab">Beleg wählen</button><button role="tab" onclick="k.hidden=false">Kategorie wählen</button><div id="k" hidden><input id="konto" role="combobox" aria-label="Konto"><div id="options"></div><div><div role="combobox" onclick="pickTax()">Steuer</div><input id="tax" data-testid="taxRate-select"></div><input name="voucherAmount" value="' + (rest / 100).toFixed(2).replace('.', ',') + '"></div><input placeholder="Erfasste Belege"><table><tbody></tbody></table><p id="s"></p><p id="why"></p><button id="go">Zuordnen</button></div>';
  const list = (q) => { document.querySelector('tbody').innerHTML = vouchers.filter((v) => v.number.startsWith(q)).map((v) => '<tr><td><input type="checkbox" value="' + v.number + '"><div data-testid="vouchers-number"><p>' + v.number + '</p></div><div data-testid="vouchers-amount">' + v.amount + '</div></td></tr>').join('');
    document.querySelectorAll('[type=checkbox]').forEach((c) => c.onchange = () => { chosen.add(c.value); const sum = vouchers.filter((v) => chosen.has(v.number)).reduce((s, v) => s + v.cents, 0), left = Math.abs(rest - sum);
      document.querySelector('#s').textContent = chosen.size + (chosen.size === 1 ? ' gewählter Beleg ' : ' gewählte Belege ') + (sum > rest ? (l.amount.startsWith('-') ? 'Zu wenig gezahlt: ' : 'Zu wenig erhalten: ') : 'Noch offen: ') + (left / 100).toFixed(2).replace('.', ',') + ' €'; gap = !${single} && sum > rest; }); };
  list(''); document.querySelector('[placeholder]').oninput = (e) => setTimeout(() => list(e.target.value), 100);
  konto.oninput = () => { options.innerHTML = [['Privatentnahmen allgemein (2100)', 0], ['Privatentnahmen allgemein (TH), FK (2500)', 0], ['Porto (6800)', 19], ['Nebenkosten des Geldverkehrs (6855)', 19]].filter(([n]) => n.startsWith(konto.value)).map(([n, t]) => '<div role="option" onclick="konto.value=\\'' + n + '\\';tax.value=' + t + ';options.innerHTML=\\'\\'">' + n + '<br>' + n.replace(/ \\(\\d+\\)$/, '') + '</div>').join(''); };
  document.querySelector('#go').onclick = () => gap && !document.querySelector('[value=CASH_DISCOUNT]:checked') ? why.innerHTML = 'Differenz festgestellt<input type="radio" value="CASH_DISCOUNT"><input type="radio" value="NONE">' : konto.value ? fetch('/neu?zeile=' + encodeURIComponent(JSON.stringify({ privat: id, left: rest - cents(document.querySelector('[name=voucherAmount]').value) }))).then(() => { document.querySelector('#d').innerHTML = ''; }) : fetch('/zuordnen?' + [...chosen].map((n) => 'nr=' + n).join('&')); };
</script>`;
}

const accountsPage = () => `<h1>Finanzen</h1><table><tr><td><h4>Übungskonto</h4></td><td>Nicht verbunden</td><td><button aria-label="Mehr" onclick="menu.hidden=false">…</button></td></tr><tr><td><h4>Echtes Konto</h4></td><td>Verbunden</td><td><button aria-label="Mehr">…</button></td></tr></table>
<div role="menu" id="menu" hidden><div role="menuitem" onclick="dlg.hidden=false">Umsätze importieren</div></div>
<div role="dialog" id="dlg" hidden><h2>Übungskonto</h2><button aria-label="Schließen" onclick="dlg.hidden=true">x</button><input type="file" onchange="file.textContent=this.files[0].name"><p id="file"></p><button onclick="next()">weiter</button><div id="step"></div></div>
<script>let rows; async function next() { const text = await document.querySelector('[type=file]').files[0].text(); rows = text.trim().split('\\r\\n').map((r) => r.slice(1, -1).split('";"'));
  step.innerHTML = '<p>' + rows.length + ' Umsätze in CSV-Datei erkannt.</p><input type="checkbox" role="switch" checked><table><thead><tr>' + rows[0].map((h, i) => '<th><input placeholder="Nicht importieren" value="' + (i === 3 ? '' : h) + '" oninput="offer(this)"></th>').join('') + '</tr></thead></table><div id="options"></div><button onclick="done()">Umsätze importieren</button>'; }
function offer(field) { options.innerHTML = '<div role="option">' + field.value + '</div>'; }
async function done() { if (document.querySelector('[role=switch]').checked) return; await fetch('/neu?zeile=' + encodeURIComponent(JSON.stringify({ rows: rows.slice(1) }))); step.innerHTML = 'Fertig'; }</script>`;

const cashPage = (rows: NonNullable<Fake['cash']>) => `<h1>Kassenbuch</h1><div><h2>Aktueller Bestand</h2><h2>100,00\u00a0€</h2></div><button onclick="dlg.hidden=false">Buchung erfassen</button><p>${rows.length ? `1–${rows.length} von ${rows.length}` : 'Es wurden keine Buchungen gefunden.'}</p>
${rows.map((r, i) => `<div role="row" data-id="k${i}"><div data-field="voucherDate"><p>${r.date}</p></div><div data-field="note"><p>${r.note}</p></div><div data-field="postingCategoryId"><p>${r.name}</p><p>0%</p></div><div data-field="totalGrossAmount"><p>${r.amount}</p></div></div>`).join('')}
<div role="dialog" id="dlg" hidden><button aria-label="Schließen" onclick="dlg.hidden=true">x</button><button role="tab">Mit Beleg</button><button role="tab">Mit Kategorien</button>
<label><input type="radio" name="k" checked onchange="go.textContent='Einnahme erfassen'">Einnahme</label><label><input type="radio" name="k" onchange="go.textContent='Ausgabe erfassen'">Ausgabe</label>
${['Tag', 'Monat', 'Jahr'].map((n) => `<input class="part" role="spinbutton" aria-label="${n}" onfocus="this.value=''" oninput="day.value=[...document.querySelectorAll('.part')].map((e) => e.value).join('.')">`).join('')}<input id="day" aria-hidden="true">
<input id="search" placeholder="Nach Beleg suchen..."><table><tbody>${fake.vouchers.map((v) => `<tr><td><input type="radio" name="v" value="${v.number}"><p>${v.number}</p><div data-testid="vouchers-amount"><div>${(v.cents / 100).toFixed(2).replace('.', ',')}\u00a0€</div></div></td></tr>`).join('')}</tbody></table>
<input id="konto" role="combobox" aria-label="Konto" oninput="offer()"><div id="options"></div><input id="tax" data-testid="cashBoxVoucherItems.0.taxRate-select"><input id="sum" name="cashBoxVoucherItems.0.amount"><textarea id="note" placeholder="Notiz eingeben..."></textarea><button id="go" onclick="save()">Einnahme erfassen</button></div>
<script>function offer() { options.innerHTML = [['Privateinlagen (2180)', 0], ['Privateinlagen (TH), FK (2580)', 0], ['Porto (6800)', 19]].filter(([n]) => n.startsWith(konto.value)).map(([n, t]) => '<div role="option" onclick="konto.value=\\'' + n + '\\';tax.value=' + t + ';options.innerHTML=\\'\\'">' + n + '<br>' + n.replace(/ \\(.*/, '') + '</div>').join(''); }
async function save() { const v = document.querySelector('[name=v]:checked');
  if (v) await fetch('/zuordnen?nr=' + v.value); else await fetch('/neu?zeile=' + encodeURIComponent(JSON.stringify({ cash: { date: day.value, name: konto.value, note: note.value, amount: (go.textContent.startsWith('Aus') ? '-' : '') + sum.value + ' €' } }))); dlg.hidden = true; }</script>`;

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
/** So zeigt Lexware einen Umsatz, von dem noch etwas offen ist. */
/** Ein ganz zugeordneter Umsatz: Unter der Maus führt er zu den Details. Das Fenster lädt die Zuordnungen nach. */
const linked = (id: string, parts: string[][], { locked = false, final = false, date = '12.10.2026', amount = '-79,80\u00a0€' } = {}) => {
  const list = parts.map((p) => p.map((t) => `<p>${t}</p>`).join('')).join('');
  const inside = `<h2>Zuordnung</h2><button aria-label="Schließen" onclick="this.parentElement.remove()">x</button><h4>Turmfunk</h4><h4>${amount}</h4><p>Buchungsdatum</p><p>${date}</p><h4>${count(parts.length)}</h4><button ${locked ? 'disabled' : ''} onclick="${final ? `document.body.insertAdjacentHTML('beforeend', '<div role=dialog><h2>Festgeschriebene Zuordnung stornieren?</h2><textarea></textarea><button onclick=this.parentElement.remove()>Abbrechen</button><button onclick=fetch(&quot;/loesen?id=${id}&quot;)>Stornieren</button></div>')` : `fetch('/loesen?id=${id}').then(() => this.parentElement.remove())`}">Zuordnungen auflösen</button><div class="late"></div><p>Bereits zugeordnet:</p><p>79,80\u00a0€</p><p>Vollständig abgeglichen</p>`;
  const attribute = (html: string) => html.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  return `<p data-inside="${attribute(inside)}" data-list="${attribute(list)}" onmouseenter="this.textContent='Mehr Details'" onmouseleave="this.textContent='${count(parts.length)}'" onclick="const d = document.querySelector('#d'), p = this.dataset; if (this.textContent === 'Mehr Details') { d.innerHTML = '<div role=dialog>' + p.inside + '</div>'; setTimeout(() => { d.querySelector('.late').innerHTML = p.list; }, 300); }">${count(parts.length)}</p>`;
};
const count = (n: number) => `${n} Zuordnung${n === 1 ? '' : 'en'}`;
const partly = (id: string, open: number) => `<div><p onclick="again('${id}',${open})">1 Zuordnung</p><p>noch offen -${(open / 100).toFixed(2).replace('.', ',')}\u00a0€</p></div>`;

test('ein Teil ist privat: erst den Teil buchen, dann den Rest mit seinem Beleg verknüpfen', async () => {
  set({ lines: [line('a', '-47,11')], vouchers: [{ id: 'v1', number: 'TANK-7', cents: 3211 }] });
  const logbook = new Logbook(':memory:');
  const split = (transaction: Transaction, cents: number) => assignCategory(page, logbook, { transaction, category: 'Privatentnahmen allgemein', cents, trigger: user, reason: '' });
  const [whole] = await readTransactions(page);
  for (const cents of [0, 1500, -4712]) await assert.rejects(split(whole!, cents), /größer als der offene Betrag/);
  assert.deepEqual(await split(whole!, -1500), { outcome: 'done', detail: '' });
  assert.match(showEntry(logbook.list()[0]!), /15,00.€ von -47,11.€/);
  const [rest] = await readTransactions(page);
  assert.deepEqual([rest!.state, rest!.cents, rest!.openCents], ['partial', -4711, -3211]);
  // Was vor der Aufteilung gelesen wurde, gilt nicht mehr.
  await assert.rejects(split(whole!, -1500), /nicht mehr so da/);
  await assert.rejects(assignTransaction(page, api, logbook, { transaction: rest!, voucherIds: ['v1'], discountCents: 10, trigger: user, reason: '' }), /Skonto/);
  assert.equal((await assignTransaction(page, api, logbook, { transaction: rest!, voucherIds: ['v1'], trigger: user, reason: '' })).outcome, 'done');
  assert.equal(clicks, 2);
  logbook.close();
});

const later = () => Date.now() + 11 * 60_000;

test('nach einem Absturz beim Aufteilen zählt der offene Rest', async () => {
  set({ lines: [line('a', '-47,11', { assignment: partly('a', 3211) }), line('b', '-47,11')], vouchers: [] });
  const logbook = new Logbook(':memory:');
  const split = (id: string) => logbook.intend({ transaction: { id, date: '2026-10-12', name: 'Turmfunk', purpose: 'Danke', cents: -4711 }, category: 'Privat', partCents: -1500, leftCents: -3211, subject: '', trigger: user, reason: '' });
  split('a'); split('b');
  assert.deepEqual((await resolveMovements(page, logbook)).map((r) => r.outcome), ['done', 'unclear'], 'kann noch auftauchen');
  assert.deepEqual((await resolveMovements(page, logbook, later())).map((r) => r.outcome), ['failed']);
  logbook.close();
});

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

test('der Zähler ist beim Neuzeichnen kurz leer oder weg: dann liest er ihn noch einmal', async () => {
  const seen = [() => '', () => { throw new Error('weg'); }, () => '1–25 von 1.204'];
  assert.deepEqual(await readCounter({ innerText: async () => seen.shift()!() }), { shown: '1–25 von 1.204', from: 1, to: 25, total: 1204 });
});

test('Umsätze über 0,00 € und vorgemerkte zählen nicht mit und stören das Lesen nicht', async () => {
  set({ lines: [line('a', '-1,00'), line('null', '0,00', { assignment: '<p>Ausblenden</p>' }), line('b', '-2,00')], vouchers: [], reserved: true });
  assert.deepEqual((await readTransactions(page)).map((t) => t.id), ['a', 'b']);
});

test('fehlt der Name des Betriebs oder zeigt Lexware eine Fehlerseite, sagt er genau das', async () => {
  set({ lines: [], vouchers: [], company: 'Firmenname bearbeiten' });
  await assert.rejects(checkAccount(page, 'Elektro Ritterberg'), /fehlt der Name/);
  set({ lines: [], vouchers: [], company: 'Ups! Da ist etwas schief gelaufen!' });
  await assert.rejects(checkAccount(page, 'Elektro Ritterberg'), /Fehlerseite/);
});

test('ein zweiter Anmeldeschritt heißt: nicht angemeldet', async () => {
  set({ lines: [], vouchers: [] });
  await assert.rejects(openLexware(page, '/sign-in/authenticate'), NotSignedIn);
});

test('ein leeres Kassenbuch ist kein Fehler', async () => {
  set({ lines: [], vouchers: [], cash: [] });
  assert.deepEqual(await readCash(page), []);
});

test('wartet, bis Lexware die Zuordnung einer frischen Zeile nachgeladen hat', async () => {
  const late = `<img src="x:" onerror="setTimeout(() => this.replaceWith(Object.assign(document.createElement('p'), { textContent: '1 Zuordnung' })), 400)">`;
  fake = { lines: [line('a', '-1,00', { assignment: late })], vouchers: [] };
  assert.deepEqual((await readTransactions(page)).map((t) => t.state), ['assigned']);
  fake = { lines: [line('a', '-1,00', { assignment: '<p>Mehr Details</p>' })], vouchers: [] };
  assert.deepEqual((await readTransactions(page)).map((t) => t.state), ['assigned']);
});

test('hält an: abgemeldet, abgelehnt, unbekannte Seite, falsches Konto', async () => {
  set({ vouchers: [], lines: [], signedOut: true });
  await assert.rejects(readTransactions(page), /nicht angemeldet/);
  set({ vouchers: [], lines: [], status: 403 });
  await assert.rejects(readTransactions(page), /abgelehnt \(403\)/);
  set({ vouchers: [], lines: [line('a', '-1,00', { assignment: '<p>Etwas Neues</p>' })] });
  await assert.rejects(readTransactions(page), /anders aus als erwartet/);
  await checkAccount(page, 'Elektro Ritterberg');
  for (const other of ['Andere Firma', 'Elektro', 'Zoe Zinne', 'Elektro Ritterberg Zoe Zinne']) await assert.rejects(checkAccount(page, other), /anderes Lexware-Konto/);
});

test('eine Zahlung für zwei Belege: genaue Nummern, erst rechnen, dann klicken, dann zurücklesen', async () => {
  // Der Umsatz steht so weit unten, dass die Seite ihn erst beim Blättern und Rollen zeichnet.
  set({ perPage: 30, lines: [...Array.from({ length: 50 }, (_, i) => line(`n${i}`, '-1,00')), line('a', '-79,80')], vouchers: [{ id: '1', number: 'T-1', cents: 3990 }, { id: '10', number: 'T-10', cents: 3990 }] });
  const logbook = new Logbook(':memory:');
  const transaction = (await readTransactions(page)).at(-1);
  assert.deepEqual(await assignTransaction(page, api, logbook, { transaction: transaction!, voucherIds: ['1', '10'], trigger: user, reason: 'Passt.' }), { outcome: 'done', detail: '' });
  assert.deepEqual((logbook.list() as LogEntry[]).map((e) => [e.voucherId, e.before.status, e.after.status, e.outcome]), [['1', 'open', 'paid', 'done'], ['10', 'open', 'paid', 'done']]);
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
  await assert.rejects(go(['2']), /nicht genau den gezahlten Betrag/);
  await assert.rejects(go(['1']), /mehrfach/);
  await assert.rejects(go(['3'], { ...transaction!, name: 'Ganz Anders' }), /nicht mehr so da/);
  await assert.rejects(go(['3'], { ...transaction!, state: 'assigned' }), /schon zugeordnet/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  fake.ignoreClick = true;
  assert.equal((await go(['3'])).outcome, 'unclear');
  await assert.rejects(go(['3']), /unklarem Ergebnis/);
  assert.equal(clicks, 1);
  logbook.close();
});

test('ein eben gebuchter Beleg fehlt noch in der Suche: neu laden und einmal klicken, sonst verständlich melden', async () => {
  set({ lines: [line('a', '-39,90')], vouchers: [{ id: '1', number: 'T-1', cents: 3990, lateFor: 2 }] });
  const logbook = new Logbook(':memory:');
  const [transaction] = await readTransactions(page);
  const go = (waitMs: number) => assignTransaction(page, api, logbook, { transaction: transaction!, voucherIds: ['1'], trigger: user, reason: 'Passt.', waitMs });
  assert.equal((await go(30_000)).outcome, 'done');
  assert.deepEqual([clicks, logbook.list().length], [1, 1]);
  set({ lines: [line('a', '-39,90')], vouchers: [{ id: '1', number: 'T-1', cents: 3990, lateFor: 9 }] });
  await assert.rejects(go(0), /T-1 in der Suche noch nicht/);
  assert.deepEqual([clicks, logbook.list().length], [0, 1]);
  logbook.close();
});

test('Vorschlag von Lexware: angenommen nur, wenn er denselben Beleg nennt', async () => {
  const suggested = (number: string, amount = '39,90', note = '') => {
    const dialog = `<div role="dialog"><h2>Umsatz zuordnen</h2><button aria-label="Schließen" onclick="d.innerHTML=''">x</button><h4>Turmfunk</h4><h4>-39,90 €</h4><p>12.10.2026</p><p>Vorschlag</p><h4>${amount} €</h4><p>${note}</p><p>BELEGNUMMER</p><p>${number}</p><button>ABLEHNEN</button><button onclick="fetch('/zuordnen?nr=${number}')">ANNEHMEN</button></div>`;
    return line('a', '-39,90', { assignment: `<h4 onclick="d.innerHTML=decodeURIComponent('${encodeURIComponent(dialog).replaceAll("'", '%27')}')">Turmfunk</h4><button aria-label="Vorschlag annehmen"></button>` });
  };
  const vouchers = [{ id: '1', number: 'T-1', cents: 3990 }, { id: '10', number: 'T-10', cents: 3990 }];
  const logbook = new Logbook(':memory:');
  const go = async (known?: Transaction) => assignTransaction(page, api, logbook, { transaction: known ?? (await readTransactions(page))[0]!, voucherIds: ['1'], trigger: user, reason: 'Passt.' });
  set({ lines: [suggested('T-10')], vouchers });
  await assert.rejects(go(), /etwas anderes vor/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  set({ lines: [suggested('T-1')], vouchers });
  // Der Vorschlag kam erst nach dem Lesen dazu.
  const read = { ...(await readTransactions(page))[0]!, state: 'open' as const };
  assert.equal((await go(read)).outcome, 'done');
  assert.equal(clicks, 1);

  const discounted = async (discountCents?: number) => assignTransaction(page, api, logbook, { transaction: (await readTransactions(page))[0]!, voucherIds: ['1'], ...(discountCents ? { discountCents } : {}), trigger: user, reason: 'Skonto.' });
  set({ lines: [suggested('T-1', '40,90', 'inkl. Skonto von 2,44%')], vouchers: [{ id: '1', number: 'T-1', cents: 4090 }] });
  await assert.rejects(discounted(), /nicht genau den gezahlten Betrag/);
  assert.equal((await discounted(100)).outcome, 'done');
  set({ lines: [suggested('T-1', '40,90')], vouchers: [{ id: '1', number: 'T-1', cents: 4090 }] });
  await assert.rejects(discounted(100), /anders mit Skonto/);
  logbook.close();
});

test('Skonto von Hand: Lexware fragt nach dem Grund, erst danach wird zugeordnet', async () => {
  const logbook = new Logbook(':memory:');
  const go = async (cents: number, discountCents: number) => {
    set({ lines: [line('a', '-195,00')], vouchers: [{ id: '1', number: 'T-1', cents }] });
    return assignTransaction(page, api, logbook, { transaction: (await readTransactions(page))[0]!, voucherIds: ['1'], discountCents, trigger: user, reason: 'Es fehlen 5,00 €, vermutlich Skonto.' });
  };
  await assert.rejects(go(25_000, 5500), /in üblicher Höhe/);
  await assert.rejects(go(20_000, 400), /nicht genau den gezahlten Betrag/);
  assert.equal(logbook.list().length, 0);
  assert.equal((await go(20_000, 500)).outcome, 'done');
  assert.equal(clicks, 1);
  assert.match(logbook.list()[0]!.reason, /vermutlich Skonto/);

  // Kennt Lexware nur eine Möglichkeit, bucht schon der erste Klick. Auch der steht im Logbuch.
  const income: typeof api = { get: async <T>(path: string) => { const found = await api.get<T>(path); return path.startsWith('/vouchers/') ? { ...found, type: 'salesinvoice' } : found; } };
  for (const [amount, reader] of [['-195,00', api], ['195,00', income]] as const) {
    set({ lines: [line('a', amount)], vouchers: [{ id: '1', number: 'T-1', cents: 20_000 }], single: true });
    const result = await assignTransaction(page, reader, logbook, { transaction: (await readTransactions(page))[0]!, voucherIds: ['1'], discountCents: 500, trigger: user, reason: 'Skonto.' });
    assert.deepEqual([result.outcome, clicks], ['done', 1]);
  }
  assert.equal(logbook.list().length, 3);
  logbook.close();
});

const typed = { date: '2026-12-15', name: 'Burgbank', purpose: 'Kontoführung', cents: -790 };

test('CSV-Import: Spalten und Vorzeichen richten, zurücklesen, nichts doppelt', async () => {
  set({ lines: [line('a', '-1,00')], vouchers: [] });
  const logbook = new Logbook(':memory:');
  const go = (account: string, lines = [typed, { ...typed, name: 'Kino', cents: 1850 }]) => importTransactions(page, logbook, { account, lines, trigger: user });
  await assert.rejects(go('Echtes Konto'), /selbst bei der Bank/);
  await assert.rejects(go('Fehlt', [typed]), /gibt es in Lexware nicht/);
  assert.equal(clicks, 0);
  assert.deepEqual(await go('Übungskonto'), { outcome: 'done', detail: '' });
  assert.deepEqual((await readTransactions(page)).slice(1).map((t) => [t.date, t.name, t.cents]), [['2026-12-15', 'Burgbank', -790], ['2026-12-15', 'Kino', 1850]]);
  await assert.rejects(go('Übungskonto', [typed]), /schon genauso in Lexware/);
  assert.equal(clicks, 1);
  assert.match(showEntry(logbook.list()[0]!), /2 Umsätze auf Übungskonto\n {2}15\.12\.2026 {2}Burgbank, Kontoführung {2}-7,90 €/);
  logbook.close();
});

test('Kasse: mit Kategorie, mit Beleg, und was sie ablehnt', async () => {
  set({ lines: [], cash: [], vouchers: [{ id: '1', number: 'T-1', cents: 3990 }] });
  const logbook = new Logbook(':memory:');
  const go = (cents: number, what: Parameters<typeof enterCash>[3]['for']) => enterCash(page, api, logbook, { date: '2026-12-15', cents, trigger: user, for: what, waitMs: 0 });
  assert.equal((await go(1000, { category: 'Privateinlagen', note: 'Wechselgeld' })).outcome, 'done');
  assert.deepEqual(fake.cash, [{ date: '15.12.2026', name: 'Privateinlagen (2180)', note: 'Wechselgeld', amount: '10,00 €' }]);
  assert.equal((await go(-3990, { voucherId: '1', reason: 'Passt.' })).outcome, 'done');
  assert.equal(clicks, 2);
  await assert.rejects(go(-10001, { category: 'Privateinlagen', note: '' }), /nur 100,00 €/);
  await assert.rejects(go(-100, { category: 'Porto', note: '' }), /braucht es einen Beleg/);
  await assert.rejects(go(-3990, { voucherId: '1', reason: '' }), /Status paid/);
  assert.equal(clicks, 2);
  logbook.close();
});

test('unklarer Kasseneintrag: hält alles Weitere auf und klärt sich beim nächsten Start', async () => {
  set({ lines: [], cash: [], vouchers: [], ignoreClick: true });
  const logbook = new Logbook(':memory:');
  const entry = { date: '2026-12-15', cents: 1000, trigger: user, for: { category: 'Privateinlagen', note: 'Wechselgeld' } };
  assert.equal((await enterCash(page, api, logbook, { ...entry, waitMs: 0 })).outcome, 'unclear');
  await assert.rejects(enterCash(page, api, logbook, entry), /unklarem Ergebnis/);
  fake.cash!.push({ date: '15.12.2026', name: 'Privateinlagen (2180)', note: 'Wechselgeld', amount: '10,00 €' });
  assert.deepEqual((await resolveMovements(page, logbook)).map((r) => r.outcome), ['done']);
  assert.equal(logbook.unresolvedMovements().length, 0);
  logbook.close();
});

test('zeigt Lexware die Zuordnung erst nach einer Weile, sieht er so lange nach', async () => {
  set({ vouchers: [], lines: [line('a', '-18,50')], slow: 7 });
  const logbook = new Logbook(':memory:');
  const [transaction] = await readTransactions(page);
  const result = await assignCategory(page, logbook, { transaction: transaction!, category: 'Privatentnahmen allgemein', trigger: user, reason: '' });
  assert.deepEqual([result.outcome, fake.slow, clicks], ['done', 0, 1]);
  logbook.close();
});

test('private Abbuchung: Kategorie ohne Umsatzsteuer, vorher im Logbuch, danach nachgesehen', async () => {
  set({ vouchers: [], lines: [line('a', '-18,50')] });
  const logbook = new Logbook(':memory:');
  const [open] = await readTransactions(page);
  const book = (transaction: Transaction, category = 'Privatentnahmen allgemein') => assignCategory(page, logbook, { transaction, category, trigger: user, reason: 'Nach deiner Regel.', ...(fake.ignoreClick ? { waitMs: 0 } : {}) });
  await assert.rejects(book(open!, 'Porto'), /rechnet mit Umsatzsteuer/);
  await assert.rejects(book(open!, 'Gibt es nicht'), /Gibt es nicht/);
  await assert.rejects(book({ ...open!, cents: -1 }), /nicht mehr so da/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  assert.deepEqual(await book(open!), { outcome: 'done', detail: '' });
  assert.match(showEntry(logbook.list()[0]!), /ohne Beleg → Privatentnahmen allgemein \(2100\)/);
  assert.match(logbook.list()[0]!.reason, /Zahlung vom 12\.10\.2026 über -18,50 €/);

  // Lexware hat dazugelernt und schlägt selbst vor.
  for (const [category, tax, expected] of [['Porto', '19%', /etwas anderes vor/], ['Privatentnahmen', '19%', /etwas anderes vor/], ['Privatentnahmen', 'Keine', undefined]] as const) {
    const dialog = `<div role="dialog"><h2>Umsatz zuordnen</h2><button aria-label="Schließen" onclick="d.innerHTML=''">x</button><h4>Turmfunk</h4><h4>-18,50 €</h4><p>12.10.2026</p><p>Vorschlag</p><p>KATEGORIE</p><p>${category}</p><p>STEUER</p><p>${tax}</p><button>ABLEHNEN</button><button onclick="fetch('/neu?zeile='+encodeURIComponent(JSON.stringify({privat:'e'}))).then(() => { d.innerHTML=''; })">ANNEHMEN</button></div>`;
    set({ vouchers: [], lines: [line('e', '-18,50', { assignment: `<h4 onclick="d.innerHTML=decodeURIComponent('${encodeURIComponent(dialog).replaceAll("'", '%27')}')">${category}</h4><button aria-label="Vorschlag annehmen"></button>` })] });
    const [transaction] = await readTransactions(page);
    if (expected) await assert.rejects(book(transaction!), expected);
    else assert.equal((await book(transaction!)).outcome, 'done');
  }

  // Der Klick kam nicht an: nichts Weiteres, bis es geklärt ist.
  set({ vouchers: [], lines: [line('d', '-5,00'), line('c', '-18,50')], ignoreClick: true });
  const [fourth, third] = await readTransactions(page);
  assert.equal((await book(third!)).outcome, 'unclear');
  await assert.rejects(book(fourth!), /unklarem Ergebnis/);
  assert.deepEqual((await resolveMovements(page, logbook, later())).map((r) => r.outcome), ['failed']);
  assert.equal(logbook.unresolvedCategories().length, 0);
  assert.equal(clicks, 1);
  logbook.close();
});

const two = [['Turmfunk', 'T-1', '01.10.2026', '39,90\u00a0€'], ['Turmfunk', 'T-10', '02.10.2026', '39,90\u00a0€', '119,00\u00a0€']];
const shown = ['Turmfunk, T-1, 01.10.2026, 39,90 €', 'Turmfunk, T-10, 02.10.2026, 39,90 €, 119,00 €'];

test('Zuordnung lösen: erst zeigen, was daran hängt, dann ins Logbuch, dann klicken und nachsehen', async () => {
  set({ lines: [line('b', '-1,00'), line('a', '-79,80', { assignment: linked('a', two) })], vouchers: [], slow: 1 });
  const logbook = new Logbook(':memory:');
  const [open, transaction] = await readTransactions(page);
  assert.deepEqual(await readAssignments(page, transaction!), shown);
  assert.equal(clicks, 0);
  const release = (was: string[], t = transaction!) => releaseTransaction(page, logbook, { transaction: t, was, trigger: user, reason: 'Stimmt nicht.' });
  await assert.rejects(release([shown[0]!]), /inzwischen etwas anderes/);
  await assert.rejects(release([], open!), /ist nicht zugeordnet/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  assert.deepEqual(await release(shown), { outcome: 'done', detail: '' });
  assert.equal((await readTransactions(page))[1]!.state, 'open');
  assert.match(showEntry(logbook.list()[0]!), /Turmfunk, -79,80.€[^]*T-1, .* \+ Turmfunk, T-10.* → Zuordnung gelöst/);
  await assert.rejects(release(shown), /nicht mehr so da/);
  assert.equal(clicks, 1);
  logbook.close();
});

test('lässt Lexware das Lösen nicht zu, steht nichts im Logbuch', async () => {
  set({ lines: [line('a', '-79,80', { assignment: linked('a', two, { locked: true }) })], vouchers: [] });
  const logbook = new Logbook(':memory:');
  const [transaction] = await readTransactions(page);
  await assert.rejects(releaseTransaction(page, logbook, { transaction: transaction!, was: shown, trigger: user, reason: '' }), /lässt diese Zuordnung nicht lösen/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  logbook.close();
});

test('D5: ist die Zuordnung festgeschrieben, bricht er das Storno ab und sagt warum; nichts bleibt offen', async () => {
  set({ lines: [line('a', '-79,80', { assignment: linked('a', two, { final: true }) })], vouchers: [] });
  const logbook = new Logbook(':memory:');
  const [transaction] = await readTransactions(page);
  const { outcome, detail } = await releaseTransaction(page, logbook, { transaction: transaction!, was: shown, trigger: user, reason: '' });
  assert.equal(outcome, 'failed');
  assert.match(detail, /festgeschrieben.*stornieren/);
  assert.equal(await page.getByRole('heading', { name: /stornieren/ }).count(), 0);
  assert.deepEqual([clicks, logbook.unresolvedReleases().length], [0, 0]);
  assert.equal((await readTransactions(page))[0]!.state, 'assigned');
  logbook.close();
});

test('unklares Lösen hält alles Weitere auf und klärt sich beim nächsten Start', async () => {
  set({ lines: [line('a', '-79,80', { assignment: linked('a', two) })], vouchers: [], ignoreClick: true });
  const logbook = new Logbook(':memory:');
  const [transaction] = await readTransactions(page);
  const release = () => releaseTransaction(page, logbook, { transaction: transaction!, was: shown, trigger: user, reason: '', waitMs: 0 });
  assert.equal((await release()).outcome, 'unclear');
  await assert.rejects(release(), /unklarem Ergebnis/);
  assert.deepEqual((await resolveMovements(page, logbook)).map((r) => r.outcome), ['unclear']);
  delete fake.lines[0]!.assignment;
  assert.deepEqual((await resolveMovements(page, logbook)).map((r) => r.outcome), ['done']);
  assert.equal(logbook.unresolvedReleases().length, 0);
  logbook.close();
});

test('Kontogebühren: Die Steuer, die Lexware vorgibt, stellt er auf „Keine“', async () => {
  set({ vouchers: [], lines: [line('a', '-8,90')] });
  const logbook = new Logbook(':memory:');
  const [transaction] = await readTransactions(page);
  assert.deepEqual(await assignCategory(page, logbook, { transaction: transaction!, category: feeAccount, trigger: user, reason: '' }), { outcome: 'done', detail: '' });
  assert.match(showEntry(logbook.list()[0]!), /Nebenkosten des Geldverkehrs \(6855\)/);
  // Springt die Liste auf den alten Stand zurück, bucht er nicht noch einmal.
  delete fake.lines[0]!.assignment;
  await assert.rejects(assignCategory(page, logbook, { transaction: transaction!, category: feeAccount, trigger: user, reason: '' }), /eben erst gebucht/);
  assert.equal(logbook.list().length, 1);
  logbook.close();
});

test('Zuordnungen ansehen: wartet, bis auch die Nummer der Kategorie da ist', async () => {
  set({ vouchers: [], lines: [line('a', '-8,90', { assignment: linked('a', [['<span>Privatentnahmen</span><img src="x:" onerror="const n = this.previousSibling; setTimeout(() => { n.textContent = `Privatentnahmen allgemein (2100)`; }, 500)">', 'Steuer: Keine', '8,90\u00a0€']], { amount: '-8,90\u00a0€' }) })] });
  const [transaction] = await readTransactions(page);
  assert.deepEqual(await readAssignments(page, transaction!), ['Privatentnahmen allgemein (2100), 8,90 €']);
});
