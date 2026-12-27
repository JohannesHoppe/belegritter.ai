import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasNoPrivate, isCorporation, noPrivateText } from '../src/core/legalForm.ts';

test('die Rechtsform steht im Namen des Betriebs', () => {
  for (const name of ['Burgbau GmbH', 'Burgbau gGmbH', 'Burgbau UG (haftungsbeschränkt)', 'Zinnen AG']) assert.deepEqual([isCorporation(name), hasNoPrivate(name)], [true, true], name);
  assert.deepEqual([isCorporation('Turm KG'), hasNoPrivate('Turm KG')], [false, true]);
  for (const name of ['Turm KG', 'Burgbau GmbH & Co. KG']) assert.match(noPrivateText(name), /Entnahme Kommanditisten/, name);
  assert.match(noPrivateText('Burgbau GmbH'), /Verrechnungskonto/);
  // So heißen sie in den Einstellungen von Lexware.
  for (const form of ['Gesellschaft mit beschränkter Haftung (GmbH)', 'Unternehmergesellschaft (haftungsbeschränkt) (UG haftungsbeschränkt)', 'Limited Company (Ltd.)', 'Eingetragene Genossenschaft (e.G.)']) assert.deepEqual([isCorporation(form), hasNoPrivate(form)], [true, true], form);
  assert.match(noPrivateText('GmbH & Compagnie Kommanditgesellschaft (GmbH & Co. KG)'), /Entnahme Kommanditisten/);
  for (const form of ['Freiberufler', 'Einzelunternehmen', 'Gewerbetreibender', 'Gesellschaft bürgerlichen Rechts (GbR)', 'Offene Handelsgesellschaft (OHG)', 'Partnerschaftsgesellschaft (PartG)']) assert.deepEqual([isCorporation(form), hasNoPrivate(form)], [false, false], form);
  for (const name of ['Elektro Ritterberg', 'Ritterberg e.K.', 'Zugbrücke GbR', 'Magdas Laden', 'Aggregate Burg']) assert.deepEqual([isCorporation(name), hasNoPrivate(name)], [false, false], name);
});
