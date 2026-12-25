/** Lässt sich zeigen, was in Lexware liegt? Öffnet im Testkonto von jeder Belegart die neuesten Belege. Liest nur. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readDetails, readFileOf } from '../../src/flow/viewDocument.ts';
import { readEntries } from '../../src/lexware/readBooks.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

/** So viele Dateien je Belegart. Mehr bringt nichts Neues und kostet je Datei zwei Anfragen. */
const each = 3;
const api = await openTestAccount();
const all = (await readEntries(api)).filter((e) => e.status !== 'blank').sort((a, b) => b.created.localeCompare(a.created));

test('von jeder Belegart öffnen sich die neuesten Belege', async (t) => {
  const types = [...new Set(all.map((e) => e.type))];
  assert.ok(types.includes('invoice') && types.includes('purchaseinvoice'), types.join());
  for (const type of types) {
    let shown = 0;
    for (const entry of all.filter((e) => e.type === type).slice(0, 12)) {
      if (shown === each) break;
      const { files, why } = await readDetails(api, entry);
      if (files.length === 0) { assert.ok(why); continue; }
      const { bytes, type: kind } = await readFileOf(api, entry, files[0]!);
      assert.ok(bytes.length > 200);
      t.diagnostic(`${type}, ${entry.status}: ${kind}, ${bytes.length} Bytes`);
      shown++;
    }
    t.diagnostic(`${type}: ${shown} geöffnet`);
  }
});

test('eine hochgeladene XRechnung kommt als PDF', async (t) => {
  // Lieferanten dieses Namens legt test:erechnung an, je Lauf zwei XRechnungen und eine ZUGFeRD-Rechnung.
  const mine = all.filter((e) => e.name.startsWith('Zinnenbau')).slice(0, 3);
  assert.ok(mine.length > 0, 'Zuerst npm run test:erechnung laufen lassen.');
  for (const entry of mine) {
    const { files } = await readDetails(api, entry);
    const { type } = await readFileOf(api, entry, files[0]!);
    t.diagnostic(`${entry.number}: ${type}`);
    assert.equal(type, 'application/pdf');
  }
});
