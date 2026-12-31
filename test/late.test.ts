import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { lateBills } from '../src/core/late.ts';

const bill = (id: string, name: string, due?: string): Entry => ({ id, type: 'purchaseinvoice', status: 'open', name, created: '2026-11-01', grossCents: 11_900, openCents: 11_900, ...(due ? { due } : {}) });

test('überfällig ist, was gestern bezahlt sein musste, und Steuern stehen vorn', () => {
  const late = lateBills([bill('a', 'Holz GmbH', '2026-11-20'), bill('b', 'Finanzamt Musterstadt', '2026-12-10T00:00:00.000+01:00'), bill('c', 'Farben KG', '2026-12-31'), bill('d', 'Ohne Frist'), bill('e', 'Glas AG', '2026-11-02')], '2026-12-31');
  assert.equal(late.more, undefined);
  assert.deepEqual(late.rows.map((l) => [l.id, l.tax]), [['b', true], ['e', false], ['a', false]]);
  assert.match(late.rows[0]!.text, /^Finanzamt Musterstadt: 119,00\s€, fällig war der 10\.12\.2026$/);
});

test('bei vielen offenen Rechnungen stehen nur Steuern und die drei ältesten einzeln da', () => {
  const many = Array.from({ length: 9 }, (_, i) => bill(`r${i}`, `Firma ${i}`, `2026-11-0${9 - i}`));
  const { rows, more } = lateBills([...many, bill('s', 'Finanzkasse Musterstadt', '2026-12-10'), bill('t', 'Finanzamt Musterstadt', '2026-12-11')], '2026-12-31');
  assert.deepEqual(rows.map((l) => l.id), ['s', 't', 'r8', 'r7', 'r6']);
  assert.deepEqual(more, { count: 6, cents: 6 * 11_900 });
});
