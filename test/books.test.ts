import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catchUp, readEntries, readNew, readTaxCents } from '../src/lexware/readBooks.ts';
import { answer } from '../src/ask.ts';
import { countedInMonth, monthReport, openInvoices, periodSums, reviewBooks, type Entry } from '../src/core/books.ts';
import { shiftDay } from '../src/core/period.ts';
import { ShareStore } from '../src/storage/shareStore.ts';

const today = '2026-12-23';
let next = 0;
const entry = (type: string, status: string, grossCents: number, more: Partial<Entry> = {}): Entry =>
  ({ id: `e${next++}`, type, status, name: 'Burgbau GmbH', created: '2026-12-01', date: '2026-11-10', grossCents, ...more });

test('Bestand: doppelte Kontakte, doppelte Belege, alte Entwürfe, Ungeprüftes und Uraltes', () => {
  const entries = [
    entry('purchaseinvoice', 'open', 100, { number: 'A-1' }),
    entry('purchaseinvoice', 'unchecked', 100, { number: 'a - 1', name: 'BURGBAU GmbH' }),
    entry('purchaseinvoice', 'voided', 100, { number: 'A-1' }),
    entry('purchaseinvoice', 'open', 100, { number: 'A-1', name: 'Anderer' }),
    entry('invoice', 'draft', 5000, { created: '2026-10-01' }),
    entry('invoice', 'draft', 5000, { created: '2026-12-20' }),
    entry('invoice', 'overdue', 9900, { number: 'RE-1', due: '2026-01-02', openCents: 4900 }),
    entry('invoice', 'overdue', 9900, { number: 'RE-2', due: '2026-12-02' }),
    entry('invoice', 'paid', 9900, { due: '2026-01-02' }),
  ];
  const contacts = [
    { id: 'c1', name: 'Zinnen GmbH & Co. KG', vatId: 'DE 1' }, { id: 'c2', name: 'ZINNEN', vatId: 'DE1' }, { id: 'c3', name: 'Turm Ost' }, { id: 'c4', name: 'Turm West' }, { id: 'c5', name: 'GmbH' },
  ];
  assert.deepEqual(reviewBooks(entries, contacts, today).map((f) => f.message), [
    'Vermutlich doppelter Kontakt (gleiche Umsatzsteuer-ID): „Zinnen GmbH & Co. KG“, „ZINNEN“.',
    '2-mal erfasst: A-1 von Burgbau GmbH.',
    'Entwurf seit 83 Tagen: 50,00 € für Burgbau GmbH.',
    '1 Beleg ist noch nicht geprüft, der älteste vom 10.11.2026.',
    'Seit 355 Tagen fällig und noch offen: RE-1, Burgbau GmbH, 49,00 €.',
  ]);
  assert.deepEqual(reviewBooks([], [], today), []);
  const collective = (grossCents: number) => entry('purchaseinvoice', 'open', grossCents, { number: '0001', name: 'Sammellieferant' });
  assert.deepEqual(reviewBooks([collective(100), collective(200)], [], today), []);
  assert.equal(reviewBooks([collective(100), collective(100)], [], today).length, 1);
});

test('alt ist ein Entwurf nach mehr als 30 Tagen und eine offene Rechnung nach mehr als 90', () => {
  const found = (...entries: Entry[]) => reviewBooks(entries, [], today).map((f) => f.kind);
  const draft = (days: number) => entry('invoice', 'draft', 100, { created: shiftDay(today, -days) });
  const due = (days: number) => entry('invoice', 'overdue', 100, { due: shiftDay(today, -days) });
  assert.deepEqual([found(draft(30)), found(draft(31)), found(due(90)), found(due(91))], [[], ['draft'], [], ['old']]);
});

test('offene Rechnungen: am längsten überfällig zuerst, Teilzahlung abgezogen, eigene Schulden nicht dabei', () => {
  const debtors = openInvoices([
    entry('invoice', 'open', 1000, { name: 'Pünktlich', due: '2026-12-30' }),
    entry('invoice', 'overdue', 1000, { name: 'Säumig', due: '2026-12-13', openCents: 400 }),
    entry('salesinvoice', 'overdue', 2000, { name: 'säumig', due: '2026-11-23' }),
    entry('invoice', 'sepadebit', 1000), entry('invoice', 'paid', 1000), entry('invoice', 'draft', 1000), entry('purchaseinvoice', 'overdue', 1000), entry('quotation', 'open', 1000),
  ], today);
  assert.deepEqual(debtors.map((d) => [d.name, d.openCents, d.invoices.map((i) => i.daysOverdue)]), [['Säumig', 2400, [30, 10]], ['Pünktlich', 1000, [0]]]);
});

