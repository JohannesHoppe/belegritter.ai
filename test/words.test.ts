import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explain } from '../src/core/words.ts';

test('Meldungen des Browsers und des Netzes werden zu Sätzen, eigene bleiben', () => {
  assert.match(explain(new Error('locator.click: Timeout 5000ms exceeded.\nCall log:\n  - waiting')), /^Im Lexware-Fenster ging es nicht weiter/);
  assert.match(explain(new Error('page.goto: net::ERR_INTERNET_DISCONNECTED at https://beispiel.invalid')), /erreiche Lexware gerade nicht/);
  assert.match(explain(new Error('page.click: Target page, context or browser has been closed')), /Fenster ging zu/);
  assert.match(explain(new TypeError('fetch failed')), /Internetverbindung/);
  assert.equal(explain(new Error('Nicht gebucht: Der Beleg ist storniert.')), 'Nicht gebucht: Der Beleg ist storniert.');
});
