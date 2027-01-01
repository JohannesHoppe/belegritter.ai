import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBrowser, type OpenBrowser } from '../../src/browser.ts';
import { removeFolder } from './removeFolder.ts';

/** `dir` ist ein eigener Ordner für alles, was der Test ablegt. Er geht mit dem Fenster. */
export interface TestBrowser extends OpenBrowser { dir: string }

/** Öffnet ein unsichtbares Fenster mit leerem Profil. */
export async function openTestBrowser(): Promise<TestBrowser> {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), browser = await openBrowser({ visible: false, profileDir: join(dir, 'profil') });
  return { ...browser, dir, close: async () => { await browser.close(); await removeFolder(dir); } };
}
