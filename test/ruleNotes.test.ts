import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitsPosition } from '../src/core/decide.ts';
import { ruleNotes } from '../src/core/ruleNotes.ts';
import type { BookRule, Condition } from '../src/core/rules.ts';

const book = (text: string, category: string, when: Condition): BookRule => ({ type: 'book', name: text, text, category, when, autonomous: false });

test('das Grundwort steht hinten: Weizenmehl ist Mehl, ein Mehlsilo nicht', () => {
  for (const [word, text] of [['Mehl', 'Weizenmehl und Dinkelmehl'], ['Mehl', 'Leihgebühr Mehlsilo, Mehl'], ['Kaffee', 'Kaffee, belegte Brötchen'], ['Telefon', 'Telefongebühren Mai'], ['Paket', 'Pakete Inland'], ['Hosting', 'Webhosting-Paket S'], ['Super E10', '31,2 l Super E10']] as const) assert.ok(fitsPosition({ words: [word] }, text), `${word}: ${text}`);
  for (const [word, text] of [['Mehl', 'Leihgebühr Mehlsilo'], ['Kaffee', 'Kaffeemaschine'], ['Paketversand', 'Versand Inland']] as const) assert.ok(!fitsPosition({ words: [word] }, text), `${word}: ${text}`);
});

test('vor dem Speichern sagt er, was widerspricht und welche offenen Posten passen', () => {
  const mill = { supplier: 'Mühle Windflügel', grossCents: 22334, positions: [{ text: 'Rosinen und Mandeln', netCents: 1, taxPercent: 7 }, { text: 'Leihgebühr Mehlsilo', netCents: 1, taxPercent: 19 }] };
  const rent = book('Silo ist Miete.', 'Miete', { suppliers: ['Mühle'], words: ['Silo'] });
  assert.deepEqual(ruleNotes(rent, [], [mill, { ...mill, supplier: 'Rabenpost' }]), ['Passt bei den offenen Belegen auf „Leihgebühr Mehlsilo“ von Mühle Windflügel.', 'Passt nicht auf „Rosinen und Mandeln“ von Mühle Windflügel.']);
  const wood = (text: string, supplier = 'Holzhandel Jahresring') => ({ supplier, grossCents: 1000, positions: [{ text, netCents: 1, taxPercent: 19 }] });
  assert.deepEqual(ruleNotes(book('Holz ist Material.', 'Materialeinkauf', { words: ['Holz'] }), [], [wood('Leimholz'), wood('Bauholz'), wood('Leimholz'), wood('Altholz', 'Rabenpost')]), ['Passt bei den offenen Belegen auf „Leimholz“, „Bauholz“ von Holzhandel Jahresring, „Altholz“ von Rabenpost.']);
  const goods = (when: Condition) => book('Mühle ist Wareneinkauf.', 'Wareneinkauf', when), against = (when: Condition) => ruleNotes(rent, [goods(when)], []).length;
  assert.match(ruleNotes(rent, [goods({ suppliers: ['Mühle Windflügel'], words: ['Mehlsilo'] })], [])[0]!, /Widerspricht deiner Regel „Mühle ist Wareneinkauf\.“/);
  assert.equal(against({ suppliers: ['Mühle'] }), 0, 'die genauere geht vor');
  assert.equal(against({ suppliers: ['Mühle'], words: ['Mehl'] }), 0, 'andere Posten');
  assert.equal(against({ suppliers: ['Rabenpost'], words: ['Silo'] }), 0, 'anderer Lieferant');
  const post = book('Rabenpost ist Porto.', 'Porto', { suppliers: ['Rabenpost'] }), onlyWood = book('Holz ist Material.', 'Materialeinkauf', { words: ['Holz'] });
  assert.deepEqual(ruleNotes(onlyWood, [post], [wood('Leimholz')]), ['Passt bei den offenen Belegen auf „Leimholz“ von Holzhandel Jahresring.'], 'ein bloß denkbarer Beleg ist kein Widerspruch');
  assert.match(ruleNotes(onlyWood, [post], [wood('Altholz', 'Rabenpost')])[0]!, /Widerspricht deiner Regel „Rabenpost ist Porto\.“/);
  assert.equal(ruleNotes(goods({ suppliers: ['Mühle'], toCents: 999 }), [book('Teures', 'Miete', { suppliers: ['Mühle'], fromCents: 1000 })], []).length, 0, 'andere Beträge');
});
