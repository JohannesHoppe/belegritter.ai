/** Bewahrt die Schlüssel für Lexware und den KI-Anbieter und den Zugang zum Postfach auf, verschlüsselt mit den Mitteln des Betriebssystems. */
import { safeStorage } from 'electron';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Access } from '../src/server/connection.ts';

async function encrypt(text: string): Promise<Buffer> {
  try {
    // Unter Linux verschlüsselt Electron ohne Schlüsselspeicher mit einem Kennwort, das in seinem Quellcode steht. Das schützt nichts.
    if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') throw new Error('kein Schlüsselspeicher');
    return await safeStorage.encryptStringAsync(text);
  } catch (error) {
    // Auch ein gesperrter Schlüsselbund zeigt sich erst hier.
    console.error('Schlüssel nicht abgelegt:', (error as Error).message);
    throw new Error('Dein Rechner hat keinen sicheren Speicher für den Schlüssel freigegeben. Der Belegritter merkt ihn sich deshalb nur, bis du ihn beendest.');
  }
}

export async function readAccess(path: string): Promise<Access | undefined> {
  const stored = await readFile(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (!stored) return undefined;
  try {
    const { result } = await safeStorage.decryptStringAsync(stored);
    const access = JSON.parse(result) as Partial<Access>, { key, organizationId, mail, ai, openai } = access;
    // Wer alles wieder getrennt hat, hat nichts gespeichert.
    if (Object.keys(access).length === 0) return undefined;
    const lexware = typeof key === 'string' && typeof organizationId === 'string' ? { key, organizationId } : {};
    if ('key' in lexware || ai || openai) return { ...lexware, ...(mail ? { mail } : {}), ...(ai ? { ai } : {}), ...(openai ? { openai } : {}) };
  } catch (error) {
    console.error('Gespeicherter Schlüssel nicht lesbar:', (error as Error).message);
  }
  throw new Error('Ich konnte deinen gespeicherten Schlüssel nicht lesen. Gib bitte einen neuen ein.');
}

export async function writeAccess(path: string, access: Access): Promise<void> {
  const encrypted = await encrypt(JSON.stringify(access));
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(`${path}.neu`, encrypted, { mode: 0o600 });
  await rename(`${path}.neu`, path);
}
