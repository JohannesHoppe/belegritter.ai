import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Aliases } from '../src/core/aliases.ts';
import { apartFromCompanies, looksLikePerson, privateNames } from '../src/core/privateNames.ts';
import { sensitiveWork, tradeNames, type About } from '../src/knowledge/trades.ts';
import { AboutStore } from '../src/server/aboutStore.ts';

test('erkennt Menschen am Namen und lässt Betriebe stehen', () => {
  for (const name of ['Konrad Federkiel', 'FEDERKIEL, KONRAD', 'Dr. Berta Sandkorn', 'Hanna von der Mühlen', 'Familie Zugbrücke', 'Jule Neuhaus', 'Erika Buchholz', 'Nikita Imhof', 'Tom Kleindienst', 'Berta Bischof', 'Max und Erika Sandkorn', 'Max & Erika Sandkorn', 'Dipl.-Ing. Konrad Federkiel', 'Dr. med. dent. Berta Sandkorn', 'Jule Neuhaus geb. Sandkorn']) assert.equal(looksLikePerson(name), true, name);
  for (const name of ['Stadtwerke Beispielstadt', 'Tischlerei Hobelspan', 'Turmfunk Telekom GmbH', 'Finanzamt Musterstadt', 'Praxisbedarf Rollkur', 'Amboss & Söhne', 'PayPal', 'Akademie Kreuzband', 'Hof Zinnfeld', 'Hochbau Zinnen', 'Volksbank Musterstadt', 'Pflegedienst Burgwacht', 'Stadt Beispielstadt', 'Onlineshop Zinne']) assert.equal(looksLikePerson(name), false, name);
});

test('wer nur auf einer Rechnung oder am Konto steht, geht nicht mit Namen hinaus', () => {
  const lists = { customers: ['Konrad Federkiel', 'Federkiel', 'Krankenkasse Burgwacht'], payers: ['Emil Tannenzapfen', 'Rollkur Matten'], companies: ['Rollkur Matten'] };
  assert.deepEqual(privateNames({ ...lists, strict: false }), ['Konrad Federkiel', 'Emil Tannenzapfen']);
  assert.deepEqual(privateNames({ ...lists, strict: true }), ['Konrad Federkiel', 'Federkiel', 'Emil Tannenzapfen'], 'in einer Praxis zählt jeder Kunde, der kein Betrieb ist');
  const aliases = new Aliases();
  aliases.learn(privateNames({ ...lists, strict: true }).map((name) => ({ name })));
  assert.doesNotMatch(aliases.hide('Konrad Federkiel, RE-0085: 184,50 €; Emil Tannenzapfen, 120,00 €'), /Federkiel|Konrad|Emil|Tannenzapfen/);
});

test('erkennt hinter Herr und Frau auch Titel, Anfangsbuchstaben und Adelsnamen', () => {
  for (const text of ['Leg Frau Dr. med. Klee als Kundin an', 'Frau von Zinne hat bezahlt', 'Herr K. Rabe', 'Herrn Dipl.-Ing. Rabe', 'Frau Prof. Dr. van der Klee-Zinne', 'Die 952 € von Familie Rabe', 'Eheleute Klee']) assert.doesNotMatch(new Aliases().hide(text), /Klee|Zinne|Rabe/, text);
  assert.equal(new Aliases().hide('Der Herr hat bezahlt, die Frau nicht.'), 'Der Herr hat bezahlt, die Frau nicht.');
  assert.equal(new Aliases().hide('Das ist für meine Familie und privat.'), 'Das ist für meine Familie und privat.');
});

test('erkennt Telefonnummern und Kontonummern in jeder üblichen Schreibweise, Beträge und Rechnungsnummern nicht', () => {
  for (const text of ['(0351) 1234567', '0351 – 1234567', '0171.1234567', '+49 (0)351 1234567', '0351/1234567', 'de12123456780000003003', 'De12 1234 5678 0000 0030 03']) assert.match(new Aliases().hide(`Neu: ${text}.`), /^Neu: \[(Telefon|Konto) 1\]\.$/, text);
  for (const text of ['RE-2026-0815', '01.12.2026', '0,95 €', '01.12.–05.12.2026', '1.234,56 €', 'die 20 Teile', 'am 05.11.2026 um 10:30']) assert.equal(new Aliases().hide(text), text);
});

