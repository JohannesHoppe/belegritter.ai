import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFee, isTaxOffice, loanParts, sameCategory, taxOf } from '../src/core/withoutReceipt.ts';

const line = (name: string, purpose: string) => ({ name, purpose });

test('ein Entgelt der Bank ist eine Kontogebühr, dasselbe Wort bei anderen nicht', () => {
  for (const l of [line('Burgbank', 'Entgelt Münzrollen'), line('Sparkasse Zinnstadt', 'Gebühren 11/2026'), line('Turm eG', 'Kontoführungsgebühr')]) assert.ok(isFee(l), l.purpose);
  for (const l of [line('Mautstelle Zinne', 'Gebühr Brücke'), line('Burgbank', 'Darlehen Rate 11'), line('Datenbankdruck GmbH', 'Rechnung 4')]) assert.ok(!isFee(l), l.purpose);
});

test('die Steuer nennt der Verwendungszweck, sonst rät er nicht', () => {
  const of = (purpose: string) => taxOf(line('Finanzamt Musterstadt', purpose));
  assert.deepEqual(['Umsatzsteuer November', 'USt 11/26', 'USt-Sondervorauszahlung 2027', 'Einkommensteuer 4. VJ', 'Kraftfahrzeugsteuer', 'Gewerbesteuer', 'St.-Nr. 12/345', 'Umsatzsteuer und Einkommensteuer', 'Industriebedarf'].map(of),
    ['vat', 'vat', 'vatDeposit', 'income', 'vehicle', 'trade', undefined, undefined, undefined]);
  assert.ok(isTaxOffice(line('Finanzamt Musterstadt', '')) && isTaxOffice(line('Stadt Zinnenberg', '')));
  assert.ok(!isTaxOffice(line('Stadtwerke Zinnenberg', '')));
});

test('ein Vorschlag von Lexware darf dieselbe Steuer anders nennen, aber keine andere Kategorie', () => {
  assert.ok(sameCategory('Einkommensteuer', 'Privatsteuern') && sameCategory('Gewerbesteuer', 'Gewerbesteuer'));
  assert.ok(!sameCategory('Einkommensteuer', 'Gewerbesteuer') && !sameCategory('Privatentnahmen', 'Privatsteuern'));
});

test('Zinsen und Tilgung liest er nur, wenn beide genannt sind und die Rate genau ergeben', () => {
  const of = (purpose: string, cents = -50000) => loanParts({ purpose, cents });
  assert.deepEqual(of('Rate Hobelmaschine, Zinsen 87,70 Tilgung 412,30'), { interestCents: 8770, repaymentCents: 41230 });
  assert.deepEqual(of('TILGUNG: 1.412,30 EUR ZINSEN: 87,70 EUR', -150000), { interestCents: 8770, repaymentCents: 141230 });
  assert.deepEqual([of('Zinsen 87,70 Tilgung 400,00'), of('Zinsen 87,70'), of('Darlehen Rate 11'), of('Zinsen 87,70 Tilgung 412,30', 50000)], [undefined, undefined, undefined, undefined]);
});
