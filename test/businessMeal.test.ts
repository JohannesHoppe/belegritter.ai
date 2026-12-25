import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chosenCategories, describeMeal, isBusinessMeal, joinMeals, mealLimits, mealOnReceipt } from '../src/core/businessMeal.ts';

test('nur ein Essen mit Geschäftspartnern braucht Anlass und Teilnehmer', () => {
  assert.equal(isBusinessMeal('Bewirtungskosten (mit Geschäftspartnern)'), true);
  for (const category of ['Bewirtungskosten (nur MA)', 'Bewirtungskosten (nicht abziehbar)', 'Aufmerksamkeiten', 'Porto']) assert.equal(isBusinessMeal(category), false, category);
});

test('die Beschreibung passt auch bei längsten Angaben in die 255 Zeichen von Lexware', () => {
  assert.equal(describeMeal({ occasion: ' Folgeauftrag  Zunfthalle. ', guests: 'Kunigunde Morgenstern,\nRitterberg' }), 'Anlass: Folgeauftrag Zunfthalle. Teilnehmer: Kunigunde Morgenstern, Ritterberg');
  assert.ok(describeMeal({ occasion: 'a'.repeat(mealLimits.occasion), guests: 'b'.repeat(mealLimits.guests) }).length <= 255);
});

test('auf dem Beleg zählt nur, was ausgefüllt ist', () => {
  assert.equal(mealOnReceipt('Gasthof Fallgitter\nAnlass der Bewirtung: Folgeauftrag Zunfthalle\nBewirtete Personen: K. Morgenstern, Ritterberg'), true);
  for (const text of [
    '', 'Anlass der Bewirtung: ____________\nBewirtete Personen: ____________', 'Anlass: Folgeauftrag Zunfthalle', 'Anlass: Teilnehmer: Ort:\nTeilnehmer: 4', 'Anlass: Folgeauftrag Zunfthalle\nGäste: 4', 'Veranlassung: Folgeauftrag\nTeilnehmer: Morgenstern',
  ]) assert.equal(mealOnReceipt(text), false, text);
});

test('was Lexware in 70 und 30 % aufteilt, ist wieder eine Buchung', () => {
  const meal = 'Bewirtungskosten (mit Geschäftspartnern)', other = 'Bewirtungskosten (nicht abziehbar)';
  const item = (category: string, grossCents: number, taxCents: number, taxPercent = 19) => ({ category, taxPercent, grossCents, taxCents });
  // So kam es am 25.12.2026 aus dem Testkonto zurück, der zweite Beleg mit einem Cent weniger Steuer.
  assert.deepEqual(joinMeals([item(meal, 8330, 1330), item(other, 3570, 570)]), [item(meal, 11900, 1900)]);
  assert.deepEqual(joinMeals([item(meal, 4199, 670), item(other, 1800, 287)]), [item(meal, 5999, 958)]);
  assert.deepEqual(joinMeals([item(meal, 7001, 1118), item(meal, 1402, 92, 7), item(other, 3000, 479), item(other, 601, 39, 7)]), [item(meal, 10001, 1597), item(meal, 2003, 131, 7)]);
  for (const items of [[item(meal, 5000, 798), item(other, 5000, 798)], [item(other, 3570, 570)], [item('Porto', 8330, 1330), item(other, 3570, 570)]]) assert.deepEqual(joinMeals(items), items);
  assert.deepEqual(chosenCategories([meal, other]), [meal]);
  assert.deepEqual(chosenCategories([other, 'Porto', 'Porto']), [other, 'Porto']);
});
