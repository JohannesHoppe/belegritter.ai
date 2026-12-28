import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { unknown } from '../src/lexware/transactions.ts';
import { explain } from '../src/core/words.ts';

test('volle Festplatte: SQLite und das Dateisystem melden es auf Englisch, der Nutzer liest es auf Deutsch', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE t (x TEXT); PRAGMA max_page_count = 2');
  assert.throws(() => { for (let i = 0; i < 100; i++) db.prepare('INSERT INTO t VALUES (?)').run('x'.repeat(1000)); }, (error: Error) => /kein Platz mehr/.test(explain(error)));
  db.close();
  assert.match(explain(new Error('ENOSPC: no space left on device, write')), /kein Platz mehr/);
});

test('Meldungen des Browsers und des Netzes werden zu Sätzen, eigene bleiben', () => {
  assert.match(explain(new Error('locator.click: Timeout 5000ms exceeded.\nCall log:\n  - waiting')), /^Im Lexware-Fenster ging es nicht weiter/);
  assert.match(explain(new Error('page.goto: net::ERR_INTERNET_DISCONNECTED at https://beispiel.invalid')), /erreiche Lexware gerade nicht/);
  assert.match(explain(new Error('page.click: Target page, context or browser has been closed')), /Fenster ging zu/);
  assert.match(explain(new TypeError('fetch failed')), /Internetverbindung/);
  assert.equal(explain(new Error('Nicht gebucht: Der Beleg ist storniert.')), 'Nicht gebucht: Der Beleg ist storniert.');
});

test('sieht die Seite von Lexware anders aus, liest der Nutzer den nächsten Schritt und kein Stichwort', () => {
  const shown = (what: string) => { try { return unknown(what); } catch (error) { return explain(error); } };
  for (const what of ['Betrag der Zahlung', 'Konto (Bank)']) {
    assert.match(shown(what), /^Die Lexware-Seite sieht anders aus als erwartet\. Ich habe angehalten\. Sieh bitte im Lexware-Fenster nach/);
    assert.throws(() => unknown(what), (error: Error) => error.message.includes(what), 'im Mitschnitt steht es');
  }
});