test('offene Rechnungen: eine Kartenauszahlung zählt erst, wenn sie überfällig ist', () => {
  const card = (due: string) => openInvoices([entry('salesinvoice', 'open', 8600, { name: 'Zahlquelle', number: 'KASSE-2026-11-20-KARTE', due })], today).length;
  assert.deepEqual([card(today), card(shiftDay(today, -1))], [0, 1]);
});

test('Monatsüberblick: Gutschriften mindern, Fremdes und Unfertiges zählt nicht, fehlende Steuer ist ein Fehler', () => {
  const entries = [
    entry('invoice', 'paid', 119000), entry('creditnote', 'paidoff', 11900), entry('purchaseinvoice', 'open', 23800), entry('purchasecreditnote', 'open', 2380),
    entry('invoice', 'draft', 7), entry('purchaseinvoice', 'unchecked', 7), entry('invoice', 'voided', 7), entry('quotation', 'open', 7), entry('invoice', 'paid', 7, { date: '2026-10-31' }),
  ];
  const counted = countedInMonth(entries, '2026-11');
  assert.equal(counted.length, 4);
  const taxes = new Map([19000, 1900, 3800, 380].map((t, i) => [counted[i]!.id, { taxCents: t }]));
  assert.deepEqual(monthReport(entries, '2026-11', taxes, 30), {
    month: '2026-11', income: { count: 2, grossCents: 107100, taxCents: 17100 }, expenses: { count: 2, grossCents: 21420, taxCents: 3420 },
    vatCents: 13680, profitCents: 72000, reserveCents: 13680 + 21600, ignored: { unchecked: 1, draft: 1, voided: 1 },
  });
  assert.throws(() => monthReport(entries, '2026-11', new Map()), /fehlt die Steuer/);
  const loss = monthReport([entries[2]!], '2026-11', taxes, 30);
  assert.deepEqual([loss.vatCents, loss.profitCents, loss.reserveCents], [-3800, -20000, 0]);
});

test('Auskunft liest alle Seiten und holt die Steuer am richtigen Ort', async () => {
  const listed = (id: string, voucherType: string, totalAmount: number) =>
    ({ id, voucherType, voucherStatus: 'overdue', voucherNumber: id, voucherDate: '2026-11-01T00:00:00.000+01:00', createdDate: '2026-11-01T10:00:00.000+01:00', dueDate: '2026-12-22T00:00:00.000+01:00', contactName: 'Burgbau', totalAmount, openAmount: totalAmount, archived: false });
  const asked: string[] = [];
  const api = { get: async <T>(path: string) => {
    asked.push(path);
    if (path.startsWith('/voucherlist')) return (path.endsWith('page=0') ? { content: [listed('RE1', 'invoice', 119)], last: false } : { content: [listed('RE1', 'invoice', 119), listed('E1', 'purchaseinvoice', 11.9)], last: true }) as T;
    if (path === '/invoices/RE1') return { totalPrice: { totalTaxAmount: 19 } } as T;
    if (path === '/posting-categories') return [] as T;
    if (path === '/vouchers/E1') return { totalTaxAmount: 1.9 } as T;
    throw new Error(path);
  } };
  assert.equal(await answer(api, ['offen'], today), 'Offen sind zusammen 119,00 €.\nBurgbau: 119,00 €\n  - RE1: 119,00 €, seit einem Tag überfällig');
  const month = await answer(api, ['monat', '2026-11', '30'], today);
  assert.match(month, /Umsatzsteuer ans Finanzamt, geschätzt: 17,10 €\nZurücklegen, geschätzt: 44,10 €/);
  for (const wrong of [[], ['monat', '2026-13'], ['monat', '11/2026'], ['offen', 'x'], ['löschen']]) await assert.rejects(answer(api, wrong, today), /So geht es/);
});

test('ein eben gebuchter Beleg gilt als offen, auch wenn die Belegliste noch nachhinkt', async () => {
  const listed = [entry('purchaseinvoice', 'unchecked', 0, { id: 'neu', name: '' }), entry('purchaseinvoice', 'unchecked', 500, { id: 'wartet' }), entry('purchaseinvoice', 'open', 700, { id: 'alt' })];
  const asked: string[] = [];
  const get = async <T>(path: string) => {
    asked.push(path);
    return (path.startsWith('/payments/') ? { openAmount: 39.9 } : { voucherStatus: 'open', voucherNumber: '0815', voucherDate: '2026-12-01T00:00:00.000+01:00', contactName: 'Turmfunk', totalGrossAmount: 39.9 }) as T;
  };
  const [fresh, ...others] = await catchUp({ get }, listed, (id) => id !== 'wartet');
  assert.deepEqual([fresh?.status, fresh?.number, fresh?.date, fresh?.name, fresh?.grossCents, fresh?.openCents], ['open', '0815', '2026-12-01', 'Turmfunk', 3990, 3990]);
  assert.deepEqual([others, asked], [listed.slice(1), ['/vouchers/neu', '/payments/neu']]);
});

