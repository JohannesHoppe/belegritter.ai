/**
 * Vergleicht zwei Bauten der Mac-Anwendung Datei für Datei, etwa die geladene mit einer selbst gebauten.
 * Aufruf: node scripts/mac/compare-apps.ts /Applications/Belegritter.app dist/mac-universal/Belegritter.app
 *
 * Verglichen wird alles außer der Signatur: Die kann nur ausstellen, wer das Zertifikat hat.
 * Die Kennung für die Anmeldung bei Google kommt erst beim Veröffentlichen hinein. Sie zählt nicht als Abweichung, ihr Inhalt steht aber in der Ausgabe.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, lstatSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const googleApp = 'Contents/Resources/app/src/mail/google.json';
const machO = new Set(['cffaedfe', 'cafebabe']);

function contents(app: string, work: string): Map<string, string> {
  const result = new Map<string, string>();
  const visit = (directory: string) => {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      const inside = relative(app, path);
      const stat = lstatSync(path);
      if (name === '_CodeSignature') continue;
      if (stat.isDirectory()) visit(path);
      else if (stat.isSymbolicLink()) result.set(inside, `→ ${readlinkSync(path)}`);
      else {
        let bytes = readFileSync(path);
        if (machO.has(bytes.subarray(0, 4).toString('hex'))) {
          const copy = join(work, 'programm');
          cpSync(path, copy);
          // Beide Seiten bekommen dieselbe Signatur ohne Zertifikat, damit nur noch der Inhalt zählt.
          execFileSync('codesign', ['--remove-signature', copy]);
          execFileSync('codesign', ['--force', '--sign', '-', '--identifier', 'vergleich', copy], { stdio: 'ignore' });
          bytes = readFileSync(copy);
          rmSync(copy);
        }
        result.set(inside, `${stat.mode & 0o111 ? 'x ' : ''}${createHash('sha256').update(bytes).digest('hex')}`);
      }
    }
  };
  visit(app);
  return result;
}

const [first, second] = process.argv.slice(2);
if (!first || !second) throw new Error('Bitte zwei Anwendungen angeben.');
const work = mkdtempSync(join(tmpdir(), 'belegritter-vergleich-'));
try {
  const [a, b] = [contents(first, work), contents(second, work)];
  if (a.get(googleApp) !== b.get(googleApp)) {
    for (const [app, files] of [[first, a], [second, b]] as const) if (files.has(googleApp)) console.log(`Kennung für Google in ${app}: ${readFileSync(join(app, googleApp), 'utf8').trim()}`);
    a.delete(googleApp);
    b.delete(googleApp);
  }
  const different = [...new Set([...a.keys(), ...b.keys()])].filter((path) => a.get(path) !== b.get(path)).sort();
  for (const path of different) console.log(`${!a.has(path) ? 'nur im zweiten' : !b.has(path) ? 'nur im ersten' : 'verschieden'}: ${path}`);
  console.log(different.length === 0 ? `Gleich: alle ${a.size} Dateien.` : `${different.length} von ${Math.max(a.size, b.size)} Dateien weichen ab.`);
  process.exitCode = different.length === 0 ? 0 : 1;
} finally {
  rmSync(work, { recursive: true, force: true });
}
