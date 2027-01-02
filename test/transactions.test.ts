import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { feeAccount } from '../src/core/withoutReceipt.ts';
import { assignCategory, assignTransaction, checkAccount, enterCash, importTransactions, lookAgain, NotSignedIn, openLexware, pay, readAssignments, readCash, readCounter, readFileAccounts, readTransactions, releaseTransaction, resolveMovements, type Transaction } from '../src/lexware/transactions.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { LexwareError, Stopped } from '../src/lexware/publicApi.ts';
import { Logbook, type LogEntry } from '../src/storage/logbook.ts';
import { full, FullLogbook, pending } from './fixtures/watchedLogbook.ts';
import { openTestBrowser, type TestBrowser } from './fixtures/testBrowser.ts';

interface Line { id: string; date: string; name: string; purpose: string; amount: string; assignment?: string; account?: string }
const account = { companyName: 'Elektro Ritterberg', organizationId: 'betrieb-1' };
interface Fake { /** Zu welchem Konto die Seite gehört. Leer: Sie sagt es nicht. */ owner?: string; /** Der erste Klick auf „Manuell zuordnen“ verpufft. */ losesClick?: boolean; /** So spät zeichnet die Seite nach dem Rollen die Zeilen. */ drawMs?: number; /** Was auf dem Dashboard als Name des Betriebs steht. */ company?: string; /** Vorgemerkte Umsätze eines Lexware Geschäftskontos stehen in einer eigenen Tabelle darüber. */ reserved?: boolean; /** Kennt Lexware zur Differenz nur eine Möglichkeit, bucht es ohne Nachfrage. */ single?: boolean; lines: Line[]; vouchers: { id: string; number: string; cents: number; status?: string; invoiceCents?: number; /** So oft lädt die Seite noch, bevor die Suche den Beleg kennt. */ lateFor?: number; type?: string }[]; signedOut?: boolean; status?: number; ignoreClick?: boolean; /** So oft lädt die Seite noch, bevor eine Zuordnung zu sehen ist. */ slow?: number; soon?: () => void; perPage?: number; cash?: { date: string; name: string; note: string; amount: string }[];
  /** Das Fenster zeigt einen anderen Umsatz als den angeklickten. */ shows?: Partial<Line>; /** So viele Zeilen mehr nennt der Zähler, als die Seite zeichnet. */ missing?: number;
  /** So viel bleibt in der Rechnung von Lexware offen, obwohl die Belege aufgehen. */ extraCents?: number; /** Lexware verrechnet sich um Bruchteile eines Cents und nennt den Rest dann „zu viel“. */ dust?: boolean; /** Den Stand hat ein Beleg nach dem Zuordnen. */ becomes?: string; /** Von mehreren kommt nur das Erste an. */ onlyFirst?: boolean;
  /** Bucht den ganzen Umsatz, auch wenn nur ein Teil gemeint war. */ whole?: boolean; /** Was nach dem Lösen noch dransteht. */ leaves?: string; /** So heißt das Feld für die Kategorie. */ field?: string;
  /** Eine andere Buchung in der Kasse läuft noch. */ processing?: boolean; /** So viele Zeilen erkennt Lexware zu viel in der Datei. */ surplus?: number; /** Ein PayPal-Konto verlangt eine Spalte mit Adressen. */ wantsMail?: boolean; /** Zwei Konten heißen gleich. */ twin?: boolean }

let browser: TestBrowser, page: Page, fake: Fake, clicks: number, automated: number, watched: Logbook, pendingAtClick: number[] = [];
/** Jeder Klick, der etwas ändert, fragt dieses Logbuch, ob die Absicht schon darin steht. */
const newLogbook = (logbook = new Logbook(':memory:')) => (watched = logbook);
const click = () => { clicks++; pendingAtClick.push(pending(watched)); };
before(async () => {
  browser = await openTestBrowser();
  // Nachgebaute Seiten: gleiche Merkmale wie in Lexware, erfundene Daten. Keine Anfrage verlässt den Rechner.
  await browser.context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/zuordnen') {
      click();
      chosenReason = url.searchParams.get('art');
      const paid = [...url.searchParams.getAll('nr').map((n) => fake.vouchers.find((v) => v.number === n)!), ...url.searchParams.getAll('id').map((id) => fake.vouchers.find((v) => v.id === id)!)];
      if (!fake.ignoreClick) for (const v of fake.onlyFirst ? paid.slice(0, 1) : paid) v.status = fake.becomes ?? (v.type?.endsWith('creditnote') ? 'paidoff' : 'paid');
      if (url.searchParams.get('art') === 'NONE') fake.soon = () => { fake.lines.find((l) => l.id === url.searchParams.get('umsatz'))!.assignment = partly(url.searchParams.get('umsatz')!, Number(url.searchParams.get('rest'))); };
      return route.fulfill({ body: '' });
    }
    if (url.pathname === '/loesen') {
      click();
      if (!fake.ignoreClick) fake.soon = () => { const row = fake.lines.find((l) => l.id === url.searchParams.get('id'))!; if (fake.leaves) row.assignment = fake.leaves; else delete row.assignment; };
      return route.fulfill({ body: '' });
    }
    if (url.pathname === '/sitzung') return route.fulfill({ json: fake.owner === '' ? {} : { currentOrganization: { organizationId: fake.owner ?? account.organizationId } } });
    if (url.pathname === '/automatik') { automated++; return route.fulfill({ body: '' }); }
    if (url.pathname === '/neu') {
      click();
      const row = JSON.parse(url.searchParams.get('zeile')!);
      if (!fake.ignoreClick) for (const r of (row.rows ?? []).slice(0, fake.onlyFirst ? 1 : undefined)) fake.lines.push(line(`i${fake.lines.length}`, r[3], { date: r[0], name: r[1], purpose: r[2] }));
      if (!fake.ignoreClick && row.privat) fake.soon = () => { fake.lines.find((l) => l.id === row.privat)!.assignment = !row.left || fake.whole ? '<p>1 Zuordnung</p>' : partly(row.privat, row.left); };
      if (!fake.ignoreClick && row.cash) fake.cash!.push(row.cash);
      return route.fulfill({ body: '' });
    }
    if (fake.soon && (fake.slow ?? 0) <= 0) { fake.soon(); delete fake.soon; } else if (fake.soon) fake.slow!--;
    const body = fake.signedOut ? '<input name="password">' : url.pathname.startsWith('/sign-in') ? '<h2>Anmeldung in zwei Schritten</h2>' : url.pathname === '/dashboard/' ? `<h1><span style="display:inline-flex">${fake.company ?? 'Elektro Ritterberg'}<span>Zoe Zinne</span></span></h1><script>fetch('/sitzung')</script>` : url.pathname.endsWith('/accounts') ? accountsPage() : url.pathname.startsWith('/cashboxes') ? cashPage(fake.cash ?? []) : transactionsPage(fake);
    return route.fulfill({ status: fake.status ?? 200, contentType: 'text/html; charset=utf-8', body });
  });
  page = browser.context.pages()[0]!;
});
afterEach(() => {
  const seen = pendingAtClick;
  pendingAtClick = [];
  assert.ok(seen.every((n) => n > 0), 'vor jedem Klick, der etwas ändert, steht die Absicht im Logbuch');
});
after(() => browser?.close());

