import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { targetCategory } from '../src/core/targetCategory.ts';
import { planRebook, rebook } from '../src/flow/rebook.ts';
import { Logbook, type LogEntry } from '../src/storage/logbook.ts';
import type { PlayedVoucher } from './fixtures/playedVoucher.ts';

const names = ['Bürobedarf', 'Porto', 'Miete', 'Miete/Pacht', 'Bewirtungskosten (nur MA)', 'Bewirtungskosten (mit Geschäftspartnern)', 'Werkzeuge und Kleingeräte', 'Privatentnahmen', 'Büroeinrichtung', 'Beratung §13b'];

test('die Kategorie genügt ungefähr; was mehrdeutig ist, wird zur Nachfrage', () => {
  const to = (wanted: string) => targetCategory(wanted, names);
  assert.equal(to('porto'), 'Porto');
  assert.equal(to('Miete'), 'Miete', 'der ganze Name geht vor');
  assert.equal(to('Werkzeuge'), 'Werkzeuge und Kleingeräte');
  assert.equal(targetCategory('privat', ['Privat', ...names]), 'Privatentnahmen');
  assert.equal(targetCategory('privat', ['Privat', 'Porto']), 'Privat');
  assert.throws(() => to('Bewirtungskosten'), /mehrere Kategorien: Bewirtungskosten \(nur MA\), Bewirtungskosten \(mit/);
  assert.throws(() => to('Drachenfutter'), /„Drachenfutter“ finde ich in Lexware nicht/);
});

function setUp(change: Partial<PlayedVoucher> = {}) {
  // 6,36 € statt gerechneter 6,37 €: So steht es auf manchem Beleg, und so soll es bleiben.
  let voucher: PlayedVoucher = {
    id: 'b1', type: 'purchaseinvoice', voucherStatus: 'open', voucherNumber: 'RP-880', voucherDate: '2026-12-01', contactName: 'Rabenpost', totalGrossAmount: 50, taxType: 'gross', files: ['f'], version: 3,
    voucherItems: [{ categoryId: 'Bürobedarf', amount: 39.9, taxAmount: 6.36, taxRatePercent: 19 }, { categoryId: 'Bürobedarf', amount: 10.1, taxAmount: 0.66, taxRatePercent: 7 }], ...change,
  };
  const api = {
    get: async <T>(path: string) => structuredClone(path === '/posting-categories' ? names.map((name) => ({ id: name, name, type: 'outgo' })) : voucher) as T,
    put: async <T>(_path: string, body: unknown) => { voucher = { ...body as PlayedVoucher, id: 'b1' }; return {} as T; },
  };
  const entry: Entry = { id: 'b1', type: voucher.type, status: 'open', name: 'Rabenpost', number: 'RP-880', created: '', grossCents: 5000 };
  return { api, entry, logbook: new Logbook(':memory:'), voucher: () => voucher, touch: (items: PlayedVoucher['voucherItems']) => { voucher = { ...voucher, voucherItems: items }; } };
}

for (const type of ['purchaseinvoice', 'purchasecreditnote']) test(`umbuchen ändert nur die Kategorie, jeder Steuersatz bleibt (${type})`, async () => {
  const { api, entry, logbook, voucher } = setUp({ type });
  const plan = await planRebook(api, entry, 'Porto');
  assert.deepEqual([plan.from, plan.to, logbook.list()], ['Bürobedarf', 'Porto', []]);
  assert.equal((await rebook(api, logbook, plan, 'Buch ihn auf Porto um')).outcome, 'done');
  assert.deepEqual(voucher().voucherItems, [{ amount: 39.9, taxAmount: 6.36, taxRatePercent: 19, categoryId: 'Porto' }, { amount: 10.1, taxAmount: 0.66, taxRatePercent: 7, categoryId: 'Porto' }]);
  assert.match((logbook.list()[0] as LogEntry).reason, /Buch ihn auf Porto um/);
  // Noch einmal umgebucht, nennt das Logbuch die Buchung davor.
  await rebook(api, logbook, await planRebook(api, entry, 'Miete/Pacht'), 'Doch Miete');
  assert.equal((logbook.list()[1] as LogEntry).corrects, 1);
});

test('was gesperrt, aufgeteilt oder steuerlich anders ist, bleibt unberührt', async () => {
  const cases: [Partial<PlayedVoucher>, string, RegExp][] = [
    [{ voucherStatus: 'paid' }, 'Porto', /bezahlt.*Zuordnung/], [{ voucherStatus: 'unchecked' }, 'Porto', /noch gar nicht gebucht/],
    [{}, 'Bürobedarf', /steht schon auf Bürobedarf/], [{}, 'Privatentnahmen', /ändert sich auch die Umsatzsteuer/], [{}, 'Büroeinrichtung', /nur Belege mit einer einzigen Position/], [{}, 'Beratung §13b', /ändert sich auch die Umsatzsteuer/],
    [{ voucherItems: [{ categoryId: 'Porto', amount: 40, taxAmount: 0, taxRatePercent: 0 }, { categoryId: 'Miete', amount: 10, taxAmount: 0, taxRatePercent: 0 }] }, 'Bürobedarf', /mehrere Kategorien aufgeteilt/],
  ];
  for (const [change, text, message] of cases) { const { api, entry } = setUp(change); await assert.rejects(planRebook(api, entry, text), message); }
});

test('hat sich der Beleg seit der Vorschau geändert, bleibt er, wie er ist', async () => {
  const { api, entry, logbook, touch } = setUp();
  const plan = await planRebook(api, entry, 'Porto');
  touch([{ categoryId: 'Miete', amount: 50, taxAmount: 7.98, taxRatePercent: 19 }]);
  await assert.rejects(rebook(api, logbook, plan, 'Porto'), /inzwischen anders gebucht/);
  assert.deepEqual(logbook.list(), []);
});

test('solange die Zahlung eines Belegs unklar ist, wird er nicht umgebucht, eine andere hält nichts auf', async () => {
  const { api, entry, logbook, voucher } = setUp();
  const plan = await planRebook(api, entry, 'Porto');
  const other = { status: 'open', grossCents: 100, contact: 'Zugbrücke', items: [] };
  logbook.intend({ voucherId: 'b2', subject: '', before: other, after: { ...other, grossCents: 200 }, trigger: { kind: 'user', device: 'desktop' }, reason: '' });
  const unclear = logbook.intend({ voucherId: 'b1', subject: '', before: other, after: { ...other, grossCents: 200 }, trigger: { kind: 'user', device: 'desktop' }, reason: '' });
  await assert.rejects(rebook(api, logbook, plan, 'Porto'), /unklarem Ergebnis/);
  assert.deepEqual([logbook.list().length, voucher().voucherItems[0]!.categoryId], [2, 'Bürobedarf']);
  logbook.conclude(unclear, 'failed');
  assert.equal((await rebook(api, logbook, plan, 'Porto')).outcome, 'done');
});

test('auf ein Geschäftsessen geht es nur mit Anlass und Teilnehmern, und die stehen danach am Beleg', async () => {
  const items = [{ categoryId: 'Bürobedarf', amount: 50, taxAmount: 7.98, taxRatePercent: 19 }], to = 'Bewirtungskosten (mit Geschäftspartnern)';
  const { api, entry, logbook, voucher } = setUp({ voucherItems: items });
  const open = await planRebook(api, entry, to);
  assert.equal(open.needsMeal, true);
  await assert.rejects(rebook(api, logbook, open, ''), /Anlass und Teilnehmer/);
  await rebook(api, logbook, await planRebook(api, entry, to, { meal: { occasion: 'Projektstart', guests: 'Mira Falk' } }), '');
  assert.equal(voucher().remark, 'Anlass: Projektstart. Teilnehmer: Mira Falk');
  assert.equal((await planRebook(setUp({ voucherItems: items, remark: 'Essen mit Mira Falk' }).api, entry, to)).needsMeal, undefined);
  assert.equal((await planRebook(setUp({ voucherItems: items }).api, entry, to, { text: 'Anlass: Projektstart\nTeilnehmer: Mira Falk' })).needsMeal, undefined);
});
