import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import type { BankLine } from '../../src/core/bankFile.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { checkAccount, importTransactions } from '../../src/lexware/transactions.ts';
import { Live } from '../../src/server/live.ts';
import { Workbench } from '../../src/server/workbench.ts';
import { parseSettings } from '../../src/settings.ts';
import type { Logbook } from '../../src/storage/logbook.ts';
import { PermissionStore } from '../../src/storage/permissionStore.ts';
import { QuestionStore } from '../../src/storage/questionStore.ts';
import { RuleStore } from '../../src/storage/ruleStore.ts';
import { TextStore } from '../../src/storage/textStore.ts';
import { testAccount } from '../../testdaten/testkonto.ts';

/** Das angemeldete Fenster, unsichtbar, nachweislich am Testkonto. `watch` sieht die Seite, bevor sie etwas lädt. */
export async function openTestWindow(api: PublicApi, watch?: (page: Page) => void): Promise<{ page: Page; close: () => Promise<void> }> {
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar'])), close = () => browser.close();
  // Ein offenes Fenster hielte den Testlauf fest, und der Fehler käme nie ans Licht.
  try {
    const page = browser.context.pages()[0] ?? await browser.context.newPage();
    watch?.(page);
    await checkAccount(page, await testAccount(api));
    return { page, close };
  } catch (error) { await close(); throw error; }
}

/** Derselbe Arbeitsplatz wie in der Anwendung, am Testkonto auf *Arbeiten*, ohne KI und ohne Texterkennung. `lines` sind Umsätze, die vorher aufs Übungskonto kommen und dann schon gelesen sind. */
export async function openRealWorkbench(api: PublicApi, logbook: Logbook, lines: BankLine[] = [], extra: Pick<ConstructorParameters<typeof Workbench>[0], 'taxes' | 'papers'> = {}): Promise<{ page: Page; workbench: Workbench; close: () => Promise<void> }> {
  const permissions = new PermissionStore(':memory:'), { page, close } = await openTestWindow(api);
  if (lines.length > 0) {
    try {
      const { outcome, detail } = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', trigger: { kind: 'user', device: 'desktop' }, lines });
      assert.equal(outcome, 'done', detail);
    } catch (error) { await close(); throw error; }
  }
  try {
    permissions.set((await api.get<{ organizationId: string }>('/profile')).organizationId, true);
    const workbench = new Workbench({
      ...extra, live: new Live(), api, inbox: '', rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook, permissions, today: () => '2026-12-25', page: async () => page,
      readFile: () => Promise.reject(new Error('Hier wird nichts gelesen.')), adaptTexts: async () => ({ left: [] }), checkReading: () => {}, loadReading: async () => {},
    });
    await workbench.start();
    if (lines.length > 0) { const { ok, text } = await workbench.begin({ job: 'readTransactions' }); assert.ok(ok, text); }
    return { page, workbench, close };
  } catch (error) { await close(); throw error; }
}