function transactionsPage({ lines, vouchers: all, perPage = 50, reserved, single = false, shows = {}, missing = 0, extraCents = 0, dust = false, field = 'Konto', losesClick = false, drawMs = 0 }: Fake): string {
  const vouchers = all.filter((v) => !v.lateFor || v.lateFor-- <= 0);
  const data = JSON.stringify({ lines, perPage, vouchers: vouchers.map((v) => ({ ...v, minus: v.type?.endsWith('creditnote') || (v.type === 'purchaseinvoice' && fake.lines.some((l) => !l.amount.startsWith('-'))), amount: [v.cents, ...(v.invoiceCents ? [v.invoiceCents] : [])].map((c) => `<h4>${(c / 100).toFixed(2).replace('.', ',')}\u00a0€</h4>`).join('') })) });
  return `<h1>Finanzen</h1>${reserved ? '<div role="grid"><div class="MuiDataGrid-virtualScroller"><div role="row" data-id="v1"><div data-field="assignment">vorgemerkt</div></div></div></div>' : ''}<div role="grid"><div class="MuiDataGrid-virtualScroller" style="height:200px;overflow:auto"><div id="all"></div></div></div><p id="count"></p><button aria-label="Zur nächsten Seite">›</button><div id="d"></div>
<script>const {lines, vouchers, perPage} = ${data}, shows = ${JSON.stringify(shows)}; let start = 0; const box = [...document.querySelectorAll('.MuiDataGrid-virtualScroller')].at(-1), all = document.querySelector('#all');
const draw = () => { const part = lines.slice(start, start + perPage), first = Math.floor(box.scrollTop / 40);
  document.querySelector('#count').textContent = part.length ? (start + 1) + '–' + (start + part.length + ${missing}) + ' von ' + (lines.length + ${missing}) : '0–0 von 0';
  all.style = 'height:' + part.length * 40 + 'px;position:relative';
  all.innerHTML = part.map((l, i) => i < first || i > first + 7 ? '' : '<div role="row" style="position:absolute;top:' + i * 40 + 'px" data-id="' + l.id + '"><div data-field="account"><div aria-label="' + (l.account ?? 'Übungskonto') + '"></div></div><div data-field="recipientOrSenderName"><p>' + l.name + '</p><div><p>' + l.date + '</p><p>' + l.purpose + '</p></div></div><div data-field="amount"><h4>' + l.amount + '</h4></div><div data-field="assignment">' + (l.assignment ?? '<p onclick="show(\\'' + l.id + '\\')">Manuell zuordnen</p>') + '</div></div>').join(''); };
let loses = ${losesClick}; document.addEventListener('click', (e) => { if (loses && e.target.textContent === 'Manuell zuordnen') { loses = false; e.stopImmediatePropagation(); } }, true);
let drawing = 0; box.onscroll = () => { if (!${drawMs}) draw(); else drawing ||= setTimeout(() => { drawing = 0; draw(); }, ${drawMs}); }; document.querySelector('[aria-label^=Zur]').onclick = () => { start += perPage; box.scrollTop = 0; draw(); }; draw();
const pickTax = () => { options.innerHTML = '<div role="option">19%</div><div role="option" onclick="tax.value=0;options.innerHTML=String()">Keine</div>'; };
let gap = false, over = 0; const again = (id, open) => { document.querySelector('#d').innerHTML = '<div role="dialog"><button onclick="show(\\'' + id + '\\',' + open + ')">Weitere Zuordnung</button></div>'; };
const chosen = new Set(); const show = (id, open) => { const l = { ...lines.find((x) => x.id === id), ...shows }; chosen.clear(); const rest = open ?? Number(l.amount.replace(/[^\\d]/g, '')); const cents = (t) => Number(t.replace(/[^\\d]/g, ''));
  document.querySelector('#d').innerHTML = '<div role="dialog"><h2>Umsatz zuordnen</h2><button aria-label="Schließen" onclick="document.querySelector(\\'#d\\').innerHTML=\\'\\'">x</button><h4>' + l.name + '</h4><h4>' + l.amount + '</h4><p>' + l.date + '</p><button role="tab">Beleg wählen</button><button role="tab" onclick="k.hidden=false">Kategorie wählen</button><div id="k" hidden><input id="konto" role="combobox" aria-label="${field}"><div id="options"></div><div><div role="combobox" onclick="pickTax()">Steuer</div><input id="tax" data-testid="taxRate-select"></div><input name="voucherAmount" value="' + (rest / 100).toFixed(2).replace('.', ',') + '"></div><input placeholder="Erfasste Belege"><table><tbody></tbody></table><p id="s"></p><p id="why"></p><button id="go">Zuordnen</button></div>';
  const list = (q) => { document.querySelector('tbody').innerHTML = vouchers.filter((v) => v.number.startsWith(q)).slice(0, 10).map((v) => '<tr><td><input type="checkbox" value="' + v.id + '"' + (chosen.has(v.id) ? ' checked' : '') + '><div data-testid="vouchers-number"><p>' + v.number + '</p></div><div data-testid="vouchers-amount">' + v.amount + '</div></td></tr>').join('');
    document.querySelectorAll('[type=checkbox]').forEach((c) => c.onchange = () => { chosen.add(c.value); const sum = vouchers.filter((v) => chosen.has(v.id)).reduce((s, v) => s + (v.minus ? -v.cents : v.cents), 0), left = Math.abs(rest - sum) + ${extraCents};
      document.querySelector('#s').textContent = chosen.size + (chosen.size === 1 ? ' gewählter Beleg ' : ' gewählte Belege ') + (sum === rest && !${dust} ? 'Noch offen: ' : 'Zu ' + (sum > rest ? 'wenig ' : 'viel ') + (l.amount.startsWith('-') ? 'gezahlt: ' : 'erhalten: ')) + (left / 100).toFixed(2).replace('.', ',') + ' €'; gap = !${single} && sum !== rest; over = rest - sum; }); };
  // Lexware sucht mit einer kleinen Verzögerung, nicht bei genau zwei Zeichen, und zeigt höchstens zehn Treffer.
  list(''); document.querySelector('[placeholder]').oninput = (e) => setTimeout(() => e.target.value.length === 2 || list(e.target.value), 300);
  konto.oninput = () => { const hits = [['Privatentnahmen allgemein (TH), FK (2500)', 0], ['Privatentnahmen allgemein (2100)', 0], ['Porto (6800)', 19], ['Durchlaufende Posten (1370)', 0], ['Nebenkosten des Geldverkehrs (6855)', 19], ['Einfuhr, Zollgebühren Straße (5841)', 0], ['Einfuhr, Zollgebühren Luft (5842)', 0], ['Einfuhr, Zollgebühren See (5843)', 0], ['Zollgebühren (5840)', 0]].filter(([n]) => n.includes(konto.value));
    options.innerHTML = hits.slice(0, 3).map(([n, t]) => '<div role="option" onclick="konto.value=\\'' + n + '\\';tax.value=' + t + ';options.innerHTML=\\'\\'">' + n + '<br>' + n.replace(/ \\(\\d+\\)$/, '') + '</div>').join('') + (hits.length > 3 ? '<button>Mehr anzeigen</button>' : ''); };
  document.querySelector('#go').onclick = () => gap && !document.querySelector('[type=radio]:checked') ? why.innerHTML = 'Differenz festgestellt<input type="radio" value="CASH_DISCOUNT"><input type="radio" value="NONE"><input type="radio" value="DUNNING_COST"><input type="radio" value="PAYMENT_FEE"><input type="radio" value="PAYMENT_FEE_VST">' : konto.value ? fetch('/neu?zeile=' + encodeURIComponent(JSON.stringify({ privat: id, left: rest - cents(document.querySelector('[name=voucherAmount]').value) }))).then(() => { document.querySelector('#d').innerHTML = ''; }) : fetch('/zuordnen?' + [...chosen].map((id) => 'id=' + id).join('&') + '&art=' + document.querySelector('[type=radio]:checked')?.value + (over > 0 ? '&umsatz=' + id + '&rest=' + over : '')); };
// Nach dem Annehmen fragt Lexware manchmal, ob es das künftig von selbst tun soll. Jeder Weg aus der Frage nimmt den einen Vorschlag an.
const offerAutomation = (id) => { document.querySelector('#d').insertAdjacentHTML('beforeend', '<div role="dialog"><h2>Wiederkehrende Vorschläge automatisiert verbuchen?</h2><button>Automatisieren</button></div>');
  const leave = async (automate) => { document.onkeydown = null; if (automate) await fetch('/automatik'); await fetch('/neu?zeile=' + encodeURIComponent(JSON.stringify({ privat: id }))); document.querySelector('#d').innerHTML = ''; };
  document.querySelector('[role=dialog]:last-child button').onclick = () => leave(true); document.onkeydown = (e) => { if (e.key === 'Escape') leave(false); }; };
</script>`;
}

