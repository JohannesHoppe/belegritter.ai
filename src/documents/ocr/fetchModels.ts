/** Lädt die Modelle einmalig, aufgerufen mit dem Zielordner. Behalten wird nur, was der festgelegten Prüfsumme entspricht. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { models } from './models.ts';

const directory = process.argv[2];
if (!directory) throw new Error('Aufruf: npm run modelle -- <Ordner>');
await mkdir(directory, { recursive: true });
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

await Promise.all(Object.values(models).map(async ({ url, sha256, file }) => {
  const target = join(directory, file);
  const present = await readFile(target).catch(() => undefined);
  if (present && digest(present) === sha256) return console.log(`${file}: schon da`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${file}: Antwort ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (digest(bytes) !== sha256) throw new Error(`${file} hat nicht den geprüften Stand und wurde verworfen.`);
  await writeFile(target, bytes);
  console.log(`${file}: geladen`);
}));
