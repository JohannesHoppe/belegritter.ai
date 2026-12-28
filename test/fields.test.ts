import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { day } from '../src/agent/fields.ts';

test('ein Tag aus der KI muss im Kalender stehen, das Modell bekommt dafür nur das kurze Format', () => {
  for (const good of ['2026-12-28', '2028-02-29']) assert.equal(day.parse(good), good);
  for (const bad of ['2026-02-30', '2027-02-29', '28.12.2026', '2026-1-5', '']) assert.equal(day.safeParse(bad).success, false, bad);
  assert.deepEqual(z.toJSONSchema(z.object({ tag: day })).properties, { tag: { type: 'string', format: 'date' } });
});