test('heißen zwei gleich, steht der Platzhalter für das geschriebene Wort und nicht für einen von beiden', () => {
  const aliases = new Aliases();
  aliases.learn([{ name: 'Eva Müller', also: ['Müller'] }, { name: 'Hans Müller', also: ['Müller'] }]);
  assert.equal(aliases.show(aliases.hide('Rechnung an Müller')), 'Rechnung an Müller');
  assert.equal(aliases.show(aliases.hide('Rechnung an Hans Müller')), 'Rechnung an Hans Müller');
  assert.doesNotMatch(aliases.hide('Herrn Müller, Eva Müller'), /Müller/);
  aliases.learn([{ name: 'Zita Amboss' }]);
  assert.doesNotMatch(aliases.hide('Eva Müller'), /Müller/, 'er vergisst niemanden');
});

test('eine Firma mit dem Nachnamen eines Kontakts bekommt beim Zurücksetzen keinen Vornamen', () => {
  const aliases = new Aliases(), eva = { name: 'Eva Müller', also: ['Müller', 'Müller, Eva'] };
  // Wer schon früher versteckt war, kommt mit seiner alten Kurzform wieder.
  aliases.learn([eva, ...apartFromCompanies([eva, { name: 'Zita Amboss', also: ['Amboss'] }], ['Elektro Müller GmbH'])]);
  for (const text of ['Rechnung an die Elektro Müller GmbH', 'Eva Müller zahlt', 'für Müller, Eva']) assert.equal(aliases.show(aliases.hide(text)).replace('Eva Müller', 'Müller, Eva'), text.replace('Eva Müller', 'Müller, Eva'));
  assert.doesNotMatch(aliases.hide('Herr Müller, Eva Müller, müller'), /müller/i);
  assert.equal(aliases.show(aliases.hide('Amboss')), 'Zita Amboss');
});

test('ein Nachname, der auch ein gewöhnliches Wort ist, zählt nur großgeschrieben', () => {
  const aliases = new Aliases();
  aliases.learn([{ name: 'Eva Kurz', also: ['Kurz'] }]);
  assert.equal(aliases.hide('Zeig mir kurz die Umsätze'), 'Zeig mir kurz die Umsätze');
  assert.doesNotMatch(aliases.hide('Rechnung an Kurz und eva kurz'), /kurz/i);
});

test('weiß, bei welchen Berufen die Daten besonders heikel sind', () => {
  const by = (about: Partial<About>) => sensitiveWork({ trades: [], text: '', ...about });
  assert.deepEqual(tradeNames.filter((name) => by({ trades: [name] })), ['heilberuf', 'therapie', 'kanzlei']);
  for (const text of ['Ich bin Hebamme.', 'Wir sind ein kleiner Pflegedienst', 'Tierärztin auf dem Land', 'Ich mache Ergotherapie', 'Rechtsanwältin für Familienrecht', 'Ich bin Steuerberater']) assert.equal(by({ text }), true, text);
  for (const text of ['Ich baue Webseiten für Handwerker.', 'Ich repariere Fahrräder.', 'Meine Steuerberaterin macht den Jahresabschluss.', 'Notarztwagen lackiere ich nicht']) assert.equal(by({ text }), false, text);
  assert.equal(new AboutStore({ own: JSON.stringify({ trades: ['heilberuf'], text: '' }) }).sensitive, true);
});

test('ein Zahlungsdienst ist ein Betrieb: Als Person verdeckt, hielte die KI seine Auszahlungen für privat', () => {
  assert.deepEqual(privateNames({ customers: [], payers: ['Kartenfix Zahlungsdienst', 'Nordlicht Bezahldienst', 'Mira Kleindienst'], companies: [], strict: false }), ['Mira Kleindienst']);
});
