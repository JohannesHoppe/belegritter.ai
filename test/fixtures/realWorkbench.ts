import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { checkAccount } from '../../src/lexware/transactions.ts';
import { Live } from '../../src/server/live.ts';
import { Workbench } from '../../src/server/workbench.ts';
import { parseSettings } from '../../src/settings.ts';
import type { Logbook } from '../../src/storage/logbook.ts';
import { PermissionStore } from '../../src/storage/permissionStore.ts';
import { QuestionStore } from '../../src/storage/questionStore.ts';
import { RuleStore } from '../../src/storage/ruleStore.ts';
import { TextStore } from '../../src/storage/textStore.ts';
import { testAccount } from '../../testdaten/testkonto.ts';

/** Derselbe Arbeitsplatz wie in der Anwendung, am Testkonto auf *Arbeiten*, ohne KI und ohne Texterkennung. `prepare` läuft, bevor er das erste Mal liest. Braucht ein angemeldetes Fenster. */
export async function openRealWorkbench(api: PublicApi, logbook: Logbook, prepare?: (page: Page) => Promise<void>, extra: Pick<ConstructorParameters<typeof Workbench>[0], 'taxes' | 'papers'> = {}): Promise<{ page: Page; workbench: Workbench; close: () => Promise<void> }> {
  const permissions = new PermissionStore(':memory:'), browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  const page = browser.context.pages()[0] ?? await browser.context.newPage();
  // Ein offenes Fenster hielte den Testlauf fest, und der Fehler käme nie ans Licht.
  try { await checkAccount(page, await testAccount(api)); await prepare?.(page); } catch (error) { await browser.close(); throw error; }
  permissions.set((await api.get<{ organizationId: string }>('/profile')).organizationId, true);
  const workbench = new Workbench({
    ...extra, live: new Live(), api, inbox: '', rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook, permissions, today: () => '2026-12-25', page: async () => page,
    readFile: () => Promise.reject(new Error('Hier wird nichts gelesen.')), adaptTexts: async () => ({ left: [] }), checkReading: () => {}, loadReading: async () => {},
  });
  await workbench.start();
  return { page, workbench, close: () => browser.close() };
}
