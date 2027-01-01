import { outgoCategories } from './categories.ts';
import type { BrowserContext } from 'playwright-core';
import { euro } from '../core/decide.ts';
import { privateAccount } from '../core/privatePayments.ts';
import { feeAccount, loanAccounts, taxes } from '../core/withoutReceipt.ts';
import { passAccount } from '../core/returned.ts';
import { privateCash } from '../core/cash.ts';
import { tipsCategory } from '../core/takings.ts';
import { transitAccount } from '../core/transit.ts';
import { german } from '../core/day.ts';
import { practiceId, type PracticeLexware } from './practiceLexware.ts';

const style = `body{font:16px/1.5 system-ui,sans-serif;margin:0;color:#222;background:#f4f4f8}header{background:#c9effa;padding:10px 24px}main{padding:16px 24px}h4,p{margin:0;font-size:1em}
[role=row]{display:grid;grid-template-columns:1fr 120px 200px;gap:16px;padding:12px;background:#fff;border-bottom:1px solid #ddd}[role=row] p{color:#555}[role=row] div>p:first-child{color:#222;font-weight:600}
[data-field=amount]{text-align:right}.link{color:#12707f;cursor:pointer}[role=dialog]{position:fixed;inset:60px 15%;overflow:auto;background:#fff;padding:24px;box-shadow:0 8px 40px #0005;border-radius:12px}
button{font:inherit;padding:6px 14px;margin:4px;border:1px solid #888;border-radius:18px;background:#fff}#go{background:#12707f;color:#fff}td{padding:8px;border-bottom:1px solid #eee}input:not([type]){font:inherit;padding:6px;margin:4px 0}[role=option]{padding:6px;background:#f4f4f8}`;

const frame = (heading: string, body: string) => `<!doctype html><html lang="de"><meta charset="utf-8"><title>Übungsbetrieb</title><style>${style}</style><header>Übungsbetrieb: Diese Seite ist nachgebaut. Nichts davon geht ins Netz.</header><main><h1>${heading}</h1>${body}</main></html>`;

