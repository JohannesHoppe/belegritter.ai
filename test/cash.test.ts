import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shortDay } from '../src/core/cash.ts';

test('die Kasse darf an keinem Tag ins Minus, auch wenn heute genug darin ist', () => {
  // Anfangs 100 €, am 10. gehen 80 € hinaus, am 20. kommen 500 € dazu.
  const entries = [{ date: '2026-12-20', cents: 50000 }, { date: '2026-12-10', cents: -8000 }], balance = 52000;
  const short = (date: string, cents: number) => shortDay(entries, balance, { date, cents });
  assert.equal(short('2026-12-21', -52000), undefined);
  assert.deepEqual(short('2026-12-15', -3000), { date: '2026-12-15', cents: 2000 });
  assert.deepEqual(short('2026-12-05', -3000), { date: '2026-12-10', cents: 2000 }, 'am 5. reicht es, aber nicht mehr am 10.');
  assert.equal(short('2026-12-15', -2000), undefined);
  assert.equal(short('2026-12-15', 100), undefined, 'Geld hineinlegen geht immer');
  assert.deepEqual(shortDay([], 0, { date: '2026-12-15', cents: -1 }), { date: '2026-12-15', cents: 0 });
});