test('die Schlussrechnung zählt nur, was die Abschläge noch nicht enthalten', async () => {
  const [advance, final] = [entry('downpaymentinvoice', 'paid', 238000), entry('invoice', 'open', 595000)];
  const api = { get: async <T>(path: string) => (path.startsWith('/invoices') ? { totalPrice: { totalTaxAmount: 950 }, closingInvoice: true, claimedGrossAmount: 3570, downPaymentDeductions: [{ receivedTaxAmount: 380 }] } : { totalPrice: { totalTaxAmount: 380 } }) as T };
  const { income } = monthReport([advance!, final!], '2026-11', await readTaxCents(api, [advance!, final!]));
  assert.deepEqual([income.grossCents, income.taxCents], [595000, 95000]);
  // Nennt die Belegliste schon den Rest, zieht er nichts mehr ab.
  assert.deepEqual((await readTaxCents(api, [{ ...final!, grossCents: 357000 }])).get(final!.id), { taxCents: 57000, advanceCents: 0 });
});

test('Trinkgeld für Mitarbeitende und Privates zählen im Monatsüberblick nicht mit', async () => {
  const [day, shop, cinema] = [entry('salesinvoice', 'paid', 21900, { number: 'KASSE-2026-11-05' }), entry('purchaseinvoice', 'paid', 6950), entry('purchaseinvoice', 'paid', 2400)];
  const items: Record<string, object> = {
    [day!.id]: { totalTaxAmount: 19, taxType: 'gross', voucherItems: [{ amount: 119, taxAmount: 19, categoryId: 'k1' }, { amount: 100, taxAmount: 0, categoryId: 'k2' }] },
    [shop!.id]: { totalTaxAmount: 9.5, taxType: 'net', voucherItems: [{ amount: 50, taxAmount: 9.5, categoryId: 'k3' }, { amount: 10, taxAmount: 0, categoryId: 'k4' }] },
    [cinema!.id]: { totalTaxAmount: 0, taxType: 'gross', voucherItems: [{ amount: 24, taxAmount: 0, categoryId: 'k4' }] },
  };
  const api = { get: async <T>(path: string) => (path === '/posting-categories' ? [['k1', 'Einnahmen'], ['k2', 'Durchlaufende Posten'], ['k3', 'Bürobedarf'], ['k4', 'Privatentnahmen']].map(([id, name]) => ({ id, name })) : items[path.slice('/vouchers/'.length)]) as T };
  const all = [day!, shop!, cinema!], { income, expenses, profitCents, reserveCents } = monthReport(all, '2026-11', await readTaxCents(api, all), 30);
  assert.deepEqual([income.grossCents, expenses.grossCents, profitCents, reserveCents], [11900, 5950, 5000, 950 + 1500]);
});

test('liest auch mehr als 10.000 Belege, obwohl jede Suche dort endet', async () => {
  const day = (n: number) => shiftDay('2020-01-01', Math.floor(n / 7)), total = 23_456;
  const get = async <T>(path: string) => {
    const query = new URLSearchParams(path.split('?')[1]), at = Number(query.get('page')) * 250, from = query.get('createdDateFrom') ?? '', first = from ? Array.from({ length: total }, (_, n) => n).find((n) => day(n) >= from)! : 0, end = Math.min(total, first + 10_000);
    if (at >= 10_000) throw new Error('Maximum search window size exceeded');
    return { content: Array.from({ length: Math.max(0, Math.min(250, end - first - at)) }, (_, i) => ({ id: String(first + at + i), voucherType: 'invoice', voucherStatus: 'open', createdDate: `${day(first + at + i)}T10:00:00.000+01:00`, totalAmount: 1 })), last: first + at + 250 >= end } as T;
  };
  assert.equal((await readEntries({ get })).length, total);
});

test('der Monatsschnitt zählt nur volle Monate ab der ersten Buchung', () => {
  const rent = (date: string) => entry('purchaseinvoice', 'paid', 90000, { date });
  const booked = [rent('2026-09-03'), rent('2026-10-03'), entry('invoice', 'paid', 60000, { date: '2026-10-05' }), rent('2026-11-03'), rent('2026-12-03')], year = { from: '2026-01', to: '2026-12' };
  assert.deepEqual(periodSums(booked, year, undefined, '2026-12').average, { from: '2026-09', to: '2026-11', incomeCents: 20000, expenseCents: 90000 });
  assert.equal(periodSums(booked, year, undefined, '2027-02').average?.to, '2026-12', 'ein vergangenes Jahr zählt bis zum Ende');
  assert.equal(periodSums(booked, { from: '2026-10', to: '2026-10' }, undefined, '2026-12').average, undefined, 'ein Monat hat keinen Schnitt');
  assert.equal(periodSums([], year).average, undefined);
});

