import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paidLikeTwo } from '../src/core/twinPaid.ts';

test('beide Belege bezahlt spricht für zwei Käufe, eine einzelne Abbuchung sagt nichts', () => {
  const receipt = { supplier: 'Blechkiste Computerhandel', date: '2026-12-10', grossCents: 118900 };
  const said = (...lines: [date: string, cents: number, name?: string][]) => paidLikeTwo(receipt, lines.map(([date, cents, name = 'BLECHKISTE COMPUTERHANDEL']) => ({ date, cents, name, purpose: '' })));
  assert.match(said(['2026-12-12', -237800])!, /Am 12\.12\.2026 wurden 2\.378,00 € abgebucht, genau der Betrag beider/);
  assert.match(said(['2026-12-12', -118900], ['2026-12-14', -118900])!, /1\.189,00 € wurden 2-mal abgebucht, am 12\.12\.2026 und am 14\.12\.2026/);
  assert.equal(said(['2026-12-12', -118900]), undefined);
  assert.equal(said(['2026-12-12', 237800]), undefined, 'ein Eingang');
  assert.equal(said(['2026-12-12', -237800, 'Rabenpost']), undefined, 'jemand anderes');
  assert.equal(said(['2026-12-12', -118900], ['2027-01-12', -118900]), undefined, 'der nächste Monat');
});
