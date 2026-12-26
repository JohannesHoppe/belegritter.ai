import assert from 'node:assert/strict';
import { test } from 'node:test';
import { positionsTotal } from '../src/core/changeItems.ts';

/** Je Zeile Menge, Preis, Rabatt und Steuersatz, dann der Rabatt auf alles und die Summe, die Lexware am 2026-12-26 im Testkonto dafür ausrechnete. */
test('rundet wie Lexware', () => {
  for (const [type, rows, discount, gross] of [
    ['net', [[4, 4150, 10, 19]], {percent: 7.5}, 16445],
    ['net', [[1, 1005, 0, 19]], {percent: 10}, 1076],
    ['net', [[3, 3333, 7.5, 19], [1.5, 3333, 10, 19]], {}, 16361],
    ['net', [[3, 3333, 7.5, 19], [1.5, 3333, 10, 7]], {}, 15821],
    ['net', [[1, 10003, 0, 19], [1, 5001, 0, 7]], {percent: 7.5}, 15961],
    ['net', [[1, 10005, 0, 19], [1, 5009, 0, 7]], {cents: 1000}, 16115],
    ['net', [[1.5, 3333, 0, 19], [2.5, 3333, 0, 19], [0.5, 3333, 0, 19]], {percent: 3}, 17315],
    ['gross', [[1.5, 3333, 10, 19], [1, 1005, 0, 7]], {percent: 7.5}, 5092],
    ['gross', [[4, 4150, 10, 19]], {percent: 7.5}, 13819],
    ['gross', [[1.5, 3333, 0, 19], [2.5, 3333, 0, 19]], {cents: 777}, 12556],
    ['net', [[1, 3, 0, 19], [1, 3, 0, 19], [1, 3, 0, 19]], {}, 11],
    ['net', [[7, 1999, 3.3, 19], [11, 777, 1.7, 7]], {percent: 2.2}, 24539],
  ] as ['net' | 'gross', [number, number, number, number][], { percent?: number; cents?: number }, number][]) {
    const positions = rows.map(([quantity, unitCents, discountPercent, taxPercent]) => ({ name: 'x', unit: 'Stück', quantity, unitCents, discountPercent, taxPercent }));
    assert.equal(positionsTotal(positions, type === 'net', discount), gross, JSON.stringify(rows));
  }
});