test('die Umsatzsteuer eines Belegs liest er einmal, und wieder, sobald er sich ändert oder keine genannt ist', async (t) => {
  const known = new ShareStore(':memory:'), updated = '2026-11-05T10:00:00.000+01:00';
  t.after(() => known.close());
  const [bill, shop, final, without] = [entry('invoice', 'paid', 11900, { updated }), entry('purchaseinvoice', 'paid', 6950, { updated }), entry('invoice', 'open', 595000, { updated }), entry('purchaseinvoice', 'open', 500, { updated })];
  let asked: string[] = [];
  const api = { get: async <T>(path: string) => {
    if (path === '/posting-categories') return [{ id: 'k3', name: 'Bürobedarf' }, { id: 'k4', name: 'Privatentnahmen' }] as T;
    const id = path.split('/')[2]!;
    asked.push(id);
    return (id === bill!.id ? { totalPrice: { totalTaxAmount: 19 } } : id === final!.id ? { totalPrice: { totalTaxAmount: 950 }, closingInvoice: true, claimedGrossAmount: 3570, downPaymentDeductions: [{ receivedTaxAmount: 380 }] }
      : { ...(id === shop!.id ? { totalTaxAmount: 9.5 } : {}), taxType: 'net', voucherItems: [{ amount: 50, taxAmount: 9.5, categoryId: 'k3' }, { amount: 10, taxAmount: 0, categoryId: 'k4' }] }) as T;
  } };
  const ask = async (entries: Entry[]) => { asked = []; return [...(await readTaxCents(api, entries, known)).values()]; };
  const all = [bill!, shop!, final!, without!], first = await ask(all);
  assert.deepEqual([first, asked], [[{ taxCents: 1900 }, { taxCents: 950, asideCents: 1000 }, { taxCents: 57000, advanceCents: 238000 }], all.map((e) => e.id)]);
  assert.deepEqual([await ask(all), asked], [first, [final!.id, without!.id]], 'eine Schlussrechnung und ein Beleg ohne Steuer bleiben frisch');
  await ask([{ ...shop!, updated: '2026-12-01T10:00:00.000+01:00' }]);
  assert.deepEqual(asked, [shop!.id]);
  known.forget(bill!.id);
  await ask([bill!]);
  assert.deepEqual(asked, [bill!.id], 'nach einer eigenen Buchung');
  const { updated: _, ...undated } = bill!;
  await ask([undated]);
  await ask([undated]);
  assert.deepEqual(asked, [undated.id], 'ohne Änderungsdatum merkt er sich nichts');
  const open = { ...shop!, status: 'open' };
  await ask([open]);
  await ask([open]);
  assert.deepEqual(asked, [open.id], 'ein offener kann eben erst in Lexware berichtigt worden sein');
});

test('nach dem Hochladen sieht er nur so weit zurück, bis er die neuen Belege hat', async () => {
  const listed = (id: string, createdDate: string) => ({ id, voucherType: 'purchaseinvoice', voucherStatus: 'blank', createdDate, archived: false });
  const pages = [[listed('neu2', '2026-12-24T10:02:00Z'), listed('neu1', '2026-12-24T10:01:00Z')], [listed('neu0', '2026-12-24T10:00:30Z'), listed('alt', '2026-12-01T10:00:00Z')], [listed('älter', '2026-11-01T10:00:00Z')]];
  let asked: string[] = [];
  const api = { get: async <T>(path: string) => { const page = Number(/&page=(\d+)$/.exec(path)![1]); asked.push(/sort=\w+,\w+/.exec(path)![0]); return { content: pages[page], last: page === pages.length - 1 } as T; } };
  const ask = async (...ids: string[]) => { asked = []; return [(await readNew(api, ids, new Date('2026-12-24T10:00:00Z'))).map((e) => `${e.id} ${e.status}`), asked.length]; };
  assert.deepEqual(await ask('neu1', 'neu2'), [['neu1 blank', 'neu2 blank'], 1]);
  assert.deepEqual(asked, ['sort=createdDate,DESC']);
  assert.deepEqual(await ask('neu0'), [['neu0 blank'], 2]);
  assert.deepEqual(await ask('kommt noch'), [[], 2], 'älter als das Hochladen kann keiner sein');
});
