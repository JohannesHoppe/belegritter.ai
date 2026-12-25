import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');

export interface Finding { path: string; line: number; message: string }

const git = (...args: string[]) => execFileSync('git', ['ls-files', '-z', ...args], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);

/** Versionierte und neue Dateien, ohne das, was `.gitignore` ausschließt. So fällt ein Fund schon vor dem ersten `git add` auf. */
export const projectFiles = () => git('-co', '--exclude-standard').filter((path) => existsSync(join(root, path)));

/** Versioniert, obwohl `.gitignore` sie ausschließt. */
export const forcedFiles = () => git('-ci', '--exclude-standard');

/** Der Inhalt, oder nichts bei Bildern und anderen Binärdateien. */
export function readText(path: string): string | undefined {
  const content = readFileSync(join(root, path));
  return content.includes(0) ? undefined : content.toString('utf8');
}

/** Vorgemerkte Fassungen, die von der Datei im Ordner abweichen. Sie kämen mit dem nächsten Commit ins Repo, ohne dass die Datei selbst sie noch zeigt. */
export function stagedVersions(folder = root): { path: string; text: string }[] {
  const run = (...args: string[]) => execFileSync('git', args, { cwd: folder, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
  const changed = run('diff', '--name-only', '--relative', '-z').split('\0').filter(Boolean);
  return changed.map((path) => ({ path, text: run('show', `:./${path}`) })).filter(({ text }) => !text.includes('\0'));
}

/** Eine Zeile mit `prüfung-ausnahme: Grund` ist bewusst so. Ohne Grund gilt die Ausnahme nicht. */
export const isException = (line: string) => /prüfung-ausnahme: *\p{L}/u.test(line);

/** Nennt die Funde und beendet das Programm mit einem Fehler, wenn es welche gibt. */
export function report(name: string, findings: Finding[], checked: number): void {
  for (const f of findings) console.error(`${f.path}:${f.line}: ${f.message}`);
  console.log(`${name}: ${findings.length} Funde in ${checked} Dateien`);
  if (findings.length > 0 || checked === 0) process.exitCode = 1;
}
