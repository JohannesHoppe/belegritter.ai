/** Die Belegmappe mit Einnahmen im Testkonto. Liest nur und lädt Dateien herunter. */
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { countedInMonth, isIncome } from '../../src/core/books.ts';
import { isTripDeposit } from '../../src/core/trip.ts';
import { collectBinder } from '../../src/flow/binder.ts';
import { documents, readEntries } from '../../src/lexware/readBooks.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { removeFolder } from '../fixtures/removeFolder.ts';

test('Einnahmen eines Monats: zu jeder in Lexware geschriebenen Rechnung liegt die Datei dabei', async (t) => {
  const api = await openTestAccount();
  const entries = (await readEntries(api)).filter((e) => isIncome(e.type));
  const months = [...new Set(entries.flatMap((e) => (e.date ? [e.date.slice(0, 7)] : [])))].map((m) => ({ m, counted: countedInMonth(entries, m) }));
  // Der kleinste Monat, in dem es beides gibt: Rechnungen und Gutschriften aus Lexware.
  const wanted = months.filter(({ counted }) => ['invoice', 'creditnote'].every((type) => counted.some((e) => e.type === type))).sort((a, b) => a.counted.length - b.counted.length)[0];
  assert.ok(wanted, 'Im Testkonto fehlt ein Monat mit Rechnung und Gutschrift. `npm run test:e2e` legt beides an.');
  const root = await mkdtemp(join(tmpdir(), 'belegritter-mappe-'));
  try {
    const binder = await collectBinder(api, root, { from: wanted.m, to: wanted.m, kind: 'income' });
    const own = wanted.counted.filter((e) => documents[e.type]);
    t.diagnostic(`${wanted.m}: ${binder.count} Belege, davon ${own.length} in Lexware geschrieben, ohne Datei: ${binder.withoutFile.length}`);
    // Die Einlage zu einer Fahrt zählt im Monatsüberblick nicht als Einnahme. Ein Beleg ist sie trotzdem.
    const deposits = entries.filter((e) => isTripDeposit(e.number) && countedInMonth([{ ...e, number: '' }], wanted.m).length > 0);
    assert.equal(binder.count, wanted.counted.length + deposits.length);
    const rows = (await readFile(join(binder.folder, 'Übersicht.csv'), 'utf8')).split('\r\n');
    for (const { number } of own) {
      const row = rows.find((r) => r.includes(`"${number}"`));
      const file = /"([^"]+\.(?:pdf|xml))"$/.exec(row ?? '')?.[1];
      assert.ok(file, `Zu ${number} fehlt die Datei: ${row}`);
      assert.ok((await readFile(join(binder.folder, file))).length > 500, file);
    }
  } finally {
    await removeFolder(root);
  }
});
