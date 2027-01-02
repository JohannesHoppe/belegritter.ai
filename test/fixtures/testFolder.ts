import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { removeFolder } from './removeFolder.ts';

/**
 * Ein eigener Ordner für diesen Test. Danach ist er wieder weg, auch wenn der Test scheitert.
 * Was darin offen ist, schließt `close`, und zwar vorher: Windows löscht keine offenen Dateien.
 */
export async function testFolder(t: Pick<TestContext, 'after'>, close: () => unknown = () => {}, name = 'belegritter-'): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), name));
  t.after(async () => { try { await close(); } finally { await removeFolder(folder); } });
  return folder;
}
