import { getCurrentFuseWire, flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses';
import { constants } from 'node:fs';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join, relative } from 'node:path';
import { ourAddresses, type PhoneAddresses } from '../../src/server/phones.ts';

/** Eine KI, die nur auf dem Papier existiert. So kommt die Einrichtung ohne echten Schlüssel weiter. */
export const madeUpMind = { BELEGRITTER_KI: 'mistral', BELEGRITTER_KI_SCHLUESSEL: 'erfundener-schluessel' };

const realKeychain = () => process.env.GITHUB_ACTIONS === 'true' && process.env.BELEGRITTER_ECHTER_SCHLUESSELBUND === 'ja';

/** Das fertige Programm aus `BELEGRITTER_PROGRAMM`, sonst die Anwendung aus dem Quelltext. Der Schlüsselbund ist eine Attrappe von Chrome: Der echte gehört dem Nutzer und kann eine Rückfrage zeigen. Nur auf einem Rechner von GitHub, der danach verschwindet, darf es der echte sein, und nur auf ausdrücklichen Wunsch des Workflows. */
export function program(directory: string, args: string[] = [], more: Record<string, string> = {}, packed = process.env.BELEGRITTER_PROGRAMM) {
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[0] !== 'BELEGRITTER_KEY_FILE'));
  return {
    executablePath: packed ?? createRequire(import.meta.url)('electron') as string,
    args: [...(packed ? [] : [join(import.meta.dirname, '..', '..')]), ...args, ...(realKeychain() ? [] : ['--use-mock-keychain']), `--user-data-dir=${join(directory, 'programm')}`],
    env: { ...env, ...more, BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_MODELLE: join(directory, 'modelle'), BELEGRITTER_ORDNER: join(directory, 'Belege') },
  };
}

/** Ob das Programm einen Debugger annimmt. */
export const takesDebugger = async (file: string): Promise<boolean> => (await getCurrentFuseWire(file))[FuseV1Options.EnableNodeCliInspectArguments] === fuseOn;
const fuseOn = '1'.charCodeAt(0);

/** Playwright bedient die Anwendung über den Debugger, den die ausgelieferte Fassung ablehnt. Deshalb öffnet der Test eine Kopie, in der nur dieser Schalter anders steht. Die ausgelieferte Fassung kennt außerdem nur unsere eigenen Adressen für das Handy. Damit ein Test nichts ins Internet schickt, nennt er für die Kopie andere. */
export async function openForTest(packed: string, directory: string, addresses?: PhoneAddresses): Promise<string> {
  const mac = process.platform === 'darwin', root = mac ? dirname(dirname(dirname(packed))) : dirname(packed), copy = join(directory, basename(root));
  await cp(root, copy, { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
  const file = join(copy, relative(root, packed));
  if (addresses) {
    const place = join(copy, ...(mac ? ['Contents', 'Resources'] : ['resources']), 'app', 'src', 'server', 'phones.ts');
    let text = await readFile(place, 'utf8');
    for (const part of ['relay', 'app'] as const) {
      if (text.split(ourAddresses[part]).length !== 2) throw new Error('Die Adressen stehen nicht mehr genau einmal im Programm.');
      text = text.replace(ourAddresses[part], addresses[part]);
    }
    await writeFile(place, text);
  }
  // Der Schalter steht im Programm selbst, danach passt auf dem Mac die Signatur nicht mehr.
  await flipFuses(file, { version: FuseVersion.V1, resetAdHocDarwinSignature: mac, [FuseV1Options.EnableNodeCliInspectArguments]: true });
  return file;
}
