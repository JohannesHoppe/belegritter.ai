import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountMoney } from '../src/lexware/accountMoney.ts';

const giro = (amount: string, more = '') => `Übungskonto Burgbank\nGirokonto / Geschäftlich\tBurgbank\nDE05 1234 5678 0000 0070 07\t${more}\t${amount}`;

test('der Kontostand kommt nur von verbundenen Bankkonten', () => {
  assert.deepEqual(accountMoney([giro('3.625,83 €')]), { most: 362_583, total: 362_583 });
  assert.deepEqual(accountMoney([giro('100,00 €'), giro('250,00 €')]), { most: 25_000, total: 35_000 }, 'überwiesen wird von einem Konto');
  assert.deepEqual(accountMoney([giro('-120,50 €')]), { most: -12_050, total: -12_050 });
  assert.deepEqual(accountMoney([giro('-,-- €', 'Nicht verbunden')]), undefined);
  assert.deepEqual(accountMoney([giro('900,00 €', 'Nicht verbunden')]), undefined);
  assert.deepEqual(accountMoney(['PayPal Ritterberg\nPayPal / Geschäftlich\tPayPal (Europe)\t900,00 €']), undefined);
  assert.deepEqual(accountMoney([]), undefined);
});
