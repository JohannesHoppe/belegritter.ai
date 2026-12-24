/** Läuft mit Electron als Node.js: liest einen Beleg und lässt die Abschottung ihre Grenzen melden. */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { readDocument } from '../../src/documents/readDocument.ts';
import { runSandboxed } from '../../src/documents/sandbox.ts';

const [file, models] = process.argv.slice(2) as [string, string];
const limits = new URL('sandboxLimits.ts', import.meta.url);
console.log(JSON.stringify({
  electron: process.versions.electron,
  text: await readDocument(await readFile(file), models),
  limits: await runSandboxed(limits, new Uint8Array(), { readable: [fileURLToPath(limits)], timeoutMs: 10_000, tooLong: 'zu lange', failed: 'gescheitert' }),
}));
