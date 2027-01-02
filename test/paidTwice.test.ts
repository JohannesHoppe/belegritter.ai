import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findPaidTwice } from '../src/core/paidTwice.ts';

const pay = (id: string, date: string, cents = -184627, more: { name?: string; purpose?: string; state?: string; settled?: true } = {}) => ({ id, date, cents, name: 'Mira Kamm', purpose: 'Gehalt', state: 'open', ...more });

test('zweimal derselbe Betrag an denselben Empfänger in kurzem Abstand fällt auf', () => {
  const [found, ...more] = findPaidTwice([pay('b', '2026-12-24'), pay('a', '2026-12-10'), pay('c', '2026-12-10', -184627, { name: 'Jule Borste' })]);
  assert.deepEqual([found!.ids, more], [['a', 'b'], []]);
  assert.match(found!.message, /^An Mira Kamm gingen am 10\.12\.2026 und am 24\.12\.2026 jeweils 1\.846,27\s€\. Ist das doppelt bezahlt\?$/);
  assert.match(findPaidTwice([pay('a', '2026-12-10'), pay('b', '2026-12-10')])[0]!.message, /am 10\.12\.2026 zweimal/);
  assert.equal(findPaidTwice([pay('a', '2026-12-10', -184627, { state: 'assigned' }), pay('b', '2026-12-24')]).length, 1, 'die zweite ist noch ungeklärt');
});

test('was regelmäßig, klein, geklärt oder eine andere Rechnung ist, fällt nicht auf', () => {
  assert.deepEqual(findPaidTwice([pay('a', '2026-11-24'), pay('b', '2026-12-24')]), [], 'jeden Monat');
  assert.deepEqual(findPaidTwice(['03', '10', '17'].map((d) => pay(d, `2026-12-${d}`))), [], 'jede Woche');
  assert.deepEqual(findPaidTwice([pay('a', '2026-12-10', -1500), pay('b', '2026-12-11', -1500)]), []);
  assert.deepEqual(findPaidTwice([pay('a', '2026-12-10', 184627), pay('b', '2026-12-11', 184627)]), [], 'Eingänge');
  assert.deepEqual(findPaidTwice([pay('a', '2026-12-10', -184627, { state: 'assigned' }), pay('b', '2026-12-11', -184627, { state: 'assigned' })]), []);
  assert.deepEqual(findPaidTwice([pay('a', '2026-12-10', -184627, { settled: true }), pay('b', '2026-12-11', -184627, { state: 'assigned' })]), [], 'eine hat jemand anders gebucht');
  assert.deepEqual(findPaidTwice([pay('a', '2026-12-10', -184627, { purpose: 'HZ-34' }), pay('b', '2026-12-11', -184627, { purpose: 'HZ-35' })]), []);
});
