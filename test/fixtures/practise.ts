import type { TestContext } from 'node:test';
import { Live } from '../../src/server/live.ts';
import { openPractice } from '../../src/server/practice.ts';
import { removeFolder } from './removeFolder.ts';

/** Ein gestarteter Übungsbetrieb ohne sichtbares Fenster und ohne Pausen, der mit dem Test wieder verschwindet. Was ein Test anders braucht, gibt er an. */
export async function practise(t: TestContext, other: Partial<Parameters<typeof openPractice>[0]> = {}) {
  const live = other.live ?? new Live(), practice = await openPractice({ visible: false, models: 'ohne-modelle', today: () => '2026-12-24', pauseMs: 0, ...other, live });
  let closing: Promise<void> | undefined;
  const close = () => closing ??= practice.close().then(() => removeFolder(practice.directory));
  t.after(close);
  await practice.workbench.start();
  return { ...practice, live, close };
}
