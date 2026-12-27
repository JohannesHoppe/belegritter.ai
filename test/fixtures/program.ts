import { createRequire } from 'node:module';
import { join } from 'node:path';

/** Eine KI, die nur auf dem Papier existiert. So kommt die Einrichtung ohne echten Schlüssel weiter. */
export const madeUpMind = { BELEGRITTER_KI: 'mistral', BELEGRITTER_KI_SCHLUESSEL: 'erfundener-schluessel' };

/** Das fertige Programm aus `BELEGRITTER_PROGRAMM`, sonst die Anwendung aus dem Quelltext. Der Schlüsselbund ist eine Attrappe von Chrome: Der echte gehört dem Nutzer und kann eine Rückfrage zeigen. */
export function program(directory: string, args: string[] = [], more: Record<string, string> = {}) {
  const packed = process.env.BELEGRITTER_PROGRAMM;
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[0] !== 'BELEGRITTER_KEY_FILE'));
  return {
    executablePath: packed ?? createRequire(import.meta.url)('electron') as string,
    args: [...(packed ? [] : [join(import.meta.dirname, '..', '..')]), ...args, '--use-mock-keychain', `--user-data-dir=${join(directory, 'programm')}`],
    env: { ...env, ...more, BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_MODELLE: join(directory, 'modelle'), BELEGRITTER_ORDNER: join(directory, 'Belege') },
  };
}
