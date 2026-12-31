import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { lateBills, lateLines, type LateItem } from '../src/core/late.ts';

const bill = (id: string, name: string, due?: string): Entry => ({ id, type: 'purchaseinvoice', status: 'open', name, created: '2026-11-01', grossCents: 11_900, openCents: 11_900, ...(due ? { due } : {}) });

test('überfällig ist, was gestern bezahlt sein musste, und Steuern stehen vorn', () => {
  const late = lateLines(lateBills([bill('a', 'Holz GmbH', '2026-11-20'), bill('b', 'Finanzamt Musterstadt', '2026-12-10T00:00:00.000+01:00'), bill('c', 'Farben KG', '2026-12-31'), bill('d', 'Ohne Frist'), bill('e', 'Glas AG', '2026-11-02')], '2026-12-31'));
  assert.equal(late.more, undefined);
  assert.deepEqual(late.rows.map((l) => [l.id, l.tax]), [['b', true], ['e', false], ['a', false]]);
  assert.match(late.rows[0]!.text, /^119,00\s€, fällig war der 10\.12\.2026 \(Finanzamt Musterstadt\)$/);
});

test('bei vielen offenen Rechnungen stehen nur Steuern und die drei ältesten einzeln da', () => {
  const many = Array.from({ length: 9 }, (_, i) => bill(`r${i}`, `Firma ${i}`, `2026-11-0${9 - i}`));
  const { rows, more } = lateLines(lateBills([...many, bill('s', 'Finanzkasse Musterstadt', '2026-12-10'), bill('t', 'Finanzamt Musterstadt', '2026-12-11')], '2026-12-31'));
  assert.deepEqual(rows.map((l) => l.id), ['s', 't', 'r8', 'r7', 'r6']);
  assert.deepEqual(more, { count: 6, cents: 6 * 11_900 });
});

test('jede Zeile ist gleich gebaut: vorn Steuerart oder Empfänger, dann Betrag und Tag', () => {
  const items: LateItem[] = [
    ...lateBills([{ ...bill('a', 'Holz GmbH', '2026-11-20'), number: 'R-7' }, bill('b', 'Finanzamt Musterstadt', '2026-12-10')], '2026-12-31', () => 'Umsatzsteuer-Voranmeldung November 2026'),
    { id: 'rate:income:x', what: 'Einkommensteuer', cents: 50_000, due: '2026-12-10', detail: 'Vorauszahlung', tax: true },
    { id: 'regel:1', what: 'Steuer', due: '2026-12-10', detail: 'Finanzamt', tax: true, expected: true },
    { id: 'regel:2', what: 'Vermieter', due: '2026-12-03', tax: false, expected: true },
  ];
  const { rows } = lateLines(items);
  assert.deepEqual(rows.map((r) => r.what), ['Steuer', 'Umsatzsteuer', 'Einkommensteuer', 'Vermieter', 'Holz GmbH']);
  for (const { text } of rows) assert.match(text, /^(\d[\d.]*,\d\d\s€|Betrag unbekannt), fällig war der \d\d\.\d\d\.2026( \([^)]+\))?$/);
});

test('dieselbe Steuer steht nicht mit und ohne Betrag da', () => {
  const bills = lateBills([bill('b', 'Finanzamt Musterstadt', '2026-12-10')], '2026-12-31', () => 'Umsatzsteuer November');
  const rule: LateItem = { id: 'regel:1', what: 'Umsatzsteuer', due: '2026-12-10', tax: true, expected: true };
  assert.deepEqual(lateLines([...bills, rule]).rows.map((r) => r.id), ['b']);
  assert.deepEqual(lateLines([...bills, { ...rule, due: '2026-11-10' }]).rows.map((r) => r.id), ['regel:1', 'b']);
});
