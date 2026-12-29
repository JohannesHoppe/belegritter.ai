import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { unknown } from '../src/lexware/transactions.ts';
import { besideList, besideQuestion, explain } from '../src/core/words.ts';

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

test('steht die Frage schon mit Knöpfen da, fragt der Text daneben nicht noch einmal', () => {
  const question = 'Soll ich die neuen Belege buchen? Burg GmbH, 1.130,50 € Turmfunk, 78,66 €';
  assert.equal(besideQuestion('Ich soll diese Belege buchen: Burg (1.130,50 €) und Turmfunk (78,66 €). Soll ich loslegen?', question), '');
  assert.equal(besideQuestion('Der Beleg über 78,66 € ist vielleicht doppelt. Soll ich loslegen?', question), 'Der Beleg über 78,66 € ist vielleicht doppelt.', 'eine Warnung geht nicht verloren');
  for (const own of ['Burg kostet 1.130,50 €, bisher waren es 900,00 €. Passt das?', 'Soll ich auch gleich eine Mail schreiben?']) assert.equal(besideQuestion(own, question), own, 'eine neue Frage bleibt stehen');
  assert.equal(besideQuestion('Ich bin bereit: Burg (1.130,50 €) und Turmfunk (78,66 €). Die Frage dazu siehst du gleich mit Ja und Nein.', question), '');
  assert.equal(besideQuestion('Ich soll zwei Belege buchen: Burg e. V. (1.130,50 €) und Turmfunk Inc. (78,66 €). Ich buche nur, was eindeutig ist.', question), 'Ich buche nur, was eindeutig ist.', 'der Punkt in „e. V.“ trennt nicht');
  assert.equal(besideQuestion('Bitte bestätige das mit Ja. War der andere privat?', question), 'War der andere privat?');
  assert.equal(besideQuestion('Danach schreiben wir das Angebot.', question), 'Danach schreiben wir das Angebot.');
  assert.equal(besideQuestion('Das war am 21. Dezember. Soll ich das so buchen?', question), 'Das war am 21. Dezember.');
});

test('steht eine Liste schon da, zählt der Text darunter sie nicht noch einmal auf', () => {
  const list = ['27.12.2026, Tresorwacht GmbH, 57,12 €', '21.12.2026, Burgbank, 0,73 €', 'Außerdem: 3 Umsätze sind noch ungeklärt.'];
  assert.equal(besideList('Zu zwei Ausgaben fehlt noch ein Beleg:\n\n- 27.12.2026, Tresorwacht GmbH, 57,12 €\n- 21.12.2026, Burgbank, 0,73 €\n\nDie Bankgebühr braucht keinen.', list), 'Die Bankgebühr braucht keinen.');
  assert.equal(besideList('Hier sind sie:\n1. Tresorwacht GmbH, 57,12 €\n2. Burgbank, 0,73 €', list), '', 'auch ohne Datum und mit Nummern');
  for (const own of ['Davon fehlt noch:\n- 21.12.2026, Burgbank, 0,73 €', 'So geht es:\n- Tresorwacht GmbH\n- Burgbank\n- Lad beide Belege hoch', 'Zu zwei Ausgaben fehlt ein Beleg.']) assert.equal(besideList(own, list), own, 'ein Teil oder etwas Neues ist seine Antwort');
});
