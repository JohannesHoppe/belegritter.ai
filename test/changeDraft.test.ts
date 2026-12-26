import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { positionsTotal } from '../src/core/changeItems.ts';
import { meansChangeDraft } from '../src/core/commands.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { changeDraft, planDraftChange, type DraftChange } from '../src/lexware/changeDraft.ts';
import { Logbook } from '../src/storage/logbook.ts';

interface Row { name: string; quantity: number; unit: string; price: number; percent: number; tax: number }
interface Reduction { kind: 'Prozent' | 'Betrag'; value: number }
interface State { rows: Row[]; reduction: Reduction | null }
/** `limps`: Das Formular nimmt Mengen nicht an. `other`: Es zeigt etwas anderes als die Public API. `mute`: Speichern bewirkt nichts. `more`: Beim Speichern ändert sich auch der Schlusstext. */
interface Fake { limps?: boolean; /** Um so viele Cent verrechnet es sich. */ sum?: number; other?: boolean; mute?: boolean; more?: boolean }
let browser: OpenBrowser, dir: string, page: Page, state: State, fake: Fake = {}, version = 1, remark = 'Danke!', status = 'draft';

/** Das Formular, soweit Belegritter es anfasst. Wie in Lexware nimmt es die Art des Rabatts erst an, wenn ein Wert dasteht. */
const form = () => `<!doctype html><meta charset="utf-8"><body><h1>Angebot bearbeiten</h1><div id="rows"></div><div id="reduction"></div><div><p>Gesamtbetrag</p><p data-testid="formated-amount" id="total"></p></div><button data-testid="add-article-button">Position</button><button data-testid="total_discount-button">Gesamtrabatt</button><button data-testid="update-voucher-button">Zwischenspeichern</button><script>
const state = ${JSON.stringify(fake.other ? { ...state, rows: state.rows.map((r) => ({ ...r, quantity: 9 })) } : state)}, german = (n) => n.toFixed(2).replace('.', ','), read = (t) => Number(t.replaceAll('.', '').replace(',', '.'));
const make = (html) => { const t = document.createElement('div'); t.innerHTML = html; return t.firstChild; }, by = (id) => document.querySelector('[data-testid=' + id + ']');
const bind = (el, change) => el.addEventListener('blur', () => { change(read(el.value) || 0); el.value = german(read(el.value) || 0); });
const list = (el, options, choose) => { const box = make('<ul role="listbox"></ul>'); for (const o of options) { const li = make('<li role="option">' + o + '</li>'); li.onclick = () => { box.remove(); choose(o); }; box.append(li); } el.after(box); };
function row(r) {
  const el = make('<section><input name="name" role="combobox"><input name="quantity"><input role="combobox" class="unit"><input name="netPrice"><input name="discountPercentage"><div id="mui-component-select-taxRateId"></div><button data-elementid="remove-line-item">weg</button></section>'), q = (s) => el.querySelector(s);
  q('[name=name]').value = r.name; q('[name=quantity]').value = german(r.quantity); q('.unit').value = r.unit; q('[name=netPrice]').value = german(r.price); q('[name=discountPercentage]').value = german(r.percent); q('div').textContent = 'USt ' + r.tax + ' %';
  q('[name=name]').onblur = (e) => { r.name = e.target.value; };
  bind(q('[name=quantity]'), (n) => { r.quantity = n; }); bind(q('[name=netPrice]'), (n) => { r.price = n; }); bind(q('[name=discountPercentage]'), (n) => { r.percent = n; });
  if (${fake.limps === true}) q('[name=quantity]').addEventListener('blur', (e) => { e.target.value = german(1); });
  q('.unit').onclick = (e) => list(e.target, ['Stunde', 'Tag', 'pauschal'], (o) => { r.unit = e.target.value = o; });
  q('div').onclick = (e) => list(e.target, ['USt 19 %', 'USt 7 %'], (o) => { r.tax = Number(o.split(' ')[1]); e.target.textContent = o; });
  q('button').onclick = () => { state.rows.splice(state.rows.indexOf(r), 1); el.remove(); };
  rows.append(el);
}
function reduce() {
  const r = state.reduction; reduction.innerHTML = '';
  if (!r) return;
  const el = make('<section><div role="combobox">' + r.kind + '</div><input name="totalReductionInput"><div data-testid="remove-total-discount-line-item"><button>weg</button></div></section>'), field = el.querySelector('input'), kind = el.querySelector('div');
  if (r.value) field.value = german(r.value);
  bind(field, (n) => { if (n) r.value = n; });
  kind.onclick = () => list(kind, ['Prozent', 'Betrag'], (o) => { if (r.value) r.kind = kind.textContent = o; });
  el.querySelector('button').onclick = () => { state.reduction = null; reduce(); };
  reduction.append(el);
}
setTimeout(() => { state.rows.forEach(row); reduce(); }, 200);
by('add-article-button').onclick = () => { const r = { name: '', quantity: 1, unit: '', price: 0, percent: 0, tax: 19 }; state.rows.push(r); row(r); };
by('total_discount-button').onclick = () => { state.reduction = { kind: 'Prozent', value: 0 }; reduce(); };
// Wie in Lexware kommt eine Eingabe erst nach einer Weile in dem Stand an, den es speichert und zusammenzählt.
let kept = JSON.stringify(state);
const sum = () => { const { rows, reduction: r } = JSON.parse(kept), net = rows.reduce((t, i) => t + Math.round(i.quantity * i.price * 100 * (1 - i.percent / 100)), 0), left = net - (r ? (r.kind === 'Prozent' ? Math.round(net * r.value / 100) : r.value * 100) : 0); return (left + Math.round(left * 0.19) + ${fake.sum ?? 0}) / 100; };
setInterval(() => { const now = JSON.stringify(state); setTimeout(() => { kept = now; total.textContent = german(sum()) + ' €'; }, 400); }, 50);
by('update-voucher-button').onclick = () => fetch('/gespeichert', { method: 'POST', body: kept });
</script>`;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    if (route.request().method() === 'POST' && !fake.mute) {
      state = JSON.parse(route.request().postData()!) as State; version++;
      if (fake.more) remark = 'Etwas anderes';
    }
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: form() });
  });
});
after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

