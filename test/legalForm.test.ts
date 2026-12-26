import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasNoPrivate, isCorporation } from '../src/core/legalForm.ts';

test('die Rechtsform steht im Namen des Betriebs', () => {
  for (const name of ['Burgbau GmbH', 'Burgbau gGmbH', 'Burgbau UG (haftungsbeschränkt)', 'Zinnen AG']) assert.deepEqual([isCorporation(name), hasNoPrivate(name)], [true, true], name);
  assert.deepEqual([isCorporation('Turm KG'), hasNoPrivate('Turm KG')], [false, true]);
  for (const name of ['Elektro Ritterberg', 'Ritterberg e.K.', 'Zugbrücke GbR', 'Magdas Laden', 'Aggregate Burg']) assert.deepEqual([isCorporation(name), hasNoPrivate(name)], [false, false], name);
});
