import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { monthTodos } from '../src/core/monthTodo.ts';

let next = 0;
const entry = (date: string | undefined, more: Partial<Entry> = {}): Entry => ({ id: `e${next++}`, type: 'purchaseinvoice', status: 'open', name: 'Turmfunk GmbH', number: `N${next}`, ...(date ? { date } : {}), created: date ?? '2026-11-01', grossCents: 1000, ...more });
const line = (date: string, state: string, name = 'Kistenwerk') => ({ date, name, purpose: 'Lastschrift', cents: -4711, state });
const run = (entries: Entry[], lines: ReturnType<typeof line>[] = [line('2026-10-01', 'assigned'), line('2026-12-01', 'assigned')], today = '2026-12-05') => monthTodos(entries, lines, '2026-11', today).map((t) => [t.kind, t.items]);

test('ein aufgeräumter Monat hat nichts mehr zu klären', () => {
  assert.deepEqual(run(['08', '09', '10', '11'].map((m) => entry(`2026-${m}-03`))), []);
});

test('Ungeprüftes, Belege ohne Datum, eigene Entwürfe und offene Umsätze stehen da, andere Monate nicht', () => {
  assert.deepEqual(run([
    entry('2026-11-03', { status: 'unchecked', number: 'A1' }), entry('2026-10-03', { status: 'unchecked' }), entry(undefined, { status: 'unchecked', name: '', number: 'U1' }),
    entry('2026-11-30', { status: 'draft', type: 'invoice', name: 'Mühle', number: 'R1' }), entry('2026-11-30', { status: 'draft', type: 'quotation' }),
  ], [line('2026-10-31', 'open'), line('2026-11-04', 'open'), line('2026-11-05', 'suggested', 'Kino'), line('2026-11-30', 'assigned')]), [
    ['unchecked', ['Turmfunk GmbH, A1']], ['undated', ['Ohne Namen, U1']], ['draft', ['Mühle, R1']], ['open', ['Kistenwerk, 04.11.2026', 'Kino, 05.11.2026']],
  ]);
});

test('was jemand anders gebucht hat, ist nicht offen, zählt aber für die Zeit, aus der er Umsätze kennt', () => {
  const settled = { ...line('2026-12-01', 'open'), settled: true as const };
  assert.deepEqual(run([], [line('2026-10-01', 'assigned'), { ...line('2026-11-12', 'open'), settled: true as const }, settled]), []);
});

test('unbekannte Umsätze gelten nicht als erledigt', () => {
  assert.deepEqual(run([], []), [['unread', []]]);
  assert.match(monthTodos([], [line('2026-11-10', 'assigned')], '2026-11', '2026-12-05')[0]!.message, /erst ab dem 10\.11\.2026/);
  assert.match(monthTodos([], [line('2026-10-10', 'assigned'), line('2026-11-20', 'assigned')], '2026-11', '2026-12-05')[0]!.message, /jüngste Umsatz, den ich kenne, ist vom 20\.11\.2026/);
  assert.deepEqual(run([], [line('2026-10-10', 'assigned'), line('2026-11-30', 'assigned')]), []);
});

test('eine monatliche Rechnung, die ausbleibt, fällt auf, auch über den Jahreswechsel', () => {
  const months = (...list: string[]) => list.map((m) => entry(`${m}-03`));
  assert.deepEqual(run(months('2026-08', '2026-09', '2026-10')), [['missing', ['Turmfunk GmbH']]]);
  assert.deepEqual(run(months('2026-08', '2026-10')), [], 'nicht jeden Monat');
  assert.deepEqual(run(months('2026-09', '2026-10')), [], 'zwei Monate sind noch keine Gewohnheit');
  assert.deepEqual(run([...months('2026-08', '2026-09', '2026-10'), entry('2026-11-09', { name: 'Turmfunk', status: 'unchecked' })]).map(([kind]) => kind), ['unchecked'], 'sie ist da, nur nicht gebucht');
  assert.deepEqual(run(['08', '09', '10'].map((m) => entry(`2026-${m}-03`, { name: 'Sammellieferant' }))), []);
  assert.deepEqual(monthTodos(months('2026-10', '2026-11', '2026-12'), [line('2026-12-31', 'assigned'), line('2027-01-31', 'assigned')], '2027-01', '2027-02-01').map((t) => t.kind), ['missing']);
  assert.deepEqual(run(months('2026-08', '2026-09', '2026-10'), undefined, '2026-11-20'), [['running', []]], 'im laufenden Monat kann sie noch kommen');
});

