/** Lexware meldet mit Cookies an, die nur für eine Sitzung gelten. Chrome behält sie über einen Neustart, Electron nicht. Ohne diese Datei müsste sich der Nutzer nach jedem Öffnen neu anmelden, und nachts liefe nichts. */
import type { Cookie, Cookies, SafeStorage } from 'electron';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

type Jar = Pick<Cookies, 'get' | 'set'>;
/** Verschlüsselt mit den Mitteln des Betriebssystems. Fehlt, wo es keinen Schlüsselspeicher gibt. */
export type Lock = Pick<SafeStorage, 'encryptStringAsync' | 'decryptStringAsync'>;

/** Liegt im Profil des Fensters, das nur der Nutzer lesen darf. Ohne Schlüsselspeicher schützt sie allein das, wie die übrigen Cookies auch. */
export async function keepSignIn(jar: Jar, file: string, lock?: Lock): Promise<void> {
  const text = JSON.stringify(await jar.get({ session: true }));
  const content = lock ? await lock.encryptStringAsync(text) : text;
  writeFileSync(`${file}.neu`, content, { mode: 0o600 });
  // So liegt auch nach einem Absturz mitten im Schreiben nie eine halbe Datei da.
  renameSync(`${file}.neu`, file);
}

export async function bringBackSignIn(jar: Jar, file: string, lock?: Lock): Promise<void> {
  let cookies: Cookie[];
  try {
    const content = readFileSync(file);
    cookies = JSON.parse(lock ? (await lock.decryptStringAsync(content)).result : content.toString('utf8')) as Cookie[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`Die Anmeldung ließ sich nicht wiederherstellen: ${(error as Error).name}`);
    return;
  }
  for (const { name, value, domain = '', hostOnly, path = '/', secure, httpOnly, sameSite } of cookies) {
    const url = `${secure ? 'https' : 'http'}://${domain.replace(/^\./, '')}${path}`;
    // Fehlt eines, meldet sich der Nutzer schlimmstenfalls neu an. Der Wert gehört nie ins Protokoll.
    await jar.set({ url, name, value, path, sameSite, ...(hostOnly ? {} : { domain }), ...(secure ? { secure } : {}), ...(httpOnly ? { httpOnly } : {}) }).catch(() => { console.error(`Ein Cookie von ${domain} ließ sich nicht wiederherstellen.`); });
  }
}
