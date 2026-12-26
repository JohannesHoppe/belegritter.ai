import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFee, isTaxOffice, sameCategory, taxOf } from '../src/core/withoutReceipt.ts';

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
