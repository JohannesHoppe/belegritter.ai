import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { models, type ModelFile } from './models.ts';

const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export interface LoadOptions {
  files?: ModelFile[];
  /** Was geladen wird, für die Meldungen. */
  what?: string;
  /** Meldet jedes angekommene Stück in Byte. */
  received?: (bytes: number) => void;
  /** Umrahmt das Laden einer Datei, etwa um es anzuzeigen. */
  step?: (file: string, position: number, count: number, work: () => Promise<void>) => Promise<void>;
  /** Wirft, sobald der Nutzer nicht mehr weiterladen will. */
  mayContinue?: () => void;
}

/** Lädt, was von der Texterkennung oder einem anderen Modell noch fehlt. Behalten wird nur, was der festgelegten Prüfsumme entspricht. */
export async function loadModels(directory: string, { files = Object.values(models), step = (_file, _position, _count, work) => work(), mayContinue = () => {}, what = 'Texterkennung', received = () => {} }: LoadOptions = {}): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  for (const [index, { url, sha256, file }] of files.entries()) {
    mayContinue();
    const target = join(directory, file);
    const present = await readFile(target).catch(() => undefined);
    if (present && digest(present) === sha256) continue;
    await step(file, index + 1, files.length, async () => {
      const bytes = await download(url, mayContinue, what, received);
      if (digest(bytes) !== sha256) throw new Error(`Die geladene ${what} hat nicht den geprüften Stand. Ich habe sie verworfen. Versuch es bitte später noch einmal.`);
      // Unter dem richtigen Namen erscheint nur eine vollständige Datei.
      await writeFile(`${target}.neu`, bytes);
      await rename(`${target}.neu`, target);
    });
  }
}

/** Löscht, was nicht den geprüften Stand hat, etwa nach einem Fehler der Festplatte. Danach gilt es als fehlend und lässt sich neu laden. Das Ergebnis sagt, ob etwas beschädigt war. */
export async function dropDamaged(directory: string, files: ModelFile[] = Object.values(models)): Promise<boolean> {
  let damaged = false;
  for (const { sha256, file } of files) {
    const target = join(directory, file), present = await readFile(target).catch(() => undefined);
    if (present && digest(present) === sha256) continue;
    damaged = true;
    await rm(target, { force: true });
  }
  return damaged;
}

async function download(url: string, mayContinue: () => void, what: string, received: (bytes: number) => void): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  const interrupted = (cause: unknown) => new Error(`Die ${what} ließ sich nicht laden. Prüfe deine Internetverbindung und versuch es noch einmal.`, { cause });
  const response = await fetch(url, { signal: AbortSignal.timeout(20 * 60_000) }).catch((error: unknown) => { throw interrupted(error); });
  if (!response.ok || !response.body) throw interrupted(response.status);
  const reader = response.body.getReader();
  try {
    for (;;) {
      mayContinue();
      const { done, value } = await reader.read().catch((error: unknown) => { throw interrupted(error); });
      if (done) return Buffer.concat(chunks);
      chunks.push(value);
      received(value.length);
    }
  } finally {
    // Nach einem Stopp soll im Hintergrund nichts weiterladen. Ist die Verbindung schon weg, gibt es nichts zu beenden.
    await reader.cancel().catch(() => {});
  }
}
