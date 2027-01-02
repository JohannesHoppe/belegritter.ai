import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import type { ItemsWish } from '../src/core/applyItems.ts';
import { positionsTotal } from '../src/core/changeItems.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { changeDraft, planDraftChange, readDraftItems, type DraftChange } from '../src/lexware/changeDraft.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { openTestBrowser, type TestBrowser } from './fixtures/testBrowser.ts';

interface Row { name: string; quantity: number; unit: string; price: number; percent: number; tax: number }
interface Reduction { kind: 'Prozent' | 'Betrag'; value: number }
interface State { rows: Row[]; reduction: Reduction | null }
/** `limps`: Das Formular nimmt Mengen nicht an. `other`: Es zeigt etwas anderes als die Public API. `mute`: Speichern bewirkt nichts. `more`: Beim Speichern ändert sich auch der Schlusstext, mit `day` der Leistungstag. */
interface Fake { limps?: boolean; /** Um so viele Cent verrechnet es sich. */ sum?: number; other?: boolean; mute?: boolean; more?: boolean | 'day' }
let browser: TestBrowser, page: Page, state: State, fake: Fake = {}, version = 1, remark = 'Danke!', status = 'draft', serviceDay = '2026-12-12';

/** Das Formular, soweit Belegritter es anfasst. Wie in Lexware nimmt es die Art des Rabatts erst an, wenn ein Wert dasteht. */
const form = () => `<!doctype html><meta charset="utf-8"><body><h1>Angebot bearbeiten</h1><div id="rows"></div><div id="reduction"></div><div><p>Gesamtbetrag</p><p data-testid="formated-amount" id="total"></p></div><button data-testid="add-article-button">Position</button><button data-testid="total_discount-button">Gesamtrabatt</button><button data-testid="update-voucher-button">Zwischenspeichern</button><script>
const state = ${JSON.stringify(fake.other ? { ...state, rows: state.rows.map((r) => ({ ...r, quantity: 9 })) } : state)}, german = (n) => n.toFixed(2).replace('.', ','), read = (t) => Number(t.replaceAll('.', '').replace(',', '.'));
const make = (html) => { const t = document.createElement('div'); t.innerHTML = html; return t.firstChild; }, by = (id) => document.querySelector('[data-testid=' + id + ']');
const bind = (el, change) => el.addEventListener('blur', () => { change(read(el.value) || 0); el.value = german(read(el.value) || 0); });
const list = (el, options, choose, menu = '<ul role="listbox"></ul>') => { const box = make(menu); for (const o of options) { const li = make('<li role="option">' + o + '</li>'); li.onmousedown = (e) => e.preventDefault(); li.onclick = () => { li.after(li.cloneNode(true)); setTimeout(() => box.remove(), 100); choose(o); }; box.append(li); } el.after(box); };
function row(r) {
  const el = make('<section><input name="name" role="combobox"><input name="quantity"><input role="combobox" class="unit"><input name="netPrice"><input name="discountPercentage"><div id="mui-component-select-taxRateId"></div><button data-elementid="remove-line-item">weg</button></section>'), q = (s) => el.querySelector(s);
  q('[name=name]').value = r.name; q('[name=quantity]').value = german(r.quantity); q('.unit').value = r.unit; q('[name=netPrice]').value = german(r.price); q('[name=discountPercentage]').value = german(r.percent); q('div').textContent = 'USt ' + r.tax + ' %';
  q('[name=name]').onblur = (e) => { r.name = e.target.value; };
  bind(q('[name=quantity]'), (n) => { r.quantity = n; }); bind(q('[name=netPrice]'), (n) => { r.price = n; }); bind(q('[name=discountPercentage]'), (n) => { r.percent = n; });
  if (${fake.limps === true}) q('[name=quantity]').addEventListener('blur', (e) => { e.target.value = german(1); });
  let open = false;
  q('.unit').onclick = (e) => { open = true; setTimeout(() => { if (open) list(e.target, ['Stunde', 'Tag', 'pauschal'], (o) => { r.unit = e.target.value = o; }); }, 400); };
  // Verliert das Feld den Cursor, geht die Liste zu, und ohne Wahl steht kurz darauf „Stück“ da.
  q('.unit').onblur = (e) => { open = false; el.querySelector('ul')?.remove(); setTimeout(() => { if (e.target.value !== r.unit) e.target.value = r.unit = 'Stück'; }, 150); };
  q('div').onclick = (e) => list(e.target, ['USt 19 %', 'USt 7 %', 'USt 0 %'], (o) => { r.tax = Number(o.split(' ')[1]); e.target.textContent = o; }, '<div id="menu-taxRateId" aria-hidden="true"></div>');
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
by('add-article-button').onclick = () => { const r = { name: '', quantity: 1, unit: '', price: 0, percent: 0, tax: 19 }; state.rows.push(r); row(r); setTimeout(() => [...document.querySelectorAll('input[name=name]')].at(-1).focus(), 300); };
by('total_discount-button').onclick = () => { state.reduction = { kind: 'Prozent', value: 0 }; reduce(); };
// Wie in Lexware kommt eine Eingabe erst nach einer Weile in dem Stand an, den es speichert und zusammenzählt.
let kept = JSON.stringify(state);
const sum = () => { const { rows, reduction: r } = JSON.parse(kept), net = rows.reduce((t, i) => t + Math.round(i.quantity * i.price * 100 * (1 - i.percent / 100)), 0), left = net - (r ? (r.kind === 'Prozent' ? Math.round(net * r.value / 100) : r.value * 100) : 0); taxed = (p) => rows.reduce((t, i) => t + (i.tax === p ? Math.round(i.quantity * i.price * 100 * (1 - i.percent / 100)) : 0), 0), tax = [19, 7].reduce((t, p) => t + Math.round((net ? taxed(p) * left / net : 0) * p / 100), 0); return (left + tax + ${fake.sum ?? 0}) / 100; };
setInterval(() => { const now = JSON.stringify(state); setTimeout(() => { kept = now; total.textContent = german(sum()) + ' €'; }, 400); }, 50);
by('update-voucher-button').onclick = () => fetch('/gespeichert', { method: 'POST', body: kept });
</script>`;