/** Die Seite „Umsätze“ mit dem Fenster zum Zuordnen, so weit Belegritter sie bedient. */
function transactionsPage(lexware: PracticeLexware): string {
  const amount = (cents: number) => euro(cents).replace(/\s/g, '\u00a0');
  const rows = lexware.lines.map((l) => ({ ...l, date: german(l.date), amount: amount(l.cents), rest: l.openCents ?? l.cents, vouchers: lexware.payable(l.cents).map((v) => ({ ...v, amount: amount(v.cents) })) }));
  // Namen von hochgeladenen Belegen stehen in den Daten. Als Text eingesetzt, können sie auf der Seite nichts auslösen.
  const data = JSON.stringify({ rows, categories: [[`${privateAccount} (2100)`, 0], [`${privateCash.in} (2180)`, 0], [`${feeAccount} (6855)`, 19], [`${transitAccount} (1460)`, 0], [`${passAccount} (1370)`, 0], [`${loanAccounts.interest} (7320)`, 19], [`${loanAccounts.repayment} (3150)`, 0], ...Object.values(taxes).map((t) => [t.category, 0])] }).replaceAll('<', '\\u003c');
  return frame('Umsätze', `<div role="grid" id="grid"></div><p id="count"></p><div id="window"></div>
<script>
const { rows, categories } = ${data};
const make = (tag, attributes = {}, ...children) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attributes)) k.startsWith('on') ? e[k] = v : e.setAttribute(k, v); e.append(...children); return e; };
const money = (cents) => (cents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 }) + ' €';
const plain = (cents) => money(Math.abs(cents)).slice(0, -2);
const links = (l) => l.linked.length + (l.linked.length === 1 ? ' Zuordnung' : ' Zuordnungen');
const box = document.querySelector('#window');
document.querySelector('#count').textContent = rows.length ? '1–' + rows.length + ' von ' + rows.length : '0–0 von 0';
const draw = () => document.querySelector('#grid').replaceChildren(...rows.map((l) => make('div', { role: 'row', 'data-id': l.id },
  make('div', { 'data-field': 'recipientOrSenderName' }, make('p', {}, l.name), make('p', {}, l.date), make('p', {}, l.purpose)), make('div', { 'data-field': 'amount' }, make('h4', {}, l.amount)),
  make('div', { 'data-field': 'account' }, make('span', { 'aria-label': l.account })),
  make('div', { 'data-field': 'assignment' }, l.assigned ? make('p', { class: 'link', onmouseenter: (e) => { e.target.textContent = 'Mehr Details'; }, onmouseleave: (e) => { e.target.textContent = links(l); }, onclick: () => details(l) }, links(l)) : l.rest !== l.cents ? make('div', {}, make('p', { class: 'link', onclick: () => again(l) }, links(l)), make('p', {}, 'noch offen ' + money(l.rest))) : make('p', { class: 'link', onclick: () => show(l) }, 'Manuell zuordnen')))));
draw();
const head = (l, title = 'Umsatz zuordnen') => [make('h2', {}, title), make('button', { 'aria-label': 'Schließen', onclick: () => box.replaceChildren() }, '×'), make('h4', {}, l.name), make('h4', {}, l.amount), make('p', {}, l.date), make('p', {}, l.purpose)];
const attached = (l) => [make('h4', {}, links(l)), make('button', { onclick: async () => { await fetch('/uebung', { method: 'POST', body: JSON.stringify({ line: l.id, release: true }) }); location.reload(); } }, 'Zuordnungen auflösen'),
  ...l.linked.flatMap((a) => [make('p', {}, a.number ?? a.category), make('h4', {}, money(a.cents))]), make('p', {}, 'Bereits zugeordnet:'), make('p', {}, money(l.linked.reduce((s, a) => s + a.cents, 0)))];
function details(l) { box.replaceChildren(make('div', { role: 'dialog' }, ...head(l, 'Zuordnung'), ...attached(l))); }
function again(l) { box.replaceChildren(make('div', { role: 'dialog' }, ...head(l), ...attached(l), make('button', { onclick: () => show(l) }, 'Weitere Zuordnung'))); }
function show(l) {
  const chosen = new Set(); let gap = 0;
  const summary = make('p'), why = make('div'), list = make('tbody');
  const count = () => {
    const picked = l.vouchers.filter((v) => chosen.has(v.number)); gap = picked.reduce((s, v) => s + (v.minus ? -v.cents : v.cents), 0) - Math.abs(l.rest);
    summary.textContent = picked.length + (picked.length === 1 ? ' gewählter Beleg ' : ' gewählte Belege ') + (gap === 0 || picked.length === 0 ? 'Noch offen: ' : (gap > 0 ? 'Zu wenig ' : 'Zu viel ') + (l.cents < 0 ? 'gezahlt: ' : 'erhalten: ')) + money(Math.abs(gap));
  };
  const find = (text) => list.replaceChildren(...l.vouchers.filter((v) => v.number.startsWith(text)).map((v) => {
    const tick = make('input', { type: 'checkbox', onchange: () => { tick.checked ? chosen.add(v.number) : chosen.delete(v.number); count(); } });
    return make('tr', {}, make('td', {}, tick), make('td', {}, make('p', {}, v.number)), make('td', {}, v.name), make('td', { 'data-testid': 'vouchers-amount' }, make('h4', {}, v.amount)));
  }));
  const field = make('input', { role: 'combobox', 'aria-label': 'Konto', oninput: () => options.replaceChildren(...categories.filter(([name]) => name.startsWith(field.value)).map(([name, rate]) => make('div', { role: 'option', onclick: () => { field.value = name; setTax(rate); options.replaceChildren(); } }, name))) });
  const options = make('div'), tax = make('input', { 'data-testid': 'taxRate-select', type: 'hidden' }), rates = make('div'), sum = make('input', { name: 'voucherAmount', 'aria-label': 'Betrag', value: plain(l.rest) });
  const rateName = (rate) => (rate ? rate + '%' : 'Keine');
  const taxButton = make('div', { role: 'combobox', 'aria-label': 'Steuer', class: 'link', onclick: () => rates.replaceChildren(...[19, 7, 0].map((rate) => make('div', { role: 'option', onclick: () => { setTax(rate); rates.replaceChildren(); } }, rateName(rate)))) });
  const setTax = (rate) => { tax.value = String(rate); taxButton.textContent = rateName(rate); };
  const vouchers = make('div', {}, make('input', { placeholder: 'Erfasste Belege', oninput: (e) => find(e.target.value) }), make('table', {}, list), summary), account = make('div', { hidden: '' }, field, options, make('div', {}, taxButton, tax, rates), sum);
  const turn = (one, other) => () => { one.hidden = false; other.hidden = true; };
  const save = async () => {
    if (!field.value && chosen.size === 0) return;
    if (!field.value && gap !== 0 && !why.querySelector(':checked')) return why.replaceChildren(make('h4', {}, 'Differenz festgestellt'), ...(gap > 0 ? [['CASH_DISCOUNT', 'Skonto'], ['NONE', 'Teilabgleich'], ['PAYMENT_FEE', 'Gebühr des Zahlungsverkehrs ohne Steuer'], ['PAYMENT_FEE_VST', 'Gebühr des Zahlungsverkehrs mit Steuer']] : [['NONE', 'Teilabgleich'], ...(l.cents > 0 ? [['DUNNING_COST', 'Mahngebühr']] : [])]).map(([value, name]) => make('label', {}, make('input', { type: 'radio', name: 'why', value }), ' ' + name)));
    const whole = why.querySelector(':checked')?.value === 'DUNNING_COST', lack = gap > 0 && why.querySelector(':checked')?.value === 'NONE';
    const part = field.value ? Math.round(Number(sum.value.replaceAll('.', '').replace(',', '.')) * 100) : undefined;
    if (field.value && !(part > 0 && part <= Math.abs(l.rest))) return;
    await fetch('/uebung', { method: 'POST', body: JSON.stringify({ line: l.id, numbers: field.value ? [] : [...chosen], part: part && part * -Math.sign(l.cents), category: field.value, whole, lack }) });
    if (lack) return location.reload();
    l.linked.push(...(part ? [{ category: field.value, cents: part }] : l.vouchers.filter((v) => chosen.has(v.number)).map(({ number, cents }) => ({ number, cents }))));
    // Was bezahlt ist, steht bei keinem anderen Umsatz mehr zur Wahl.
    for (const r of rows) if (r.cents < 0 === l.cents < 0) r.vouchers = r.vouchers.filter((v) => !chosen.has(v.number));
    if (part && part < Math.abs(l.rest)) l.rest -= part * Math.sign(l.cents); else if (!field.value && gap < 0 && !whole) l.rest = -gap * Math.sign(l.cents); else l.assigned = true;
    box.replaceChildren(); draw();
  };
  find('');
  box.replaceChildren(make('div', { role: 'dialog' }, ...head(l),
    make('button', { role: 'tab', onclick: turn(vouchers, account) }, 'Beleg wählen'), make('button', { role: 'tab', onclick: turn(account, vouchers) }, 'Kategorie wählen'), vouchers, account, why, make('button', { id: 'go', onclick: save }, 'Zuordnen')));
}
</script>`);
}

