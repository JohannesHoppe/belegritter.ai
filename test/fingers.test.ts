import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkLostTap } from './fixtures/fingers.ts';

const at = (...events: string[]) => events.map((event) => `2.8 s ${event} bei 100,270 auf Handy koppeln`);

test('ein Fingertipp ohne Wirkung ist nur in Ordnung, wenn Safari ihn abgebrochen hat', () => {
  checkLostTap(['0.9 s pageshow', ...at('pointerdown', 'pointercancel')]);
  assert.throws(() => { checkLostTap(at('pointerdown', 'pointerup', 'click')); }, /App tat nichts/);
  assert.throws(() => { checkLostTap(at('pointerdown', 'pointercancel', 'pointerdown', 'pointerup', 'click')); }, /App tat nichts/);
  assert.throws(() => { checkLostTap(['0.9 s pageshow']); }, /Angekommen: nichts/);
  assert.throws(() => { checkLostTap(at('pointerdown')); }, /Angekommen: pointerdown/);
});
