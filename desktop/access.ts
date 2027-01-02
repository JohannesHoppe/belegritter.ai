/** Bewahrt alle Zugänge auf, etwa zu Lexware, KI-Anbieter und Postfach, und daneben die gekoppelten Handys, verschlüsselt mit den Mitteln des Betriebssystems. */
import { safeStorage } from 'electron';
import { renameSync, rmSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { PhoneAccess } from '../src/remote/host.ts';
import type { Access } from '../src/server/connection.ts';
import type { Lock } from './keptSignIn.ts';

/** Unter Linux verschlüsselt Electron ohne Schlüsselspeicher mit einem Kennwort, das in seinem Quellcode steht. Das schützt nichts. */
export const noSafeStore = (): boolean => process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text';

/** Bleibt der Schlüsselbund unter Linux gesperrt, scheitert Electron nicht, sondern nimmt dasselbe bekannte Kennwort. Zu erkennen ist das nur am Anfang des Ergebnisses. */
export const safeLock: Lock = {
  encryptStringAsync: async (text) => {
    const locked = await safeStorage.encryptStringAsync(text);
    if (process.platform === 'linux' && locked.subarray(0, 3).toString('latin1') === 'v10') throw new Error('Schlüsselbund gesperrt');
    return locked;
  },
  decryptStringAsync: (stored) => safeStorage.decryptStringAsync(stored),
};

async function encrypt(text: string): Promise<Buffer> {
  try {
    if (noSafeStore()) throw new Error('kein Schlüsselspeicher');
    return await safeLock.encryptStringAsync(text);
  } catch (error) {
    // Auch ein gesperrter Schlüsselbund zeigt sich erst hier.
    console.error('Schlüssel nicht abgelegt:', (error as Error).message);
    throw new Error('Dein Rechner hat keinen sicheren Speicher für den Schlüssel freigegeben. Der Belegritter merkt ihn sich deshalb nur, bis du ihn beendest.');
  }
}

const readIfThere = (path: string) => readFile(path).catch((error: NodeJS.ErrnoException) => {
  if (error.code === 'ENOENT') return undefined;
  throw error;
});

export async function readAccess(path: string): Promise<Access | undefined> {
  const stored = await readIfThere(path);
  if (!stored) return undefined;
  try {
    const { result } = await safeStorage.decryptStringAsync(stored);
    const { key, organizationId, ...rest } = JSON.parse(result) as Access;
    // Alles Übrige kommt unbesehen mit. Bliebe hier etwas liegen, ginge es beim nächsten Speichern verloren.
    const access = { ...(typeof key === 'string' && typeof organizationId === 'string' ? { key, organizationId } : {}), ...rest };
    if (Object.keys(access).length > 0) return access;
    // Wer alles wieder getrennt hat, hat nichts gespeichert.
    if (key === undefined && organizationId === undefined) return undefined;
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

export async function readPhones(path: string): Promise<PhoneAccess | undefined> {
  const stored = await readIfThere(path);
  return stored && JSON.parse((await safeStorage.decryptStringAsync(stored)).result) as PhoneAccess;
}

let latest = 0;

/** Legt nur ab, was noch gilt: Kommt während des Verschlüsselns etwas Neueres oder ein Löschen, bleibt die Datei, wie sie ist. */
export async function writePhones(path: string, phones: PhoneAccess): Promise<void> {
  const mine = ++latest, encrypted = await encrypt(JSON.stringify(phones)), draft = `${path}.neu${mine}`;
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  try {
    await writeFile(draft, encrypted, { mode: 0o600 });
    if (mine !== latest) throw new Error('Inzwischen gilt ein neuerer Stand.');
    // Ohne Unterbrechung nach der Prüfung, sonst käme ein Löschen dazwischen.
    renameSync(draft, path);
  } catch (error) { rmSync(draft, { force: true }); throw error; }
}

/** Danach ist kein Handy mehr gekoppelt. Das gelingt auch bei gesperrtem Schlüsselbund und voller Festplatte. */
export function clearPhones(path: string): void { latest++; rmSync(path, { force: true }); }