const accountsPage = () => `<h1>Finanzen</h1><table>${fake.twin ? '<tr><td><h4>Übungskonto</h4></td><td>Nicht verbunden</td></tr>' : ''}<tr><td><h4>Übungskonto</h4></td><td>Nicht verbunden</td><td><button aria-label="Mehr" onclick="menu.hidden=false">…</button></td></tr><tr><td><h4>Echtes Konto</h4></td><td>Verbunden</td><td><button aria-label="Mehr">…</button></td></tr></table>
<div role="menu" id="menu" hidden><div role="menuitem" onclick="dlg.hidden=false">Umsätze importieren</div></div>
<div role="dialog" id="dlg" hidden><h2>Übungskonto</h2><button aria-label="Schließen" onclick="dlg.hidden=true">x</button><input type="file" onchange="file.textContent=this.files[0].name"><p id="file"></p><button onclick="next()">weiter</button><div id="step"></div></div>
<script>let rows; async function next() { const text = await document.querySelector('[type=file]').files[0].text(); rows = text.trim().split('\\r\\n').map((r) => r.slice(1, -1).split('";"'));
  step.innerHTML = '<p>' + (rows.length + ${fake.surplus ?? 0}) + ' Umsätze in CSV-Datei erkannt.</p><input type="checkbox" role="switch" checked><table><thead><tr>' + rows[0].map((h, i) => '<th><input placeholder="Nicht importieren" value="' + (i >= 3 ? '' : h) + '" oninput="offer(this)"></th>').join('') + '</tr></thead></table><div id="options"></div>' + (${!!fake.wantsMail} ? '<p id="lack">Es fehlt: "Empfänger E-Mail-Adresse" oder "Absender E-Mail-Adresse"</p>' : '') + '<button id="import"' + (${!!fake.wantsMail} ? ' disabled' : '') + ' onclick="done()">Umsätze importieren</button>'; }
function offer(field) { options.innerHTML = '<div role="option">' + field.value + '</div>'; if (field.value === 'Absender E-Mail-Adresse' && document.querySelector('#lack')) { document.querySelector('#lack').remove(); document.querySelector('#import').disabled = false; } }
async function done() { if (document.querySelector('[role=switch]').checked) return; await fetch('/neu?zeile=' + encodeURIComponent(JSON.stringify({ rows: rows.slice(1) }))); step.innerHTML = 'Fertig'; }</script>`;

const cashPage = (rows: NonNullable<Fake['cash']>) => `<h1>Kassenbuch</h1><div><h2>Aktueller Bestand</h2><h2>100,00\u00a0€</h2></div><button onclick="dlg.hidden=false">Buchung erfassen</button><p>${rows.length ? `1–${rows.length} von ${rows.length}` : 'Es wurden keine Buchungen gefunden.'}</p>${fake.processing ? '<p>In Verarbeitung</p>' : ''}
${rows.map((r, i) => `<div role="row" data-id="k${i}"><div data-field="voucherDate"><p>${r.date}</p></div><div data-field="note"><p>${r.note}</p></div><div data-field="postingCategoryId"><p>${r.name}</p><p>0%</p></div><div data-field="totalGrossAmount"><p>${r.amount}</p></div></div>`).join('')}
<div role="dialog" id="dlg" hidden><button aria-label="Schließen" onclick="dlg.hidden=true">x</button><button role="tab" onclick="tab(true)">Mit Beleg</button><button role="tab" onclick="tab(false)">Mit Kategorien</button>
<label><input type="radio" name="k" checked onchange="go.textContent='Einnahme erfassen'">Einnahme</label><label><input type="radio" name="k" onchange="go.textContent='Ausgabe erfassen'">Ausgabe</label>
${['Tag', 'Monat', 'Jahr'].map((n) => `<input class="part" role="spinbutton" aria-label="${n}" onfocus="this.value=''" oninput="day.value=[...document.querySelectorAll('.part')].map((e) => e.value).join('.')">`).join('')}<input id="day" aria-hidden="true">
<div id="mit"><input placeholder="Nach Beleg suchen..." oninput="setTimeout(() => this.value.length === 2 || list(this.value), 300)"><table><tbody id="found"></tbody></table></div>
<div id="ohne" hidden><input id="konto" role="combobox" aria-label="${fake.field ?? 'Konto'}" oninput="offer()"><div id="options"></div><input id="tax" data-testid="cashBoxVoucherItems.0.taxRate-select"><input id="sum" name="cashBoxVoucherItems.0.amount"><textarea id="note" placeholder="Notiz eingeben..."></textarea></div><button id="go" onclick="save()">Einnahme erfassen</button></div>
<script>const vouchers = ${JSON.stringify(fake.vouchers.map((v) => ({ id: v.id, number: v.number, amount: `${(v.cents / 100).toFixed(2).replace('.', ',')}\u00a0€` })))}; let picked = '';
function list(q) { found.innerHTML = vouchers.filter((v) => v.number.startsWith(q)).slice(0, 10).map((v) => '<tr><td><input type="radio" name="v" onchange="picked=this.value" value="' + v.id + '"' + (v.id === picked ? ' checked' : '') + '><p>' + v.number + '</p><div data-testid="vouchers-amount"><div>' + v.amount + '</div></div></td></tr>').join(''); } list('');
// Beim Wechsel des Reiters leert Lexware die Maske.
function tab(voucher) { mit.hidden = !voucher; ohne.hidden = voucher; picked = ''; list(''); for (const e of document.querySelectorAll('.part, #day, #ohne input, #ohne textarea')) e.value = ''; document.querySelector('[name=k]').click(); }
function offer() { options.innerHTML = [['Privateinlagen (TH), FK (2580)', 0], ['Privateinlagen (2180)', 0], ['Porto (6800)', 19]].filter(([n]) => n.startsWith(konto.value)).map(([n, t]) => '<div role="option" onclick="konto.value=\\'' + n + '\\';tax.value=' + t + ';options.innerHTML=\\'\\'">' + n + '<br>' + n.replace(/ \\(.*/, '') + '</div>').join(''); }
async function save() { if (picked) await fetch('/zuordnen?id=' + picked); else await fetch('/neu?zeile=' + encodeURIComponent(JSON.stringify({ cash: { date: day.value, name: konto.value, note: note.value, amount: (go.textContent.startsWith('Aus') ? '-' : '') + sum.value + ' €' } }))); dlg.hidden = true; }</script>`;

const api = { get: async <T>(path: string) => {
  if (path === '/posting-categories') return [] as T;
  const v = fake.vouchers.find((x) => path.endsWith(`/${x.id}`))!;
  if (path.startsWith('/payments/')) return { openAmount: v.cents / 100 } as T;
  if (v.invoiceCents) {
    if (path.startsWith('/vouchers/')) throw new LexwareError('nicht gefunden', 404);
    return { voucherStatus: v.status ?? 'open', voucherNumber: v.number, address: { name: 'Burgbau' }, totalPrice: { totalGrossAmount: v.invoiceCents / 100 } } as T;
  }
  return { type: v.type ?? 'purchaseinvoice', voucherStatus: v.status ?? 'overdue', voucherNumber: v.number, contactName: 'Turmfunk', totalGrossAmount: v.cents / 100, voucherItems: [] } as T;
} };
const line = (id: string, amount: string, more: Partial<Line> = {}): Line => ({ id, date: '12.10.2026', name: 'Turmfunk', purpose: 'Danke', amount: `${amount}\u00a0€`, ...more });
let chosenReason: string | null = null;
/** So lange sieht er nach dem Klick nach. Der Klick schickt erst eine Anfrage los, und auf einem vollen Rechner ist sie beim ersten Blick noch unterwegs. */
const patience = () => (fake.ignoreClick ? 300 : 3000);
const set = (f: Fake) => { fake = f; clicks = automated = 0; };
const user = { kind: 'user', device: 'desktop' } as const;
/** Ein ganz zugeordneter Umsatz: Unter der Maus führt er zu den Details. Das Fenster lädt die Zuordnungen nach. */
const linked = (id: string, parts: string[][], { locked = false, final = false, date = '12.10.2026', amount = '-79,80\u00a0€' } = {}) => {
  const list = parts.map((p) => p.map((t) => `<p>${t}</p>`).join('')).join('');
  const inside = `<h2>Zuordnung</h2><button aria-label="Schließen" onclick="this.parentElement.remove()">x</button><h4>Turmfunk</h4><h4>${amount}</h4><p>Buchungsdatum</p><p>${date}</p><h4>${count(parts.length)}</h4><button ${locked ? 'disabled' : ''} onclick="${final ? `document.body.insertAdjacentHTML('beforeend', '<div role=dialog><h2>Festgeschriebene Zuordnung stornieren?</h2><textarea></textarea><button onclick=this.parentElement.remove()>Abbrechen</button><button onclick=fetch(&quot;/loesen?id=${id}&quot;)>Stornieren</button></div>')` : `fetch('/loesen?id=${id}').then(() => this.parentElement.remove())`}">Zuordnungen auflösen</button><div class="late"></div><p>Bereits zugeordnet:</p><p>79,80\u00a0€</p><p>Vollständig abgeglichen</p>`;
  const attribute = (html: string) => html.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  return `<p data-inside="${attribute(inside)}" data-list="${attribute(list)}" onmouseenter="this.textContent='Mehr Details'" onmouseleave="this.textContent='${count(parts.length)}'" onclick="const d = document.querySelector('#d'), p = this.dataset; if (this.textContent === 'Mehr Details') { d.innerHTML = '<div role=dialog>' + p.inside + '</div>'; setTimeout(() => { d.querySelector('.late').innerHTML = p.list; }, 300); }">${count(parts.length)}</p>`;
};
/** Ein Umsatz über `amount`, zu dem Lexware selbst etwas vorschlägt. */
const suggested = (id: string, amount: string, inside: string, accept: string) => {
  const dialog = `<div role="dialog"><h2>Umsatz zuordnen</h2><button aria-label="Schließen" onclick="d.innerHTML=''">x</button><h4>Turmfunk</h4><h4>${amount} €</h4><p>12.10.2026</p><p>Vorschlag</p>${inside}<button>ABLEHNEN</button><button onclick="${accept}">ANNEHMEN</button></div>`;
  return line(id, amount, { assignment: `<h4 onclick="d.innerHTML=decodeURIComponent('${encodeURIComponent(dialog).replaceAll("'", '%27')}')">Vorschlag</h4><button aria-label="Vorschlag annehmen"></button>` });
};
const suggestedVoucher = (number: string, amount = '39,90', note = '') => suggested('a', '-39,90', `<h4>${amount} €</h4><p>${note}</p><p>BELEGNUMMER</p><p>${number}</p>`, `fetch('/zuordnen?nr=${number}')`);
const suggestedCategory = (category: string, tax: string, accept = "fetch('/neu?zeile='+encodeURIComponent(JSON.stringify({privat:'e'}))).then(() => { d.innerHTML=''; })") => suggested('e', '-18,50', `<p>KATEGORIE</p><p>${category}</p><p>STEUER</p><p>${tax}</p>`, accept);
const count = (n: number) => `${n} Zuordnung${n === 1 ? '' : 'en'}`;
/** So zeigt Lexware einen Umsatz, von dem noch etwas offen ist. */
const partly = (id: string, open: number) => `<div><p onclick="again('${id}',${open})">1 Zuordnung</p><p>noch offen -${(open / 100).toFixed(2).replace('.', ',')}\u00a0€</p></div>`;

