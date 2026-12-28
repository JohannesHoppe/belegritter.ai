import { getCurrentFuseWire, flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses';
import { constants } from 'node:fs';
import { cp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join, relative } from 'node:path';

/** Eine KI, die nur auf dem Papier existiert. So kommt die Einrichtung ohne echten Schlüssel weiter. */
export const madeUpMind = { BELEGRITTER_KI: 'mistral', BELEGRITTER_KI_SCHLUESSEL: 'erfundener-schluessel' };

/** Das fertige Programm aus `BELEGRITTER_PROGRAMM`, sonst die Anwendung aus dem Quelltext. Der Schlüsselbund ist eine Attrappe von Chrome: Der echte gehört dem Nutzer und kann eine Rückfrage zeigen. */
export function program(directory: string, args: string[] = [], more: Record<string, string> = {}, packed = process.env.BELEGRITTER_PROGRAMM) {
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[0] !== 'BELEGRITTER_KEY_FILE'));
  return {
    executablePath: packed ?? createRequire(import.meta.url)('electron') as string,
    args: [...(packed ? [] : [join(import.meta.dirname, '..', '..')]), ...args, '--use-mock-keychain', `--user-data-dir=${join(directory, 'programm')}`],
    env: { ...env, ...more, BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_MODELLE: join(directory, 'modelle'), BELEGRITTER_ORDNER: join(directory, 'Belege') },
  };
}

/** Ob das Programm einen Debugger annimmt. */
export const takesDebugger = async (file: string): Promise<boolean> => (await getCurrentFuseWire(file))[FuseV1Options.EnableNodeCliInspectArguments] === fuseOn;
const fuseOn = '1'.charCodeAt(0);

/** Playwright bedient die Anwendung über den Debugger, den die ausgelieferte Fassung ablehnt. Deshalb öffnet der Test eine Kopie, in der nur dieser Schalter anders steht. */
export async function openForTest(packed: string, directory: string): Promise<string> {
  const mac = process.platform === 'darwin', root = mac ? dirname(dirname(dirname(packed))) : dirname(packed), copy = join(directory, basename(root));
  await cp(root, copy, { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
  const file = join(copy, relative(root, packed));
  // Der Schalter steht im Programm selbst, danach passt auf dem Mac die Signatur nicht mehr.
  await flipFuses(file, { version: FuseVersion.V1, resetAdHocDarwinSignature: mac, [FuseV1Options.EnableNodeCliInspectArguments]: true });
  return file;
}
