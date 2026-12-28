/** Die BWA im Testkonto, für ein Quartal und einen Monat. Liest nur. */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { openBrowser } from '../../src/browser.ts';
import { readDocument } from '../../src/documents/readDocument.ts';
import { saveBwa } from '../../src/flow/saveBwa.ts';
import { bwaPeriod } from '../../src/lexware/bwa.ts';
import { checkAccount } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

test('BWA für ein Quartal, einen Monat und das ganze Vorjahr', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'belegritter-bwa-'));
  const window = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  t.after(async () => { await window.close(); await rm(folder, { recursive: true, force: true }); });
  const page = window.context.pages()[0]!;
  await checkAccount(page, await testAccount(await openTestAccount()));
  for (const [from, to, label, file] of [['2026-07', '2026-09', '3. Quartal 2026', '2026-Q3-Standard-BWA.pdf'], ['2026-11', '2026-11', 'November 2026', '2026-11-Standard-BWA.pdf'], ['2025-01', '2025-12', 'Dezember 2025', '2025-12-Standard-BWA.pdf']] as const) {
    const bwa = await saveBwa(page, bwaPeriod({ from, to })!, { folder, readFile: (content) => readDocument(content, 'ohne-modelle') });
    t.diagnostic(`${bwa.label}: ${bwa.sums.join(', ')}`);
    assert.deepEqual([bwa.label, basename(bwa.file)], [label, file]);
  }
  assert.equal(window.context.pages().length, 1);
});