test('ein Teil ist privat: erst den Teil buchen, dann den Rest mit seinem Beleg verknüpfen', async () => {
  set({ lines: [line('a', '-47,11')], vouchers: [{ id: 'v1', number: 'TANK-7', cents: 3211 }] });
  const logbook = newLogbook();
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
  const logbook = newLogbook();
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
  await assert.rejects(checkAccount(page, account), /fehlt der Name/);
  set({ lines: [], vouchers: [], company: 'Ups! Da ist etwas schief gelaufen!' });
  await assert.rejects(checkAccount(page, account), /Fehlerseite/);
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
  await checkAccount(page, account);
  for (const other of ['Andere Firma', 'Elektro', 'Zoe Zinne', 'Elektro Ritterberg Zoe Zinne']) await assert.rejects(checkAccount(page, { ...account, companyName: other }), /ein anderes Konto angemeldet/);
});

test('heißen zwei Konten gleich, entscheidet die Kennung', async () => {
  set({ vouchers: [], lines: [], owner: 'betrieb-2' });
  await assert.rejects(checkAccount(page, account, 1000), /ein anderes Konto angemeldet/);
  set({ vouchers: [], lines: [], owner: '' });
  await assert.rejects(checkAccount(page, account, 1000), /Kennung des Kontos/, 'ohne Kennung ist es nicht sicher');
});

test('hält er bei der Kontoprüfung an, hört er danach nicht weiter mit', async () => {
  set({ vouchers: [], lines: [], company: 'Firmenname bearbeiten', owner: 'betrieb-2' });
  const { waitForResponse } = page;
  let ended = false;
  page.waitForResponse = (...args) => { const waiting = waitForResponse.apply(page, args); void waiting.then(() => { ended = true; }, () => {}); return waiting; };
  try { await assert.rejects(checkAccount(page, account), /fehlt der Name/); } finally { page.waitForResponse = waitForResponse; }
  // Die nächste Antwort beendet es, gleich zu welchem Konto.
  await openLexware(page, '/dashboard/');
  for (const end = Date.now() + 5000; !ended; await page.waitForTimeout(50)) assert.ok(Date.now() < end, 'er hört noch mit');
});

test('öffnet sich Lexware nur langsam, wartet er danach trotzdem noch auf die Kennung', async () => {
  set({ vouchers: [], lines: [] });
  const slow = '**/dashboard/';
  await page.route(slow, async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.fallback(); });
  try { await checkAccount(page, account, 1000); } finally { await page.unroute(slow); }
});

test('eine Zahlung für zwei Belege: genaue Nummern, erst rechnen, dann klicken, dann zurücklesen', async () => {
  // Der Umsatz steht so weit unten, dass die Seite ihn erst beim Blättern und Rollen zeichnet.
  set({ perPage: 30, lines: [...Array.from({ length: 50 }, (_, i) => line(`n${i}`, '-1,00')), line('a', '-79,80')], vouchers: [{ id: '1', number: 'T-1', cents: 3990 }, { id: '10', number: 'T-10', cents: 3990 }] });
  const logbook = newLogbook();
  const transaction = (await readTransactions(page)).at(-1);
  assert.deepEqual(await assignTransaction(page, api, logbook, { transaction: transaction!, voucherIds: ['1', '10'], trigger: user, reason: 'Passt.' }), { outcome: 'done', detail: '' });
  assert.deepEqual((logbook.list() as LogEntry[]).map((e) => [e.voucherId, e.before.status, e.after.status, e.outcome]), [['1', 'open', 'paid', 'done'], ['10', 'open', 'paid', 'done']]);
  assert.match(logbook.list()[0]!.reason, /Zahlung vom 12\.10\.2026 über -79,80 €/);
  await assert.rejects(assignTransaction(page, api, logbook, { transaction: transaction!, voucherIds: ['1'], trigger: user, reason: '' }), /T-1 ist in Lexware bezahlt/);
  assert.equal(clicks, 1);
  logbook.close();
});

test('geht der Klick auf „Manuell zuordnen“ ins Leere, weil die Liste neu zeichnet, öffnet er das Fenster beim nächsten Mal', async () => {
  set({ losesClick: true, lines: [line('a', '-39,90')], vouchers: [{ id: '1', number: 'T-1', cents: 3990 }] });
  const logbook = newLogbook();
  const [transaction] = await readTransactions(page);
  assert.equal((await assignTransaction(page, api, logbook, { transaction: transaction!, voucherIds: ['1'], trigger: user, reason: 'Passt.' })).outcome, 'done');
  assert.equal(clicks, 1);
  logbook.close();
});

test('springt die Liste auf den alten Stand zurück, geht dieselbe Zahlung kein zweites Mal hinaus', async () => {
  const lines = [line('a', '-39,90')], vouchers = [{ id: '1', number: 'T-1', cents: 3990 }, { id: '2', number: 'T-2', cents: 3990 }];
  set({ lines, vouchers });
  const logbook = newLogbook();
  const [transaction] = await readTransactions(page);
  const go = (id: string) => assignTransaction(page, api, logbook, { transaction: transaction!, voucherIds: [id], trigger: user, reason: 'Passt.' });
  assert.equal((await go('1')).outcome, 'done');
  set({ lines: [line('a', '-39,90')], vouchers: [vouchers[1]!] });
  await assert.rejects(go('2'), /eben erst gebucht/);
  await assert.rejects(assignCategory(page, logbook, { transaction: transaction!, category: 'Privatentnahmen allgemein', trigger: user, reason: '' }), /eben erst gebucht/);
  assert.deepEqual([clicks, logbook.list().length], [0, 1]);
  logbook.close();
});

test('Zahlungseingang für den offenen Rest einer in Lexware geschriebenen Rechnung', async () => {
  set({ lines: [line('a', '71,40')], vouchers: [{ id: 'r', number: 'RE-3', cents: 7140, invoiceCents: 11900 }] });
  const logbook = newLogbook();
  const [transaction] = await readTransactions(page);
  assert.equal((await assignTransaction(page, api, logbook, { transaction: transaction!, voucherIds: ['r'], trigger: user, reason: '' })).outcome, 'done');
  assert.equal(logbook.list()[0]!.subject, 'Burgbau, Nr. RE-3, 71,40 €');
  logbook.close();
});

