/** Lexware meldet mit Cookies an, die nur für eine Sitzung gelten. Chrome behält sie über einen Neustart, Electron nicht. Ohne diese Datei müsste sich der Nutzer nach jedem Öffnen neu anmelden, und nachts liefe nichts. */
import type { Cookie, Cookies } from 'electron';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

type Jar = Pick<Cookies, 'get' | 'set'>;

/** Liegt im Profil des Fensters, das nur der Nutzer lesen darf, wie die übrigen Cookies auch. */
export async function keepSignIn(jar: Jar, file: string): Promise<void> {
  const cookies = await jar.get({ session: true });
  writeFileSync(`${file}.neu`, JSON.stringify(cookies), { mode: 0o600 });
  // So liegt auch nach einem Absturz mitten im Schreiben nie eine halbe Datei da.
  renameSync(`${file}.neu`, file);
}

export async function bringBackSignIn(jar: Jar, file: string): Promise<void> {
  let cookies: Cookie[];
  try { cookies = JSON.parse(readFileSync(file, 'utf8')) as Cookie[]; } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`Die Anmeldung ließ sich nicht wiederherstellen: ${(error as Error).name}`);
    return;
  }
  for (const { name, value, domain = '', hostOnly, path = '/', secure, httpOnly, sameSite } of cookies) {
    const url = `${secure ? 'https' : 'http'}://${domain.replace(/^\./, '')}${path}`;
    // Fehlt eines, meldet sich der Nutzer schlimmstenfalls neu an. Der Wert gehört nie ins Protokoll.
    await jar.set({ url, name, value, path, sameSite, ...(hostOnly ? {} : { domain }), ...(secure ? { secure } : {}), ...(httpOnly ? { httpOnly } : {}) }).catch(() => { console.error(`Ein Cookie von ${domain} ließ sich nicht wiederherstellen.`); });
  }
}