const api = { get: async () => {
  const { rows, reduction } = state, discount = reduction ? (reduction.kind === 'Prozent' ? { percent: reduction.value } : { cents: reduction.value * 100 }) : {};
  const total = positionsTotal(rows.map((r) => ({ name: r.name, quantity: r.quantity, unit: r.unit, unitCents: Math.round(r.price * 100), discountPercent: r.percent, taxPercent: r.tax })), true, discount) / 100;
  return {
    version, voucherStatus: status, voucherDate: '2026-12-01', address: { name: 'Schmiede Amboss' }, introduction: 'Guten Tag', remark, taxConditions: { taxType: 'net' },
    lineItems: [...rows.map((r) => ({ type: 'custom', name: r.name, quantity: r.quantity, unitName: r.unit, discountPercentage: r.percent, unitPrice: { currency: 'EUR', netAmount: r.price, taxRatePercentage: r.tax } })), { type: 'text', name: 'Hinweis' }],
    totalPrice: { currency: 'EUR', totalGrossAmount: total, ...(reduction?.kind === 'Prozent' ? { totalDiscountPercentage: reduction.value } : reduction ? { totalDiscountAbsolute: reduction.value } : {}) },
  };
} } as unknown as Parameters<typeof planDraftChange>[0];

function setUp(next: Fake = {}, reduction: Reduction | null = null) {
  fake = next; version = 1; remark = 'Danke!'; status = 'draft';
  state = { rows: [{ name: 'Workshop', quantity: 2, unit: 'Tag', price: 900, percent: 0, tax: 19 }, { name: 'Anfahrt', quantity: 1, unit: 'pauschal', price: 60, percent: 0, tax: 19 }], reduction };
  const logbook = new Logbook(':memory:'), view = (wish: string) => planDraftChange(api, { id: 'a-1', kind: 'quotation', wish });
  return { logbook, view, go: async (wish: string, shown?: DraftChange) => changeDraft(page, api, logbook, shown ?? await view(wish), { kind: 'user', device: 'desktop' }, { waitMs: 1200, fillMs: 1500 }) };
}
const rows = () => state.rows.map((r) => [r.name, r.quantity, r.unit, r.price, r.percent]);