test('klickt nicht, wenn etwas nicht passt, und merkt sich Unklares', async () => {
  set({ lines: [line('a', '-39,90')], vouchers: [{ id: '1', number: 'T-1', cents: 3990 }, { id: 'x', number: 'T-1', cents: 3990 }, { id: '2', number: 'T-2', cents: 100 }, { id: '3', number: 'T-3', cents: 3990 }] });
  const logbook = newLogbook();
  const [transaction] = await readTransactions(page);
  const go = (ids: string[], t = transaction!) => assignTransaction(page, api, logbook, { transaction: t, voucherIds: ids, trigger: user, reason: '', waitMs: patience() });
  await assert.rejects(go(['2']), /nicht genau den gezahlten Betrag/);
  await assert.rejects(go(['1']), /mehrfach/);
  await assert.rejects(go(['3'], { ...transaction!, name: 'Ganz Anders' }), /nicht mehr so da/);
  await assert.rejects(go(['3'], { ...transaction!, state: 'assigned' }), /schon zugeordnet/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  fake.ignoreClick = true;
  assert.equal((await go(['3'])).outcome, 'unclear');
  await assert.rejects(go(['3']), /unklarem Ergebnis/);
  // Ohne Wartezeit kommt der Klick auf einem langsamen Rechner erst danach an, sonst zählte ihn der nächste Test mit.
  for (const end = Date.now() + 5000; clicks === 0 && Date.now() < end;) await new Promise((r) => setTimeout(r, 20));
  assert.equal(clicks, 1);
  logbook.close();
});

test('ein eben gebuchter Beleg fehlt noch in der Suche: neu laden und einmal klicken, sonst verständlich melden', async () => {
  set({ lines: [line('a', '-39,90')], vouchers: [{ id: '1', number: 'T-1', cents: 3990, lateFor: 2 }] });
  const logbook = newLogbook();
  const [transaction] = await readTransactions(page);
  const go = (waitMs: number, book = logbook) => assignTransaction(page, api, book, { transaction: transaction!, voucherIds: ['1'], trigger: user, reason: 'Passt.', waitMs });
  assert.equal((await go(30_000)).outcome, 'done');
  assert.deepEqual([clicks, logbook.list().length], [1, 1]);
  set({ lines: [line('a', '-39,90')], vouchers: [{ id: '1', number: 'T-1', cents: 3990, lateFor: 9 }] });
  const empty = newLogbook();
  await assert.rejects(go(0, empty), /T-1 in der Suche noch nicht/);
  assert.deepEqual([clicks, empty.list().length], [0, 0]);
  empty.close();
  logbook.close();
});

test('Vorschlag von Lexware: angenommen nur, wenn er denselben Beleg und Betrag nennt', async () => {
  const vouchers = [{ id: '1', number: 'T-1', cents: 3990 }, { id: '10', number: 'T-10', cents: 3990 }];
  const logbook = newLogbook();
  const go = async (known?: Transaction) => assignTransaction(page, api, logbook, { transaction: known ?? (await readTransactions(page))[0]!, voucherIds: ['1'], trigger: user, reason: 'Passt.' });
  set({ lines: [suggestedVoucher('T-10')], vouchers });
  await assert.rejects(go(), /etwas anderes vor/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  set({ lines: [suggestedVoucher('T-1', '38,90')], vouchers });
  await assert.rejects(go(), /etwas anderes vor/, 'die Nummer stimmt, der Betrag nicht');
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  set({ lines: [suggestedVoucher('T-1')], vouchers });
  // Der Vorschlag kam erst nach dem Lesen dazu.
  const read = { ...(await readTransactions(page))[0]!, state: 'open' as const };
  assert.equal((await go(read)).outcome, 'done');
  assert.equal(clicks, 1);

  const discounted = async (discountCents?: number, book = newLogbook()) => assignTransaction(page, api, book, { transaction: (await readTransactions(page))[0]!, voucherIds: ['1'], ...(discountCents ? { discountCents } : {}), trigger: user, reason: 'Skonto.' });
  set({ lines: [suggestedVoucher('T-1', '40,90', 'inkl. Skonto von 2,44%')], vouchers: [{ id: '1', number: 'T-1', cents: 4090 }] });
  await assert.rejects(discounted(), /nicht genau den gezahlten Betrag/);
  assert.equal((await discounted(100)).outcome, 'done');
  set({ lines: [suggestedVoucher('T-1', '40,90')], vouchers: [{ id: '1', number: 'T-1', cents: 4090 }] });
  await assert.rejects(discounted(100), /anders mit Skonto/);
  logbook.close();
});

test('Skonto von Hand: Lexware fragt nach dem Grund, erst danach wird zugeordnet', async () => {
  const logbook = newLogbook();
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
    const single = newLogbook();
    const result = await assignTransaction(page, reader, single, { transaction: (await readTransactions(page))[0]!, voucherIds: ['1'], discountCents: 500, trigger: user, reason: 'Skonto.' });
    assert.deepEqual([result.outcome, clicks, single.list().length], ['done', 1, 1]);
    single.close();
  }
  logbook.close();
});

const typed = { date: '2026-12-15', name: 'Burgbank', purpose: 'Kontoführung', cents: -790 };

test('CSV-Import: Spalten und Vorzeichen richten, zurücklesen, nichts doppelt', async () => {
  set({ lines: [line('a', '-1,00')], vouchers: [] });
  const logbook = newLogbook();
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
  const logbook = newLogbook();
  const go = (cents: number, what: Parameters<typeof enterCash>[3]['for']) => enterCash(page, api, logbook, { date: '2026-12-15', cents, trigger: user, for: what, waitMs: patience() });
  assert.equal((await go(1000, { category: 'Privateinlagen', note: 'Wechselgeld' })).outcome, 'done');
  assert.deepEqual(fake.cash, [{ date: '15.12.2026', name: 'Privateinlagen (2180)', note: 'Wechselgeld', amount: '10,00 €' }]);
  await assert.rejects(go(1000, { category: 'Privateinlagen', note: 'Wechselgeld' }), /steht genau das schon im Kassenbuch.*anderen Zweck/);
  assert.equal(clicks, 1);
  assert.equal((await go(-3990, { voucherId: '1', reason: 'Passt.' })).outcome, 'done');
  assert.equal(clicks, 2);
  await assert.rejects(go(-10001, { category: 'Privateinlagen', note: '' }), /nur 100,00 €/);
  await assert.rejects(go(-100, { category: 'Porto', note: '' }), /braucht es einen Beleg/);
  await assert.rejects(go(-3990, { voucherId: '1', reason: '' }), /T-1 ist in Lexware bezahlt/);
  assert.equal(clicks, 2);
  assert.equal((await enterCash(page, api, logbook, { date: '2026-12-15', cents: 1000, trigger: user, again: true, for: { category: 'Privateinlagen', note: 'Wechselgeld' }, waitMs: patience() })).outcome, 'done');
  assert.equal(fake.cash!.length, 2, 'ein zweites Mal nur, wenn der Nutzer es so will');
  logbook.close();
});

test('unklarer Kasseneintrag: hält den nächsten auf und klärt sich beim nächsten Start', async () => {
  set({ lines: [], cash: [], vouchers: [], ignoreClick: true });
  const logbook = newLogbook();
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
  const logbook = newLogbook();
  const [transaction] = await readTransactions(page);
  const result = await assignCategory(page, logbook, { transaction: transaction!, category: 'Privatentnahmen allgemein', trigger: user, reason: '' });
  assert.deepEqual([result.outcome, fake.slow, clicks], ['done', 0, 1]);
  logbook.close();
});

test('private Abbuchung: Kategorie ohne Umsatzsteuer, vorher im Logbuch, danach nachgesehen', async () => {
  set({ vouchers: [], lines: [line('a', '-18,50')] });
  const logbook = newLogbook();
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
    set({ vouchers: [], lines: [suggestedCategory(category, tax)] });
    const [transaction] = await readTransactions(page);
    if (expected) await assert.rejects(book(transaction!), expected);
    else assert.equal((await book(transaction!)).outcome, 'done');
  }

  // Der Klick kam nicht an: Diese Zahlung bleibt liegen, bis es geklärt ist.
  set({ vouchers: [], lines: [line('d', '-5,00'), line('c', '-18,50')], ignoreClick: true });
  const [fourth, third] = await readTransactions(page);
  assert.equal((await book(third!)).outcome, 'unclear');
  await assert.rejects(book(third!), /unklarem Ergebnis in die Quere: Turmfunk, -18,50/);
  await assert.rejects(book({ ...fourth!, name: 'Ganz Anders' }), /nicht mehr so da/, 'eine andere Zahlung hält es nicht auf');
  assert.deepEqual((await resolveMovements(page, logbook, later())).map((r) => r.outcome), ['failed']);
  assert.equal(logbook.unresolvedCategories().length, 0);
  assert.equal(clicks, 1);
  logbook.close();
});

const two = [['Turmfunk', 'T-1', '01.10.2026', '39,90\u00a0€'], ['Turmfunk', 'T-10', '02.10.2026', '39,90\u00a0€', '119,00\u00a0€']];
const shown = ['Turmfunk, T-1, 01.10.2026, 39,90 €', 'Turmfunk, T-10, 02.10.2026, 39,90 €, 119,00 €'];

