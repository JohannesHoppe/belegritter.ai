/** Läuft in der Abschottung und meldet, was dort verweigert wird. */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

const code = (attempt: () => unknown) => { try { attempt(); return 'erlaubt'; } catch (error) { return (error as NodeJS.ErrnoException).code; } };
process.stdin.resume().on('end', () => console.log(JSON.stringify({
  lesen: code(() => readFileSync(process.execPath)), schreiben: code(() => writeFileSync(join(tmpdir(), 'belegritter-grenze'), '')),
  starten: code(() => execFileSync(process.execPath, ['--version'])), nebenbei: code(() => new Worker('', { eval: true })),
})));
