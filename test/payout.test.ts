import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { isStatement, planPayout } from '../src/core/payout.ts';

const line = (id: string, cents: number, name = 'Stripe Payments Europe', state = 'open') => ({ id, account: 'Burgbank', date: '2026-12-15', cents, name, purpose: 'Payout', state });
const entry = (number: string, openCents: number, more: Partial<Entry> = {}): Entry => ({ id: number, type: 'invoice', status: 'open', name: 'Mühle Grünwald', number, created: '', grossCents: openCents, openCents, ...more });
const books = [entry('RE-1', 8000), entry('RE-2', 6000, { status: 'overdue', name: 'Schmiede Amboss' }), entry('GU-1', 2000, { type: 'creditnote' }), entry('ST-77', 500, { type: 'purchaseinvoice', name: 'Stripe' }), entry('RE-0', 999, { status: 'paid', openCents: 0 })];
type L = ReturnType<typeof line>;
const plan = (numbers: string[], all: L[], entries = books, { provider = 'Stripe', ...more }: { provider?: string; cents?: number; statement?: string } = {}) => {
  const found = planPayout({ all, entries, numbers, provider, ...more, fits: () => true });
  return 'plan' in found ? [found.plan.payout.id, found.plan.entries.map((e) => e.id).join(), found.plan.feeCents] : 'no' in found ? found.no : 'choose' in found ? found.choose.map((c) => c.id) : `offen: ${found.open.map((e) => e.id).join()}`;
};

test('Rechnungen, Erstattung und Gebührenbeleg ergeben die Auszahlung, der Rest ist die Gebühr', () => {
  assert.deepEqual(plan(['RE-1', 'RE-2'], [line('a', 13500)]), ['a', 'RE-1,RE-2', 500]);
  assert.deepEqual(plan(['ST-77', 'GU-1', 'RE-1', 'RE-2'], [line('a', 11500)]), ['a', 'RE-1,RE-2,ST-77,GU-1', 0], 'eine Rechnung steht immer vorn');
});

test('schreibt der Anbieter über seine Gebühr eine eigene Rechnung, gehört sie dazu, wenn sie auf den Cent passt', () => {
  const kitchen = [entry('RE-1', 100000, { name: 'Flinke Sohle' }), entry('FS-1', 35700, { type: 'purchaseinvoice', name: 'Flinke Sohle' })], paid = [line('a', 64300, 'Flinke Sohle')];
  assert.deepEqual(plan(['RE-1'], paid, kitchen, { provider: 'Flinke Sohle' }), ['a', 'RE-1,FS-1', 0]);
  assert.match(plan(['RE-1'], paid, [kitchen[0]!, { ...kitchen[1]!, openCents: 35600 }], { provider: 'Flinke Sohle' }) as string, /^Der Beleg, den ich dazu finde, ergibt.*So viel behält kein Anbieter/);
  assert.match(plan(['RE-1'], paid, [...kitchen, { ...kitchen[1]!, id: 'FS-2', number: 'FS-2' }], { provider: 'Flinke Sohle' }) as string, /So viel behält/, 'zwei gleiche: Er rät nicht');
});

test('zur Wahl steht nur, was vor der Auszahlung verkauft war, aber das Wort des Nutzers gilt', () => {
  const entries = [entry('RE-1', 8000, { date: '2026-12-14' }), entry('RE-9', 8000, { date: '2026-12-16' })];
  assert.equal(plan([], [line('a', 7800)], entries), 'offen: RE-1');
  assert.deepEqual(plan(['RE-9'], [line('a', 7800)], entries), ['a', 'RE-9', 200]);
});

test('eine eingefügte Abrechnung: Er findet die Belege an der Nummer oder an Kunde und Betrag', () => {
  const statement = ['Auszahlung von Stripe', 'date;customer;description;gross;fee;net', '2026-12-10;Mühle Grünwald;Invoice RE-1;80.00;2.80;77.20', '2026-12-11;Schmiede Amboss;Order 5521;60.00;2.20;57.80', 'Total payout 135.00'].join('\n');
  assert.deepEqual(plan([], [line('a', 13500), line('b', 9900)], books, { statement }), ['a', 'RE-1,RE-2', 500]);
  const twice = [...books, entry('RE-3', 6000, { name: 'Schmiede Amboss' })];
  assert.match(plan([], [line('a', 13500)], twice, { statement }) as string, /80,00.*fehlt also noch eine Rechnung/, 'zwei gleiche Rechnungen: Er rät nicht');
});

test('Nummern nur aus Ziffern sind kein Teil von Beträgen, Tagen und längeren Nummern', () => {
  const entries = [entry('100', 5000), entry('2026', 100)];
  assert.deepEqual(plan(['100'], [line('a', 4900)], entries), ['a', '100', 100]);
  assert.equal(plan([], [line('a', 4900)], entries, { statement: 'Auszahlung über 100,00 € am 14.12.2026, Beleg 1.100 und 100-7' }), 'offen: 100,2026');
});

test('was nicht aufgeht, bucht er nicht', () => {
  assert.equal(plan([], [line('a', 13500)]), 'offen: RE-1,RE-2');
  assert.match(plan(['RE-1'], [line('a', 13500)]) as string, /fehlt also noch eine Rechnung/);
  assert.match(plan(['RE-1', 'RE-2'], [line('a', 9000)]) as string, /So viel behält kein Anbieter/);
  assert.match(plan(['RE-1'], [line('a', 13500)], books, { provider: 'Etsy' }) as string, /keine offene Auszahlung von Etsy/);
  assert.match(plan(['RE-1'], [line('a', 7800, 'Stripe', 'assigned'), line('b', -7800)]) as string, /keine offene Auszahlung/);
  assert.match(plan(['RE-1'], [line('a', 7800)], [entry('RE-1', 8000), entry('RE-1', 100, { id: 'x' })]) as string, /mehrfach/);
  assert.match(plan([], [line('a', 7800)], []) as string, /keine Rechnung offen/);
});

test('hat der Anbieter ein eigenes Konto, ist die Auszahlung eine Umbuchung', () => {
  assert.match(plan(['RE-1'], [line('a', 7800, 'PayPal'), { ...line('b', 8000, 'Mühle Grünwald'), account: 'PayPal Ritterberg' }], books, { provider: 'PayPal' }) as string, /eine Umbuchung/);
});

test('mehrere Auszahlungen: Betrag oder Summe entscheiden, sonst fragt er', () => {
  const all = [line('a', 13500), line('b', 7700), line('c', 7700)];
  assert.deepEqual(plan(['RE-1', 'RE-2'], all), ['a', 'RE-1,RE-2', 500]);
  assert.deepEqual(plan(['RE-1'], all), ['a', 'b', 'c']);
  assert.deepEqual(plan(['RE-1'], all.slice(0, 2), books, { cents: 7700 }), ['b', 'RE-1', 300]);
});

test('erkennt eine eingefügte Abrechnung auch mit Kommas als Trenner und mit runden Beträgen', () => {
  const rows = (row: string) => Array(5).fill(row).join('\n');
  for (const row of ['txn_0abc,charge,80.00,1.50,78.50,eur,2026-12-01 10:00,Erika Klee', 'Erika Klee; 80 €; bezahlt', 'Erika Klee  80,00  1,50']) assert.equal(isStatement(rows(row)), true, row);
  assert.equal(isStatement('Buch die 80 € von gestern.\nUnd die 20 €.\nDanke\nJohannes'), false);
});