/** Das Kassenbuch mit dem Fenster für einen neuen Eintrag. */
function cashPage(lexware: PracticeLexware): string {
  const book = lexware.cashBook;
  if (!book) return frame('Kassenbuch', '<button>Kassenbuch eröffnen</button>');
  const amount = (cents: number) => euro(cents).replace(/\s/g, '\u00a0');
  const data = JSON.stringify({
    rows: book.rows.map((r) => ({ ...r, date: german(r.date), amount: amount(r.cents) })), vouchers: [-1, 1].map((side) => lexware.payable(side).filter((v) => !v.minus).map((v) => ({ ...v, side, amount: amount(v.cents) }))).flat(),
    categories: [[`${privateAccount} (2100)`, 0], [`${privateCash.in} (2180)`, 0], [`${transitAccount} (1460)`, 0], [`${tipsCategory} (1590)`, 0], ...outgoCategories.filter((c) => ![transitAccount, tipsCategory].includes(c)).map((c) => [c, 19])],
  }).replaceAll('<', '\\u003c');
  return frame('Kassenbuch', `<div><h2>Aktueller Bestand</h2><h2>${amount(book.balance)}</h2></div><button onclick="dialog.hidden = false">Buchung erfassen</button><p>${book.rows.length ? `1–${book.rows.length} von ${book.rows.length}` : 'Es wurden keine Buchungen gefunden.'}</p><div id="rows"></div>
<div role="dialog" id="cancel" hidden><h2>Kassenbucheintrag stornieren</h2><textarea name="voidedReason"></textarea><button onclick="if (this.previousSibling.value) fetch('/uebung', { method: 'POST', body: JSON.stringify({ cancel: gone }) }).then(() => location.reload())">Stornieren</button></div>
<div role="dialog" id="dialog" hidden><button aria-label="Schließen" onclick="dialog.hidden = true">×</button><button role="tab" onclick="turn(true)">Mit Beleg</button><button role="tab" onclick="turn(false)">Mit Kategorien</button>
<p><label><input type="radio" name="kind" value="1" checked onchange="kind()">Einnahme</label> <label><input type="radio" name="kind" value="-1" onchange="kind()">Ausgabe</label></p>
<p>${['Tag', 'Monat', 'Jahr'].map((n) => `<input class="part" role="spinbutton" aria-label="${n}" size="4" onfocus="this.value = ''" oninput="day.value = [...document.querySelectorAll('.part')].map((e) => e.value).join('.')">`).join(' ')}<input id="day" type="hidden" aria-hidden="true"></p>
<div id="with"><input placeholder="Nach Beleg suchen..." oninput="list(this.value)"><table><tbody id="found"></tbody></table></div>
<div id="without" hidden><input id="account" role="combobox" aria-label="Konto" oninput="offer()"><div id="options"></div><input id="tax" type="hidden" data-testid="cashBoxVoucherItems.0.taxRate-select"><input name="cashBoxVoucherItems.0.amount" aria-label="Betrag" id="sum"><textarea id="note" placeholder="Notiz eingeben..."></textarea></div><button id="go" onclick="save()">Einnahme erfassen</button></div>
<script>
const { rows, vouchers, categories } = ${data};
const make = (tag, attributes = {}, ...children) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attributes)) k.startsWith('on') ? e[k] = v : e.setAttribute(k, v); e.append(...children); return e; };
const cell = (field, text) => make('div', { 'data-field': field }, make('p', {}, text));
const by = (id) => document.getElementById(id), side = () => Number(document.querySelector('[name=kind]:checked').value);
let picked, gone;
by('rows').replaceChildren(...rows.map((r) => make('div', { role: 'row', 'data-id': r.id }, make('div', {}, cell('voucherDate', r.date), cell('postingCategoryId', r.category), cell('note', r.note)), cell('totalGrossAmount', r.amount), make('button', { 'aria-label': 'Mehr', onclick: (e) => e.target.after(make('div', { role: 'menuitem', onclick: () => { gone = r.id; by('cancel').hidden = false; } }, 'Stornieren')) }, '⋮'))));
function list(text) { by('found').replaceChildren(...vouchers.filter((v) => v.side === side() && v.number.startsWith(text)).map((v) => make('tr', {}, make('td', {}, make('input', { type: 'radio', name: 'voucher', onchange: () => { picked = v; } })), make('td', {}, make('p', {}, v.number)), make('td', { 'data-testid': 'vouchers-amount' }, make('div', {}, v.amount))))); }
function kind() { picked = undefined; list(''); by('go').textContent = side() < 0 ? 'Ausgabe erfassen' : 'Einnahme erfassen'; }
function turn(voucher) { by('with').hidden = !voucher; by('without').hidden = voucher; kind(); }
function offer() { by('options').replaceChildren(...categories.filter(([name]) => name.startsWith(by('account').value)).map(([name, tax]) => make('div', { role: 'option', onclick: () => { by('account').value = name; by('tax').value = String(tax); by('options').replaceChildren(); } }, name))); }
async function save() {
  const cents = picked ? picked.cents : Math.round(Number(by('sum').value.replaceAll('.', '').replace(',', '.')) * 100);
  if (!by('day').value || !cents) return;
  await fetch('/uebung', { method: 'POST', body: JSON.stringify({ cash: { date: by('day').value.split('.').reverse().join('-'), cents: side() * cents, ...(picked ? { number: picked.number } : { category: by('account').value, note: by('note').value }) } }) });
  by('dialog').hidden = true;
}
kind();
</script>`);
}

