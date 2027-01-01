import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shortened } from './shortWaits.ts';

test('kurze Fristen bleiben, lange werden kürzer, aber nie so kurz, dass ein langsamer Rechner wie eine fehlende Antwort aussieht', () => {
  for (const ms of [300, 1500, 2000]) assert.equal(shortened(ms), ms);
  for (const ms of [5000, 10_000, 30_000, 60_000]) assert.ok(shortened(ms) >= 2000 && shortened(ms) <= 6000, String(ms));
});