before(async () => {
  browser = await openTestBrowser();
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    // Nur das Speichern zählt. Der Browser schickt unter Last gelegentlich selbst etwas ohne Inhalt.
    if (route.request().method() === 'POST' && route.request().url().endsWith('/gespeichert') && !fake.mute) {
      state = JSON.parse(route.request().postData()!) as State; version++;
      if (fake.more === 'day') serviceDay = '2026-12-24'; else if (fake.more) remark = 'Etwas anderes';
    }
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: form() });
  });
});
after(() => browser?.close());

const api = { get: async () => {
  const { rows, reduction } = state, discount = reduction ? (reduction.kind === 'Prozent' ? { percent: reduction.value } : { cents: reduction.value * 100 }) : {};
  const total = positionsTotal(rows.map((r) => ({ name: r.name, quantity: r.quantity, unit: r.unit, unitCents: Math.round(r.price * 100), discountPercent: r.percent, taxPercent: r.tax })), true, discount) / 100;
  return {
    version, voucherStatus: status, voucherDate: '2026-12-01', address: { name: 'Schmiede Amboss' }, introduction: 'Guten Tag', remark, shippingConditions: { shippingType: 'service', shippingDate: `${serviceDay}T00:00:00.000+01:00` }, taxConditions: { taxType: 'net' },
    lineItems: [...rows.map((r) => ({ type: 'custom', name: r.name, quantity: r.quantity, unitName: r.unit, discountPercentage: r.percent, unitPrice: { currency: 'EUR', netAmount: r.price, taxRatePercentage: r.tax } })), { type: 'text', name: 'Hinweis' }],
    totalPrice: { currency: 'EUR', totalGrossAmount: total, ...(reduction?.kind === 'Prozent' ? { totalDiscountPercentage: reduction.value } : reduction ? { totalDiscountAbsolute: reduction.value } : {}) },
  };
} } as unknown as Parameters<typeof planDraftChange>[0];