test('fehlt nur bei einem Konto das Monatsende, steht es da, ein stillgelegtes Konto stört nicht', () => {
  const on = (account: string, date: string) => ({ ...line(date, 'assigned'), account });
  const todos = monthTodos([], [on('Giro', '2026-10-01'), on('Giro', '2026-11-30'), on('Karte', '2026-11-03'), on('Altes Konto', '2025-02-01')], '2026-11', '2026-12-05');
  assert.equal(todos.length, 1);
  assert.match(todos[0]!.message, /jüngste Umsatz auf Karte, den ich kenne, ist vom 03\.11\.2026/);
});

test('wer Bargeld oder Karten annimmt, erfährt, wenn die Tageseinnahmen eines Monats fehlen', () => {
  const till = [line('2026-10-01', 'assigned'), { ...line('2026-12-01', 'assigned'), name: 'Bareinzahlung', cents: 95000 }];
  assert.deepEqual(run([entry('2026-11-05', { type: 'invoice' })], till), [['takings', []]], 'eine Rechnung an einen Kunden ersetzt sie nicht');
  const day = (date: string) => entry(date, { type: 'salesinvoice', number: `KASSE-${date}` }), days = (month: string, ...on: number[]) => on.map((d) => day(`${month}-${String(d).padStart(2, '0')}`));
  assert.deepEqual(run([day('2026-11-05')], till), [['takings', ['05.11.2026']]], 'ein einziger Tag ist zu wenig');
  assert.deepEqual(run(days('2026-11', 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 16), till), []);
  assert.deepEqual(run([...days('2026-10', 3, 10, 17, 24), ...days('2026-11', 7, 14, 21, 28)], till), [], 'ein Marktstand hat nur samstags offen');
  assert.deepEqual(run(days('2026-10', 5, 6, 7)), [['takings', []]], 'im Monat davor gab es welche');
  assert.deepEqual(run(days('2026-10', 5)), [], 'eine einzelne Barzahlung ist keine Kasse');
  assert.deepEqual(run([entry('2026-11-05', { type: 'invoice' })]), [], 'ohne Kasse fehlt nichts');
});

test('Einnahmen, die nur im Kassenbuch stehen, nennt er mit Tag und Summe, und schickt niemanden mehr selbst nachsehen', () => {
  const cash = (date: string, name: string, cents: number) => ({ ...line(date, 'open'), name, cents });
  const todos = monthTodos([], [{ ...line('2026-12-01', 'assigned'), name: 'Bareinzahlung', cents: 95000 }], '2026-11', '2026-12-05', [cash('2026-11-05', 'Einnahmen (4400)', 61240), cash('2026-11-06', 'Einnahmen (4400)', 14360), cash('2026-11-07', 'RE-1', 5000), cash('2026-11-07', 'Privateinlagen', 900), cash('2026-10-07', 'Einnahmen (4400)', 100)]);
  const [byHand] = todos.filter((t) => t.kind === 'takings');
  assert.match(byHand!.message, /^2 Einnahmen stehen nur im Kassenbuch, ohne Beleg, zusammen 756,00.€/);
  assert.deepEqual(byHand!.items.map((i) => i.replace(/\s/g, ' ')), ['05.11.2026: 612,40 €', '06.11.2026: 143,60 €']);
});