test('Zuordnung lösen: erst zeigen, was daran hängt, dann ins Logbuch, dann klicken und nachsehen', async () => {
  set({ lines: [line('b', '-1,00'), line('a', '-79,80', { assignment: linked('a', two) })], vouchers: [], slow: 1 });
  const logbook = newLogbook();
  const [open, transaction] = await readTransactions(page);
  assert.deepEqual(await readAssignments(page, transaction!), shown);
  assert.equal(clicks, 0);
  const release = (was: string[], t = transaction!) => releaseTransaction(page, logbook, { transaction: t, was, trigger: user, reason: 'Stimmt nicht.' });
  await assert.rejects(release([shown[0]!]), /inzwischen etwas anderes/);
  await assert.rejects(release([], open!), /ist nicht zugeordnet/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  // Lexware zeigt die Belege nicht immer in derselben Reihenfolge.
  assert.deepEqual(await release([...shown].reverse()), { outcome: 'done', detail: '' });
  assert.equal((await readTransactions(page))[1]!.state, 'open');
  assert.match(showEntry(logbook.list()[0]!), /Turmfunk, -79,80.€[^]*T-10, .* \+ Turmfunk, T-1,.* → Zuordnung gelöst/);
  await assert.rejects(release(shown), /nicht mehr so da/);
  assert.equal(clicks, 1);
  logbook.close();
});

test('lässt Lexware das Lösen nicht zu, steht nichts im Logbuch', async () => {
  set({ lines: [line('a', '-79,80', { assignment: linked('a', two, { locked: true }) })], vouchers: [] });
  const logbook = newLogbook();
  const [transaction] = await readTransactions(page);
  await assert.rejects(releaseTransaction(page, logbook, { transaction: transaction!, was: shown, trigger: user, reason: '' }), /lässt diese Zuordnung nicht lösen/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  logbook.close();
});

test('D5: ist die Zuordnung festgeschrieben, bricht er das Storno ab und sagt warum; nichts bleibt offen', async () => {
  set({ lines: [line('a', '-79,80', { assignment: linked('a', two, { final: true }) })], vouchers: [] });
  const logbook = newLogbook();
  const [transaction] = await readTransactions(page);
  const { outcome, detail } = await releaseTransaction(page, logbook, { transaction: transaction!, was: shown, trigger: user, reason: '' });
  assert.equal(outcome, 'failed');
  assert.match(detail, /festgeschrieben.*stornieren/);
  assert.equal(await page.getByRole('heading', { name: /stornieren/ }).count(), 0);
  assert.deepEqual([clicks, logbook.unresolvedReleases().length], [0, 0]);
  assert.equal((await readTransactions(page))[0]!.state, 'assigned');
  logbook.close();
});

test('unklares Lösen hält ein zweites auf und klärt sich beim nächsten Start', async () => {
  set({ lines: [line('a', '-79,80', { assignment: linked('a', two) })], vouchers: [], ignoreClick: true });
  const logbook = newLogbook();
  const [transaction] = await readTransactions(page);
  const release = () => releaseTransaction(page, logbook, { transaction: transaction!, was: shown, trigger: user, reason: '', waitMs: patience() });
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
  const logbook = newLogbook();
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

const booking = 'Privatentnahmen allgemein';
const voucher = (more: Partial<Fake['vouchers'][number]> = {}) => ({ id: '1', number: 'T-1', cents: 3990, ...more });
const first = async () => (await readTransactions(page))[0]!;
const link = async (logbook: Logbook, voucherIds = ['1'], discountCents = 0) => assignTransaction(page, api, logbook, { transaction: await first(), voucherIds, discountCents, trigger: user, reason: '', waitMs: patience() });
const categorize = async (logbook: Logbook, category = booking, cents?: number) => assignCategory(page, logbook, { transaction: await first(), category, ...(cents === undefined ? {} : { cents }), trigger: user, reason: '', waitMs: patience() });
const release = async (logbook: Logbook) => releaseTransaction(page, logbook, { transaction: await first(), was: shown, trigger: user, reason: '', waitMs: patience() });
test('CSV-Import: ein PayPal-Konto bekommt die verlangte Spalte, aber keine Adressen', async () => {
  set({ lines: [], vouchers: [], wantsMail: true });
  assert.deepEqual(await importTransactions(page, newLogbook(), { account: 'Übungskonto', lines: [typed], trigger: user }), { outcome: 'done', detail: '' });
});

test('zum Einlesen bietet er nur Konten an, die nicht selbst abrufen und deren Namen es einmal gibt', async () => {
  set({ ...fake, twin: false });
  assert.deepEqual(await readFileAccounts(page), ['Übungskonto']);
  set({ ...fake, twin: true });
  assert.deepEqual(await readFileAccounts(page), []);
});

const bringIn = (logbook: Logbook, lines = [typed]) => importTransactions(page, logbook, { account: 'Übungskonto', lines, trigger: user, waitMs: patience() });
const cash = (logbook: Logbook, cents: number, what: Parameters<typeof enterCash>[3]['for']) => enterCash(page, api, logbook, { date: '2026-12-15', cents, trigger: user, waitMs: patience(), for: what });

/** Alles, womit Belegritter an Umsätzen und in der Kasse etwas ändert. */
const ways: Record<string, [() => Fake, (logbook: Logbook) => Promise<unknown>]> = {
  'Beleg zuordnen': [() => ({ lines: [line('a', '-39,90')], vouchers: [voucher()] }), link],
  'Beleg mit Skonto': [() => ({ lines: [line('a', '-195,00')], vouchers: [voucher({ cents: 20_000 })], single: true }), (l) => link(l, ['1'], 500)],
  'vorgeschlagenen Beleg annehmen': [() => ({ lines: [suggestedVoucher('T-1')], vouchers: [voucher()] }), link],
  'Kategorie zuordnen': [() => ({ lines: [line('a', '-18,50')], vouchers: [] }), categorize],
  'vorgeschlagene Kategorie annehmen': [() => ({ lines: [suggestedCategory('Privatentnahmen', 'Keine')], vouchers: [] }), categorize],
  'Zuordnung lösen': [() => ({ lines: [line('a', '-79,80', { assignment: linked('a', two) })], vouchers: [] }), release],
  'Umsätze importieren': [() => ({ lines: [], vouchers: [] }), bringIn],
  'Kasse mit Kategorie': [() => ({ lines: [], vouchers: [], cash: [] }), (l) => cash(l, 1000, { category: 'Privateinlagen', note: '' })],
  'Kasse mit Beleg': [() => ({ lines: [], vouchers: [voucher()], cash: [] }), (l) => cash(l, -3990, { voucherId: '1', reason: '' })],
};
for (const [name, [next, change]] of Object.entries(ways)) test(`${name}: kein Klick ohne Eintrag im Logbuch und keiner, solange an derselben Stelle etwas unklar ist`, async () => {
  set(next());
  const none = newLogbook(new FullLogbook());
  await assert.rejects(change(none), full);
  assert.equal(clicks, 0);
  none.close();
  const logbook = newLogbook();
  // Was sich nicht überschneidet, steht nicht im Weg.
  const other = { status: 'open', grossCents: 100, contact: '', items: [] };
  logbook.intend({ transaction: { id: 'früher', date: '2026-10-01', name: 'Turmfunk', purpose: '', cents: -1 }, category: booking, subject: '', trigger: user, reason: '' });
  logbook.intend({ voucherId: 'anderer', subject: '', before: other, after: { ...other, status: 'paid' }, paidBy: 'früher', trigger: user, reason: '' });
  const same = fake.lines[0], how = { subject: 'Von vorhin', trigger: user, reason: '' };
  const crashed = logbook.intend(same ? { transaction: { ...(await first()) }, category: booking, ...how } : { place: fake.cash ? 'cash' : 'bank', lines: [], ...how });
  await assert.rejects(change(logbook), /unklarem Ergebnis in die Quere: Von vorhin\./);
  assert.equal(clicks, 0);
  // Ist es geklärt, geht derselbe Weg auf. Sonst bewiese das Anhalten davor nichts.
  logbook.conclude(crashed, 'failed');
  await change(logbook);
  assert.deepEqual([clicks, logbook.list().length], [1, 4]);
  logbook.close();
});

test('zeigt das Fenster einen anderen Umsatz als den gemeinten, klickt er nicht', async () => {
  const logbook = newLogbook();
  for (const shows of [{ name: 'Burgbank' }, { name: 'Turm...' }, { date: '13.10.2026' }, { amount: '-39,91\u00a0€' }]) for (const change of [link, categorize]) {
    set({ lines: [line('a', '-39,90')], vouchers: [voucher()], shows });
    await assert.rejects(change(logbook), /anderer Umsatz im Fenster/, JSON.stringify(shows));
  }
  for (const other of [{ date: '13.10.2026' }, { amount: '-79,81\u00a0€' }]) {
    set({ lines: [line('a', '-79,80', { assignment: linked('a', two, other) })], vouchers: [] });
    await assert.rejects(release(logbook), /anderer Umsatz im Fenster/, JSON.stringify(other));
  }
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  logbook.close();
});

test('einen langen Namen kürzt das Fenster, und ohne Namen zeigt es Striche: Beides ist derselbe Umsatz', async () => {
  for (const [name, inWindow] of [['Turmfunk Telekommunikation und Signale', 'Turmfunk Telekomm...'], ['zahlung@turmfunk.example', '---']] as const) {
    const logbook = newLogbook();
    set({ lines: [line('a', '-39,90', { name })], vouchers: [voucher()], shows: { name: inWindow } });
    assert.equal((await link(logbook)).outcome, 'done', name);
    logbook.close();
  }
});

test('hat ein Beleg danach einen anderen Stand als bezahlt, oder kommt nur einer von zweien an, ist es kein Erfolg', async () => {
  const lines = [line('a', '-79,80')], vouchers = () => [voucher(), voucher({ id: '2', number: 'T-2' })];
  const other = newLogbook();
  set({ lines: [line('a', '-39,90')], vouchers: [voucher()], becomes: 'voided' });
  const { outcome, detail } = await link(other);
  assert.equal(outcome, 'unclear');
  assert.match(detail, /In Lexware steht etwas anderes/);
  assert.equal(other.list()[0]!.outcome, 'unclear');
  other.close();
  const half = newLogbook();
  set({ lines, vouchers: vouchers(), onlyFirst: true });
  assert.equal((await link(half, ['1', '2'])).outcome, 'unclear');
  assert.deepEqual([half.list().map((e) => e.outcome), clicks], [['done', 'unclear'], 1]);
  half.close();
});

test('rechnet Lexware einen Rest vor, obwohl die Belege aufgehen, klickt er nicht', async () => {
  const logbook = newLogbook();
  set({ lines: [line('a', '-39,90')], vouchers: [voucher()], extraCents: 1 });
  await assert.rejects(link(logbook), /offenen Rest/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  logbook.close();
});

test('ein Ausgang bezahlt nur eine Eingangsrechnung und ein Eingang nur eine eigene Rechnung, Gutschriften gehen gar nicht', async () => {
  const logbook = newLogbook();
  for (const [type, amount] of [['salesinvoice', '-39,90'], ['purchaseinvoice', '39,90'], ['purchasecreditnote', '-39,90'], ['purchasecreditnote', '39,90'], ['salescreditnote', '39,90']] as const) {
    set({ lines: [line('a', amount)], vouchers: [voucher({ type })] });
    await assert.rejects(link(logbook), /Diese Belegart/, `${type} ${amount}`);
  }
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  logbook.close();
});

test('dieselbe Nummer bei zwei Lieferanten: Es zählt die Zeile mit dem richtigen Betrag', async () => {
  const logbook = newLogbook();
  set({ lines: [line('a', '-39,90')], vouchers: [voucher({ id: 'x', cents: 100 }), voucher()] });
  assert.equal((await link(logbook)).outcome, 'done');
  assert.deepEqual(fake.vouchers.map((v) => v.status), [undefined, 'paid']);
  logbook.close();
});

test('nach einer Belegnummer mit zwei Zeichen sucht Lexware nicht: Er sagt es sofort und klickt nicht', async () => {
  const logbook = newLogbook();
  set({ lines: [line('a', '-39,90')], vouchers: [voucher({ number: 'T1' })], cash: [] });
  await assert.rejects(assignTransaction(page, api, logbook, { transaction: await first(), voucherIds: ['1'], trigger: user, reason: '' }), /kurzen Belegnummer T1 sucht Lexware nicht/);
  await assert.rejects(cash(logbook, -3990, { voucherId: '1', reason: '' }), /kurzen Belegnummer T1/);
  assert.equal(await page.getByRole('dialog').count(), 0, 'das Fenster ist wieder zu');
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  logbook.close();
});

test('zeichnet ein langsamer Rechner die Liste erst, wenn er schon weitergerollt ist, holt er die übersprungenen Zeilen nach', async () => {
  const lines = Array.from({ length: 60 }, (_, i) => line(`n${i}`, '-1,00'));
  set({ perPage: 30, lines, vouchers: [], drawMs: 900 });
  assert.deepEqual((await readTransactions(page)).map((t) => t.id).toSorted(), lines.map((l) => l.id).toSorted());
});

test('nennt der Zähler mehr Zeilen, als zu lesen sind, hält er an', async () => {
  set({ lines: [line('a', '-1,00'), line('b', '-2,00')], vouchers: [], missing: 1 });
  await assert.rejects(readTransactions(page), /2 statt 3 Zeilen/);
});

test('die Automatik von Lexware schaltet er nie ein, auch wenn es nach dem Annehmen danach fragt', async () => {
  const logbook = newLogbook();
  set({ vouchers: [], lines: [suggestedCategory('Privatentnahmen', 'Keine', "offerAutomation('e')")] });
  assert.deepEqual(await categorize(logbook), { outcome: 'done', detail: '' });
  assert.deepEqual([automated, clicks], [0, 1]);
  logbook.close();
});

test('das Feld heißt mal „Konto“ und mal „Kategorie“, und es zeigt nur drei Treffer', async () => {
  const logbook = newLogbook();
  set({ vouchers: [], lines: [line('a', '-18,50')], field: 'Kategorie' });
  assert.equal((await categorize(logbook)).outcome, 'done');
  set({ vouchers: [], lines: [line('b', '-18,50')] });
  await assert.rejects(categorize(logbook, 'Zollgebühren'), /nur drei ähnliche Kategorien/);
  assert.deepEqual([clicks, logbook.list().length], [0, 1]);
  logbook.close();
});

test('bucht Lexware den ganzen Umsatz statt des Teils, ist es kein Erfolg', async () => {
  const logbook = newLogbook();
  set({ lines: [line('a', '-47,11')], vouchers: [], whole: true });
  assert.equal((await categorize(logbook, booking, -1500)).outcome, 'unclear');
  assert.deepEqual((await resolveMovements(page, logbook, later())).map((r) => r.outcome), ['failed']);
  logbook.close();
});

test('bleibt nach dem Lösen noch ein Teil zugeordnet, ist es kein Erfolg', async () => {
  const logbook = newLogbook();
  set({ lines: [line('a', '-79,80', { assignment: linked('a', two) })], vouchers: [], leaves: partly('a', 3990) });
  assert.equal((await release(logbook)).outcome, 'unclear');
  logbook.close();
});

test('mehr als fünf Zuordnungen zeigt Lexware nicht auf einmal: Dann löst er nichts', async () => {
  const logbook = newLogbook();
  set({ lines: [line('a', '-79,80', { assignment: linked('a', Array.from({ length: 6 }, (_, i) => ['Turmfunk', `T-${i}`, '13,30\u00a0€'])) })], vouchers: [] });
  await assert.rejects(readAssignments(page, await first()), /mehr als fünf Zuordnungen/);
  await assert.rejects(release(logbook), /mehr als fünf Zuordnungen/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  logbook.close();
});

test('CSV-Import: Gibt es das Konto zweimal oder erkennt Lexware mehr Zeilen als geschrieben, importiert er nicht', async () => {
  const logbook = newLogbook();
  set({ lines: [], vouchers: [], twin: true });
  await assert.rejects(bringIn(logbook), /gibt es mehrfach/);
  set({ lines: [], vouchers: [], surplus: 1 });
  await assert.rejects(bringIn(logbook), /Anzahl der erkannten Umsätze/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  logbook.close();
});

test('CSV-Import: Was vorher schon auf einem anderen Konto stand, zählt nicht als angekommen, und ein Teil auch nicht', async () => {
  const twin = line('z', '-7,90', { date: '15.12.2026', name: typed.name, purpose: typed.purpose, account: 'Zweitkonto' });
  const lost = newLogbook();
  set({ lines: [twin], vouchers: [], ignoreClick: true });
  assert.equal((await bringIn(lost)).outcome, 'unclear');
  lost.close();
  const arrived = newLogbook();
  set({ lines: [twin], vouchers: [] });
  assert.equal((await bringIn(arrived)).outcome, 'done');
  arrived.close();
  const half = newLogbook();
  set({ lines: [], vouchers: [], onlyFirst: true });
  const { outcome, detail } = await bringIn(half, [typed, { ...typed, name: 'Kino' }]);
  assert.equal(outcome, 'unclear');
  assert.match(detail, /etwas anderes als erwartet/);
  half.close();
});

test('Kasse: solange Lexware dort noch etwas verarbeitet, trägt er nichts ein', async () => {
  const logbook = newLogbook();
  set({ lines: [], vouchers: [], cash: [], processing: true });
  await assert.rejects(cash(logbook, 1000, { category: 'Privateinlagen', note: '' }), /verarbeitet gerade noch eine andere Buchung/);
  assert.deepEqual([clicks, logbook.list().length], [0, 0]);
  logbook.close();
});

test('Teilabgleich: Der Beleg ist bezahlt, der Mehrbetrag bleibt offen und lässt sich gleich weiter zuordnen', async () => {
  const logbook = newLogbook();
  const over = async (overCents: number, voucherIds = ['1'], transaction?: Transaction) => assignTransaction(page, api, logbook, { transaction: transaction ?? (await readTransactions(page))[0]!, voucherIds, overCents, trigger: user, reason: 'Zu viel gezahlt.' });
  set({ lines: [line('a', '-100,00')], vouchers: [{ id: '1', number: 'T-1', cents: 8000 }, { id: '2', number: 'T-2', cents: 1000 }], slow: 1 });
  await assert.rejects(over(1000), /nicht genau den gezahlten Betrag/);
  await assert.rejects(over(1000, []), /nicht aufteilen/);
  await assert.rejects(over(2000, ['1', '2']), /nicht genau den gezahlten Betrag/);
  assert.equal(logbook.list().length, 0);
  assert.deepEqual(await over(2000), { outcome: 'done', detail: '' });
  const [rest] = await readTransactions(page);
  assert.deepEqual([rest!.state, rest!.openCents, clicks], ['partial', -2000, 1]);
  assert.equal((logbook.list()[0] as { leftCents?: number }).leftCents, -2000);
  assert.deepEqual(await assignCategory(page, logbook, { transaction: rest!, category: 'Durchlaufende Posten', trigger: user, reason: '' }), { outcome: 'done', detail: '' });
  assert.equal((await readTransactions(page))[0]!.state, 'assigned');

  set({ lines: [line('b', '-100,00')], vouchers: [{ id: '1', number: 'T-1', cents: 5000 }, { id: '2', number: 'T-2', cents: 1000 }] });
  assert.deepEqual(await over(4000, ['1', '2']), { outcome: 'done', detail: '' });
  assert.equal((await readTransactions(page))[0]!.openCents, -4000);

  set({ lines: [suggestedVoucher('T-1')], vouchers: [{ id: '1', number: 'T-1', cents: 1000 }] });
  const suggested = (await readTransactions(page))[0]!;
  await assert.rejects(assignTransaction(page, api, newLogbook(), { transaction: suggested, voucherIds: ['1'], trigger: user, reason: '', overCents: Math.abs(suggested.cents) - 1000 }), /schlägt für diesen Umsatz selbst etwas vor/);
  logbook.close();
});

test('Sammelauszahlung: Rechnungen, Erstattung und Gebührenbeleg zusammen, der Rest als Gebühr', async () => {
  const pay = async (ids: string[], cents: number, tax: 'with' | 'without' = 'with', logbook = newLogbook()) => assignTransaction(page, api, logbook, { transaction: (await readTransactions(page))[0]!, voucherIds: ids, fee: { cents, tax }, trigger: user, reason: 'Auszahlung.' });
  const vouchers = () => [{ id: '1', number: 'R-1', cents: 8000, type: 'salesinvoice' }, { id: '2', number: 'R-2', cents: 6000, type: 'salesinvoice' }, { id: '3', number: 'G-1', cents: 2000, type: 'salescreditnote' }, { id: '4', number: 'S-1', cents: 500, type: 'purchaseinvoice' }];
  for (const [tax, value] of [['with', 'PAYMENT_FEE_VST'], ['without', 'PAYMENT_FEE']] as const) {
    set({ lines: [line('a', '135,00')], vouchers: vouchers() });
    assert.deepEqual(await pay(['1', '2'], 500, tax), { outcome: 'done', detail: '' });
    assert.deepEqual([chosenReason, clicks], [value, 1]);
  }
  set({ lines: [line('a', '115,00')], vouchers: vouchers(), dust: true });
  await assert.rejects(pay(['1', '2', '3'], 0), /nicht genau den gezahlten Betrag/);
  await assert.rejects(pay(['3', '1', '2', '4'], 0), /nicht aufteilen/, 'vorn steht eine Rechnung');
  const logbook = newLogbook();
  assert.deepEqual(await pay(['1', '2', '3', '4'], 0, 'with', logbook), { outcome: 'done', detail: '' });
  assert.deepEqual(logbook.list().map((e) => ('after' in e ? (e.after as { status: string }).status : '')).sort(), ['paid', 'paid', 'paid', 'paidoff']);
  set({ lines: [line('a', '80,00')], vouchers: vouchers() });
  await assert.rejects(pay(['1', '2'], 6000), /nicht aufteilen/, 'eine zu hohe Gebühr');
  assert.equal(clicks, 0);
});

test('Rechnung und Gutschrift verrechnet: beide zusammen, zuerst die Rechnung', async () => {
  for (const [amount, types] of [['-60,00', ['purchaseinvoice', 'purchasecreditnote']], ['60,00', ['salesinvoice', 'salescreditnote']]] as const) {
    const logbook = newLogbook();
    set({ lines: [line('a', amount)], vouchers: [{ id: '1', number: 'R-1', cents: 8000, type: types[0] }, { id: '2', number: 'G-1', cents: 2000, type: types[1] }] });
    const pay = async (ids: string[]) => assignTransaction(page, api, logbook, { transaction: (await readTransactions(page))[0]!, voucherIds: ids, trigger: user, reason: 'Verrechnet.' });
    await assert.rejects(pay(['1']), /nicht genau den gezahlten Betrag/);
    assert.deepEqual(await pay(['2', '1']), { outcome: 'done', detail: '' });
    assert.equal(clicks, 1);
    assert.deepEqual(logbook.list().map((e) => ('after' in e ? (e.after as { status: string }).status : '')).sort(), ['paid', 'paidoff']);
    logbook.close();
  }
});

test('Mahngebühr: Der Kunde zahlt sie mit, und Lexware bekommt genau diesen Grund', async () => {
  const logbook = newLogbook(), pay = async (dunningCents: number) => assignTransaction(page, api, logbook, { transaction: (await readTransactions(page))[0]!, voucherIds: ['1'], dunningCents, trigger: user, reason: 'Mit Gebühr.' });
  set({ lines: [line('a', '85,00')], vouchers: [{ id: '1', number: 'R-1', cents: 8000, type: 'salesinvoice' }] });
  await assert.rejects(pay(400), /nicht genau den gezahlten Betrag/);
  await assert.rejects(pay(9000), /Mahngebühr nicht buchen/);
  assert.deepEqual(await pay(500), { outcome: 'done', detail: '' });
  assert.deepEqual([chosenReason, clicks], ['DUNNING_COST', 1]);
});

test('lädt die Liste beim Nachsehen einmal nicht richtig, sieht er noch einmal nach', async () => {
  let looks = 0;
  const result = await lookAgain(10_000, 'fehlt', async () => { if (++looks === 1) throw new Error('50 statt 100 Zeilen gelesen'); return { outcome: 'done', detail: '' }; });
  assert.deepEqual([result.outcome, looks], ['done', 2]);
  for (const error of [new Stopped(), new NotSignedIn('Abgemeldet.'), new Error('Target page, context or browser has been closed')]) await assert.rejects(lookAgain(10_000, 'fehlt', async () => { throw error; }), (e) => e === error);
});

test('klärt das Nachsehen zum ersten Beleg auch den zweiten, schließt er ihn nicht noch einmal ab', async (t) => {
  const logbook = new Logbook(':memory:');
  t.after(() => { logbook.close(); });
  logbook.whenUnclear = async () => { for (const e of logbook.open()) logbook.conclude(e.id, 'done'); return { outcome: 'done', detail: '' }; };
  const open = { status: 'open', grossCents: 100, contact: 'Zugbrücke', items: [] }, due = ['a', 'b'].map((id) => ({ id, number: id, name: 'Zugbrücke', openCents: 100, before: open, after: { ...open, status: 'paid' } }));
  const api = { get: async () => { throw new Stopped(); } } as unknown as Parameters<typeof pay>[0];
  assert.deepEqual(await pay(api, logbook, due as unknown as Parameters<typeof pay>[2], { trigger: { kind: 'user', device: 'desktop' }, reason: 'Test', waitMs: 0 }, async () => {}), { outcome: 'done', detail: '' });
  assert.deepEqual(logbook.list().map((e) => e.outcome), ['done', 'done']);
});
