import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mostMoney } from '../src/lexware/accountMoney.ts';

const giro = (amount: string, more = '') => `Übungskonto Burgbank\nGirokonto / Geschäftlich\tBurgbank\nDE05 1234 5678 0000 0070 07\t${more}\t${amount}`;

test('der Kontostand kommt nur von verbundenen Bankkonten', () => {
  assert.equal(mostMoney([giro('3.625,83 €')]), 362_583);
  assert.equal(mostMoney([giro('100,00 €'), giro('250,00 €')]), 25_000, 'überwiesen wird von einem Konto');
  assert.equal(mostMoney([giro('-120,50 €')]), -12_050);
  assert.equal(mostMoney([giro('-,-- €', 'Nicht verbunden')]), undefined);
  assert.equal(mostMoney([giro('900,00 €', 'Nicht verbunden')]), undefined);
  assert.equal(mostMoney(['PayPal Ritterberg\nPayPal / Geschäftlich\tPayPal (Europe)\t900,00 €']), undefined);
  assert.equal(mostMoney([]), undefined);
});