function setUp(next: Fake = {}, reduction: Reduction | null = null) {
  fake = next; version = 1; remark = 'Danke!'; status = 'draft'; serviceDay = '2026-12-12';
  state = { rows: [{ name: 'Workshop', quantity: 2, unit: 'Tag', price: 900, percent: 0, tax: 19 }, { name: 'Anfahrt', quantity: 1, unit: 'pauschal', price: 60, percent: 0, tax: 19 }], reduction };
  const logbook = new Logbook(':memory:'), view = (fields: ItemsWish) => planDraftChange(api, { id: 'a-1', kind: 'quotation', wish: 'Ändere den Entwurf', fields });
  return { logbook, view, go: async (fields: ItemsWish, shown?: DraftChange) => changeDraft(page, api, logbook, shown ?? await view(fields), { kind: 'user', device: 'desktop' }, { waitMs: 1200, fillMs: 1500 }) };
}
const rows = () => state.rows.map((r) => [r.name, r.quantity, r.unit, r.price, r.percent, ...(r.tax === 19 ? [] : [r.tax])]);

const none: ItemsWish = { change: [], remove: [], add: [] }, three: ItemsWish = { ...none, change: [{ at: 0, quantity: 3 }] };

test('ändert Menge, Preis, Rabatt und Positionen genau wie gezeigt und bleibt beim Entwurf', async () => {
  for (const [fields, expected, reduction, reduced] of [
    [three, [['Workshop', 3, 'Tag', 900, 0], ['Anfahrt', 1, 'pauschal', 60, 0]], null],
    [{ ...none, change: [{ at: 0, unitCents: 123450 }], discount: { cents: 20000 } }, [['Workshop', 2, 'Tag', 1234.5, 0], ['Anfahrt', 1, 'pauschal', 60, 0]], { kind: 'Betrag', value: 200 }],
    [{ ...none, change: [{ at: 0, discountPercent: 10 }], remove: [1] }, [['Workshop', 2, 'Tag', 900, 10]], null],
    [{ ...none, add: [{ name: 'Einweisung', quantity: 2, unit: 'Stunde', unitCents: 8000 }] }, [['Workshop', 2, 'Tag', 900, 0], ['Anfahrt', 1, 'pauschal', 60, 0], ['Einweisung', 2, 'Stunde', 80, 0]], null],
    [{ ...none, add: [{ name: 'Kurtaxe', quantity: 32, unit: 'pauschal', unitCents: 200, taxPercent: 0 }] }, [['Workshop', 2, 'Tag', 900, 0], ['Anfahrt', 1, 'pauschal', 60, 0], ['Kurtaxe', 32, 'pauschal', 2, 0, 0]], null],
    [{ ...none, discount: { cents: 0 } }, [['Workshop', 2, 'Tag', 900, 0], ['Anfahrt', 1, 'pauschal', 60, 0]], null, { kind: 'Prozent', value: 5 }],
    [{ ...none, discount: { cents: 2000 } }, [['Workshop', 2, 'Tag', 900, 0], ['Anfahrt', 1, 'pauschal', 60, 0]], { kind: 'Betrag', value: 20 }, { kind: 'Prozent', value: 5 }],
  ] as [ItemsWish, unknown[][], Reduction | null, Reduction?][]) {
    const { go, view, logbook } = setUp({}, reduced ?? null), plan = await view(fields);
    assert.deepEqual(await go(fields), { outcome: 'done', detail: '' });
    assert.deepEqual([rows(), state.reduction, version], [expected, reduction, 2]);
    assert.match(showEntry(logbook.list()[0]!), /Schmiede Amboss, Angebot.*\n.*Entwurf geändert: .*Summe .* → .*\n.*gespeichert und nachgesehen/);
    assert.equal(plan.grossCents === plan.beforeCents, false);
  }
});

