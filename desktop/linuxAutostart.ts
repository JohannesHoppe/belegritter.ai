/** Unter Linux kennt Electron keinen Autostart. Dort lesen die Oberflächen beim Anmelden kleine Dateien aus einem festen Ordner (Desktop Application Autostart Specification von freedesktop.org). */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const folder = (env: NodeJS.ProcessEnv) => join(env['XDG_CONFIG_HOME'] || join(homedir(), '.config'), 'autostart');

/** `program`: die AppImage-Datei selbst. Ihr Inhalt liegt nur vorübergehend in einem Ordner, der beim nächsten Start anders heißt. */
export async function linuxAutostart(on: boolean, program: string, args: string[], env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const file = join(folder(env), 'belegritter.desktop');
  if (!on) { await rm(file, { force: true }); return; }
  await mkdir(folder(env), { recursive: true });
  // In Anführungszeichen gelten für Exec eigene Regeln: Diese vier Zeichen brauchen einen Schrägstrich, der in der Datei selbst doppelt steht. Ein Prozentzeichen wäre ein Platzhalter.
  const quoted = `"${program.replace(/["`$\\]/g, '\\\\$&').replaceAll('%', '%%')}"`;
  await writeFile(file, `[Desktop Entry]\nType=Application\nName=belegritter.ai\nExec=${[quoted, ...args].join(' ')}\nTerminal=false\n`);
}