/** Ein Beleg mit dem Fenster, in dem er als privat bezahlt erfasst wird, und dem, in dem sich das zurücknehmen lässt. */
function receiptPage(lexware: PracticeLexware, id: string): string {
  const { number, cents, open, paidOn, sold } = lexware.receipt(id), safe = number.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  if (sold) return frame(safe, open ? `<button>Zahlung erfassen</button> <a href="#" class="btn-link dropdown-toggle" onclick="menu.hidden = false">Mehr</a><ul id="menu" hidden><li><a href="#" onclick="loss.hidden = false; menu.hidden = true">Forderung ausbuchen</a></li></ul><iframe id="loss" hidden src="/reversal/irrecoverablereceivables/?voucherId=${encodeURIComponent(id)}" width="600" height="320"></iframe>` : '<p>bezahlt</p>');
  return frame(safe, open ? `<button onclick="pay.hidden = false">Zahlung erfassen</button><div class="modal-content" id="pay" hidden><h3>Zahlung für ${safe} erfassen</h3><label>Privat</label><p><input id="postingDate"></p><p><input id="amount" value="${euro(cents).replace(/\s*€/, '')}"></p>
<button onclick="fetch('/uebung', { method: 'POST', body: JSON.stringify({ paid: '${encodeURIComponent(id)}', day: postingDate.value.split('.').reverse().join('-') }) }).then(() => location.reload())">Zahlung erfassen</button></div>` : `<p>bezahlt</p>${paidOn ? `<dl><dt>${german(paidOn)}</dt><dd>${euro(cents)} <i class="grld-icon grld-icon-trash" onclick="undo.hidden = false">x</i></dd></dl><div class="modal-content" id="undo" hidden><h3>Zahlung löschen</h3><button onclick="fetch('/uebung', { method: 'POST', body: JSON.stringify({ unpaid: '${encodeURIComponent(id)}' }) }).then(() => location.reload())">Löschen</button></div>` : ''}`);
}

