import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grossCents, inventedIban, receipts } from '../testdaten/belege.ts';

const gross = (scenario: string) => grossCents(receipts.find((r) => r.scenario === scenario)!);

test('die Beträge entsprechen den Testszenarien', () => {
  assert.equal(gross('A1'), 3990);
  assert.equal(gross('A3'), 8200);
  assert.equal(gross('B1'), 190000);
  assert.equal(gross('B2'), 240000);
  assert.equal(gross('B3'), 1480);
});

test('erfundene IBANs haben eine gültige Prüfziffer', () => {
  for (const iban of [inventedIban('1001'), inventedIban('666999')]) {
    assert.equal(iban.length, 22);
    assert.equal(BigInt(iban.slice(4) + '1314' + iban.slice(2, 4)) % 97n, 1n);
  }
});

test('Dateinamen und Belegnummern sind eindeutig', () => {
  assert.equal(new Set(receipts.map((r) => r.file)).size, receipts.length);
  assert.equal(new Set(receipts.map((r) => r.number)).size, receipts.length);
});