test('ändert Menge, Preis, Rabatt und Positionen genau wie gezeigt und bleibt beim Entwurf', async () => {
  for (const [wish, expected, reduction, reduced] of [
    ['Mach aus zwei Tagen drei', [['Workshop', 3, 'Tag', 900, 0], ['Anfahrt', 1, 'pauschal', 60, 0]], null],
    ['Workshop zu je 1.234,50 € und 200 € Rabatt auf alles', [['Workshop', 2, 'Tag', 1234.5, 0], ['Anfahrt', 1, 'pauschal', 60, 0]], { kind: 'Betrag', value: 200 }],
    ['10 % Rabatt auf den Workshop und ohne die Anfahrt', [['Workshop', 2, 'Tag', 900, 10]], null],
    ['plus 2 Stunden Einweisung zu je 80 €', [['Workshop', 2, 'Tag', 900, 0], ['Anfahrt', 1, 'pauschal', 60, 0], ['Einweisung', 2, 'Stunde', 80, 0]], null],
    ['Ohne Rabatt', [['Workshop', 2, 'Tag', 900, 0], ['Anfahrt', 1, 'pauschal', 60, 0]], null, { kind: 'Prozent', value: 5 }],
    ['20 € Rabatt auf alles', [['Workshop', 2, 'Tag', 900, 0], ['Anfahrt', 1, 'pauschal', 60, 0]], { kind: 'Betrag', value: 20 }, { kind: 'Prozent', value: 5 }],
  ] as [string, unknown[][], Reduction | null, Reduction?][]) {
    const { go, view, logbook } = setUp({}, reduced ?? null), plan = await view(wish);
    assert.deepEqual(await go(wish), { outcome: 'done', detail: '' }, wish);
    assert.deepEqual([rows(), state.reduction, version], [expected, reduction, 2], wish);
    assert.match(showEntry(logbook.list()[0]!), /Schmiede Amboss, Angebot.*\n.*Entwurf geändert: .*Summe .* → .*\n.*gespeichert und nachgesehen/, wish);
    assert.equal(plan.grossCents === plan.beforeCents, false, wish);
  }
});

test('weicht das Formular ab, speichert er nicht', async () => {
  for (const [next, why] of [[{ limps: true }, /übernimmt bei „Workshop“, Menge den Wert 3 nicht/], [{ other: true }, /Positionen des Entwurfs/], [{ sum: 1 }, /Lexware kommt auf 3284,41.€ statt auf 3\.284,40.€. Gespeichert ist nichts/]] as [Fake, RegExp][]) {
    const { go, logbook } = setUp(next);
    await assert.rejects(go('Mach aus zwei Tagen drei'), why);
    assert.deepEqual([version, logbook.list().length], [1, 0]);
  }
});

test('hat sich der Entwurf seit der Frage geändert, fragt er neu', async () => {
  const { go, view } = setUp(), shown = await view('Mach aus zwei Tagen drei');
  version = 2;
  await assert.rejects(go('', shown), /inzwischen anders aus/);
  status = 'open';
  await assert.rejects(view('Mach aus zwei Tagen drei'), /kein Entwurf mehr/);
});

test('speichert Lexware nichts oder zu viel, sagt er es', async () => {
  const silent = await setUp({ mute: true }).go('Mach aus zwei Tagen drei');
  assert.notEqual(silent.outcome, 'done');
  const more = await setUp({ more: true }).go('Mach aus zwei Tagen drei');
  assert.ok(more.outcome === 'unclear' && /noch etwas anderes geändert/.test(more.detail));
});

test('fragt nach, statt zu raten, und spricht dabei vom Entwurf', async () => {
  const { view } = setUp();
  await assert.rejects(view('Mach aus fünf Lampen sechs'), (error: Error) => !/Vorlage/.test(error.message));
  await assert.rejects(view('ohne den Workshop und ohne die Anfahrt'), Error);
});

test('erkennt, wann ein Entwurf geändert werden soll', () => {
  for (const text of ['Ändere die Rechnung an die Schmiede: 3 Stunden', 'Mach im Angebot für Burg Zinne aus zwei Tagen drei', 'Streich die Anfahrt aus der Rechnung', 'Pass das Angebot an: ohne Rabatt', 'Nimm die Anfahrt aus dem Entwurf raus', 'Ergänze im Angebot die Anfahrt für 60 €', 'Entferne den Rabatt im Entwurf']) assert.ok(meansChangeDraft(text), text);
  for (const text of ['Ändere die Adresse von Burg Zinne', 'Mach ein neues Angebot für Burg Zinne', 'Mach ein Angebot wie letztes Mal, aber mit 3 Tagen', 'Storniere die Rechnung', 'Mach aus dem Angebot eine Rechnung', 'Schick das Angebot raus']) assert.ok(!meansChangeDraft(text), text);
});
