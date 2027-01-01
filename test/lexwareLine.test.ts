/** Die Leitung zwischen Server und Lexware-Bereich, ohne Hülle. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LexwareNews } from '../src/core/lexwareLine.ts';
import type { FromShell, Shell, ToShell } from '../src/server/accessStore.ts';
import { lexwareIn } from '../src/server/lexwareLine.ts';

test('auch wenn viele Nachrichten auf einmal kommen, ist jede verarbeitet, bevor die nächste eintrifft, und das Ende kommt zuletzt', async () => {
  const ears = new Set<(event: { data: FromShell }) => void>(), say = (lexware: LexwareNews) => { for (const ear of [...ears]) ear({ data: { lexware } }); };
  let line = 0;
  const shell: Shell = {
    postMessage: (message: ToShell) => {
      if (!('lexware' in message) || !('do' in message.lexware) || message.lexware.do !== 'open') return;
      line = message.lexware.line;
      queueMicrotask(() => { say({ line, opened: false }); });
    },
    on: (_event, listener) => { ears.add(listener); }, off: (_event, listener) => { ears.delete(listener); },
  };
  const { transport } = await lexwareIn(shell)('profil', false, false), seen: string[] = [], closed = new Promise<void>((resolve) => { transport.onclose = () => { seen.push('zu'); resolve(); }; });
  transport.onmessage = (message) => {
    const { id } = message as { id: number };
    seen.push(`${id} kommt`);
    void Promise.resolve().then(() => Promise.resolve()).then(() => { seen.push(`${id} fertig`); });
  };
  for (const id of [1, 2, 3]) say({ line, heard: { id } });
  say({ line, gone: true });
  await closed;
  assert.deepEqual(seen, ['1 kommt', '1 fertig', '2 kommt', '2 fertig', '3 kommt', '3 fertig', 'zu']);
});
