import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { GoogleApp } from './googleSignIn.ts';

/** Die Datei, die Google beim Anlegen des Zugangs zum Herunterladen anbietet. Sie kommt beim Bauen der Anwendung dazu und steht nicht im Repo. */
const beside = fileURLToPath(new URL('./google.json', import.meta.url));
const download = z.object({ installed: z.object({ client_id: z.string().regex(/^[\w.-]+\.apps\.googleusercontent\.com$/), client_secret: z.string().min(1).optional() }) });

/** Womit sich Belegritter bei Google ausweist. Für alle Nutzer ist es dasselbe, deshalb muss keiner etwas eintragen. Fehlt es, gibt es in dieser Fassung kein Postfach. */
export async function readGoogleApp(file = beside): Promise<GoogleApp | undefined> {
  const text = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return undefined; throw error; });
  if (text === undefined) return undefined;
  let parsed;
  try { parsed = download.safeParse(JSON.parse(text)); } catch { parsed = undefined; }
  if (!parsed?.success) throw new Error(`${file} ist nicht die Datei, die Google für eine Desktop-Anwendung ausgibt.`);
  const { client_id: clientId, client_secret: clientSecret } = parsed.data.installed;
  return { clientId, ...(clientSecret ? { clientSecret } : {}) };
}