/** Das Fenster „Forderung ausbuchen“, das Lexware in die Rechnung einbettet. */
function lossPage(lexware: PracticeLexware, id: string): string {
  const { number, cents } = lexware.receipt(id);
  return frame('Uneinbringliche Forderung ausbuchen', `<div role="dialog"><p>Möchtest du den offenen Posten über ${euro(cents)} zu Beleg ${number.replace(/[^\w .-]/g, '')} als Forderungsverlust ausbuchen?</p><p><label>Buchungsdatum <input></label></p><p><label>Beschreibung (empfohlen) <textarea></textarea></label></p>
<button onclick="fetch('/uebung', { method: 'POST', body: JSON.stringify({ lost: '${encodeURIComponent(id)}' }) }).then(() => parent.location.reload())">ausbuchen</button></div>`);
}

/** Beantwortet jede Anfrage des Fensters selbst. Keine erreicht Lexware oder das Netz. */
export async function servePractice(context: BrowserContext, lexware: PracticeLexware): Promise<void> {
  await context.route('**/*', async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (pathname === '/uebung' && request.method() === 'POST') {
      const { line, numbers = [], part, category, whole, lack, release, paid, day = '', unpaid, lost, cash, cancel } = request.postDataJSON() as { line: string; numbers?: string[]; part?: number; category?: string; whole?: boolean; lack?: boolean; release?: boolean; paid?: string; day?: string; unpaid?: string; lost?: string; cancel?: string; cash?: Parameters<PracticeLexware['enterCash']>[0] };
      if (cash) lexware.enterCash(cash);
      else if (cancel) lexware.cancelCash(cancel);
      else if (paid) lexware.payPrivately(paid, day);
      else if (unpaid) lexware.undoPrivate(unpaid);
      else if (lost) lexware.writeOff(lost);
      else if (release) lexware.release(line);
      else lexware.assign(line, numbers, part, category, whole, lack);
      return route.fulfill({ body: '' });
    }
    // Auch das echte Lexware sagt beim Laden, zu welchem Konto die Seite gehört.
    if (pathname === '/uebung') return route.fulfill({ json: { organizationId: practiceId } });
    const receipt = /^\/permalink\/vouchers\/view\/([^/]+)$/.exec(pathname)?.[1];
    if (receipt) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: receiptPage(lexware, receipt) });
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: pathname.startsWith('/reversal/') ? lossPage(lexware, searchParams.get('voucherId') ?? '') : pathname.startsWith('/fis/') ? transactionsPage(lexware) : pathname.startsWith('/cashboxes/') ? cashPage(lexware) : frame(lexware.business.company, `<p>Hier wäre sonst deine Buchhaltung.</p><script>fetch('/uebung')</script>`) });
  });
}