test('weicht das Formular ab, speichert er nicht', async () => {
  for (const [next, why] of [[{ limps: true }, /übernimmt bei „Workshop“, Menge den Wert 3 nicht/], [{ other: true }, /Positionen des Entwurfs/], [{ sum: 1 }, /Lexware kommt auf 3284,41.€ statt auf 3\.284,40.€. Gespeichert ist nichts/]] as [Fake, RegExp][]) {
    const { go, logbook } = setUp(next);
    await assert.rejects(go(three), why);
    assert.deepEqual([version, logbook.list().length], [1, 0]);
  }
});

test('hat sich der Entwurf seit der Frage geändert, fragt er neu', async () => {
  const { go, view } = setUp(), shown = await view(three);
  version = 2;
  await assert.rejects(go(none, shown), /inzwischen anders aus/);
  status = 'open';
  await assert.rejects(view(three), /kein Entwurf mehr/);
});

test('speichert Lexware nichts oder zu viel, sagt er es', async () => {
  const silent = await setUp({ mute: true }).go(three);
  assert.notEqual(silent.outcome, 'done');
  for (const what of [true, 'day'] as const) {
    const more = await setUp({ more: what }).go(three);
    assert.ok(more.outcome === 'unclear' && /noch etwas anderes geändert/.test(more.detail), String(what));
  }
});

test('fragt nach, statt zu raten, und spricht dabei vom Entwurf', async () => {
  const { view } = setUp();
  await assert.rejects(view({ ...none, change: [{ at: 5, quantity: 6 }] }), (error: Error) => !/Vorlage/.test(error.message));
  await assert.rejects(view({ ...none, remove: [0, 1] }), Error);
});

test('wer einen Entwurf neu anlegen muss, kennt vom alten auch Leistungszeit und Texte', async () => {
  const draft = { version: 3, voucherStatus: 'draft', voucherDate: '2026-12-20', address: { name: 'Zinne' }, paymentConditions: { paymentTermLabel: 'Zahlbar in 30 Tagen', paymentTermDuration: 30 }, lineItems: [{ type: 'custom', name: 'Workshop', description: 'Vormittags Theorie', quantity: 1, unitName: 'Tag', unitPrice: { currency: 'EUR', netAmount: 0, taxRatePercentage: 19 } }, { type: 'custom', name: 'Anfahrt', quantity: 1, unitName: 'pauschal', unitPrice: { currency: 'EUR', netAmount: 0, taxRatePercentage: 19 } }, { type: 'text', name: 'Hinweis', description: 'Bitte Strom bereitstellen' }], taxConditions: { taxType: 'net' }, totalPrice: { currency: 'EUR', totalGrossAmount: 0 }, introduction: 'Unsere Arbeiten', remark: 'Danke!', shippingConditions: { shippingType: 'serviceperiod', shippingDate: '2026-12-01T00:00:00.000+01:00', shippingEndDate: '2026-12-04T00:00:00.000+01:00' } };
  const api = { get: async <T>() => draft as T };
  const invoice = await readDraftItems(api, { id: 'r1', kind: 'invoice' });
  assert.deepEqual([invoice.service, invoice.introduction, invoice.remark], [{ from: '2026-12-01', to: '2026-12-04' }, 'Unsere Arbeiten', 'Danke!']);
  assert.deepEqual([invoice.descriptions, invoice.texts, invoice.terms], [['Vormittags Theorie', undefined], ['Hinweis: Bitte Strom bereitstellen'], 'Zahlbar in 30 Tagen']);
  assert.equal((await readDraftItems(api, { id: 'a1', kind: 'quotation' })).service, undefined, 'ein Angebot hat noch keine Leistungszeit');
});
