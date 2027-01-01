/** Der Export für die Steuerkanzlei im Testkonto. Es entsteht nur eine Datei zum Herunterladen, und festgeschrieben wird nichts. */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import { countedInMonth } from '../../src/core/books.ts';
import { exportMonth } from '../../src/flow/exportMonth.ts';
import { readEntries } from '../../src/lexware/readBooks.ts';
import { checkAccount } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

/** Das Protokoll der Festschreibungen, so wie Lexware es zeigt. Eine neue Festschreibung wäre eine Zeile mehr. */
async function finalized(page: Page): Promise<string> {
  await page.goto('https://app.lexware.de/gov/journalization');
  // Beim Laden zeigt Lexware kurz etwas anderes. Es gilt, was eine Sekunde lang gleich bleibt.
  let text = '';
  for (const deadline = Date.now() + 20_000; Date.now() < deadline; await sleep(1000)) {
    const now = await page.locator('body').innerText();
    if (now === text && /Es wurden noch keine Daten festgeschrieben|\d+–\d+ von \d+/.test(now)) break;
    text = now;
  }
  const at = text.indexOf('Protokoll');
  assert.ok(at >= 0, 'Auf der Seite Festschreibung fehlt das Protokoll.');
  return text.slice(at);
}

test('ein vergangener Monat: alle gebuchten Belege in der Datei, nichts festgeschrieben', async (t) => {
  // Der Monat mit den wenigsten gebuchten Belegen geht am schnellsten.
  const api = await openTestAccount(), entries = await readEntries(api);
  const now = new Date().toISOString().slice(0, 7);
  const months = [...new Set(entries.flatMap((e) => (e.date ? [e.date.slice(0, 7)] : [])))].map((m) => ({ m, count: countedInMonth(entries, m).length })).filter(({ m, count }) => m < now && count > 0);
  const { m: month, count: expected } = months.sort((a, b) => a.count - b.count)[0]!;
  const folder = await mkdtemp(join(tmpdir(), 'belegritter-export-'));
  const logbook = new Logbook(':memory:');
  const window = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  try {
    const page = window.context.pages()[0]!;
    await checkAccount(page, await testAccount(api));
    const before = await finalized(page);
    const result = await exportMonth(page, logbook, { month, expected, folder, trigger: { kind: 'user', device: 'desktop' } });
    t.diagnostic(`${month}: ${result.count} von ${expected}`);
    assert.equal(result.count, expected);
    assert.equal(logbook.exports()[0]!.outcome, 'done');
    assert.equal(await finalized(page), before);
  } finally {
    await window.close();
    logbook.close();
    await rm(folder, { recursive: true, force: true });
  }
});
