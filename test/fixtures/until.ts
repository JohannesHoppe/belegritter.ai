import { setTimeout as sleep } from 'node:timers/promises';

/** Wartet, bis es so weit ist, und scheitert sonst mit der Stelle, die vergeblich gewartet hat. */
export async function until(met: () => boolean | Promise<boolean>, ms = 10_000): Promise<void> {
  const late = new Error('Darauf habe ich vergeblich gewartet.');
  for (const deadline = Date.now() + ms; !await met();) { if (Date.now() > deadline) throw late; await sleep(50); }
}
