/** In der Desktop-Anwendung startet Electron den Leseprozess. Liest er dort, und bleibt er abgeschottet? */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const models = process.env.BELEGRITTER_MODELLE ?? path('../../data/modelle');

test('Beleg lesen in der Desktop-Anwendung', async () => {
  const electron = createRequire(import.meta.url)('electron') as string;
  const { stdout } = await promisify(execFile)(electron, [path('../fixtures/readInDesktop.ts'), path('../../testdaten/fremd/bons/eval-000012.jpg'), models], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  const result = JSON.parse(stdout) as { electron?: string; text: string; limits: Record<string, string> };
  assert.ok(result.electron, 'Der Test läuft nicht unter Electron.');
  assert.match(result.text, /EUR/);
  assert.deepEqual(result.limits, { lesen: 'ERR_ACCESS_DENIED', schreiben: 'ERR_ACCESS_DENIED', starten: 'ERR_ACCESS_DENIED', nebenbei: 'ERR_ACCESS_DENIED' });
});
