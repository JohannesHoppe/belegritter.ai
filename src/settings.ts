import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

export interface Settings {
  /** Ob der Nutzer dem Belegritter beim Bedienen des Browsers zusieht. */
  visible: boolean;
  profileDir: string;
  /** Testkonto und echte Daten teilen sich weder Sitzung noch Regeln, Rückfragen oder Logbuch. */
  trial: boolean;
}

/** Regeln und Sitzung sind private Daten und liegen deshalb außerhalb des Repos. */
function dataDir(platform: string, env: NodeJS.ProcessEnv): string {
  const base =
    platform === 'darwin' ? join(homedir(), 'Library', 'Application Support')
    : platform === 'win32' ? (env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'))
    : (env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'));
  return join(base, 'Belegritter');
}

export const defaultProfileDir = (platform: string = process.platform, env: NodeJS.ProcessEnv = process.env) => join(dataDir(platform, env), 'browser-profile');
export const defaultDatabasePath = (platform: string = process.platform, env: NodeJS.ProcessEnv = process.env) => join(dataDir(platform, env), 'belegritter.db');
/** Getrennt von den Regeln, damit es für sich gesichert werden kann. */
export const defaultLogbookPath = (platform: string = process.platform, env: NodeJS.ProcessEnv = process.env) => join(dataDir(platform, env), 'logbuch.db');

/** Wo Regeln, Rückfragen und Logbuch liegen. Das Testkonto hat eigene Dateien. */
export function storagePaths(trial: boolean, env: NodeJS.ProcessEnv = process.env): { database: string; logbook: string } {
  const own = (path: string) => (trial ? join(dirname(path), 'testkonto', basename(path)) : path);
  return { database: env.BELEGRITTER_DATENBANK ?? own(defaultDatabasePath()), logbook: env.BELEGRITTER_LOGBUCH ?? own(defaultLogbookPath()) };
}

/** Mitschnitte für die Entwicklung (docs/mitschnitt.md). Sie enthalten echte Daten und liegen deshalb nie im Repo. */
export const recordingDir = (trial: boolean, env: NodeJS.ProcessEnv = process.env) => env.BELEGRITTER_MITSCHNITT ?? join(dataDir(process.platform, env), trial ? 'mitschnitt-testkonto' : 'mitschnitt');

/** Der Ordner, in den der Nutzer Belege legt. Er liegt bei seinen Dokumenten, damit er ihn ohne Hilfe findet. */
export const defaultInbox = () => join(homedir(), 'Documents', 'Belegritter');

export const defaultModelDir = (platform: string = process.platform, env: NodeJS.ProcessEnv = process.env) => join(dataDir(platform, env), 'modelle');

export function parseSettings(args: string[]): Settings {
  const unknown = args.filter((a) => !['--sichtbar', '--unsichtbar', '--testkonto'].includes(a));
  if (unknown.length > 0) throw new Error(`Unbekannte Option: ${unknown.join(', ')}`);
  if (args.includes('--sichtbar') && args.includes('--unsichtbar')) {
    throw new Error('Entweder --sichtbar oder --unsichtbar, nicht beides.');
  }
  // Eigenes Profil fürs Testkonto: Ein Testlauf kann so nie in der Sitzung mit den echten Daten landen.
  const trial = args.includes('--testkonto');
  const profileDir = defaultProfileDir() + (trial ? '-testkonto' : '');
  return { visible: !args.includes('--unsichtbar'), profileDir, trial };
}
