/** Welche Testdateien eine Änderung betrifft. Folgt jedem Dateinamen, der irgendwo in Anführungszeichen steht, also Importen, gestarteten Programmen und gelesenen Texten. */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();
const quoted = /(['"`])([^'"`\n${}]{2,200})\1/g;

/** Was eine Datei nennt, vom eigenen Ordner oder von der Wurzel aus. `gone` ist gelöscht oder umbenannt: Wer es noch nennt, ist betroffen. */
function named(file: string, root: string, gone: ReadonlySet<string>): string[] {
  const text = readFileSync(join(root, file), 'utf8'), found = new Set<string>();
  const add = (path: string) => { if (isFile(path) || gone.has(relative(root, path).replaceAll('\\', '/'))) found.add(relative(root, path).replaceAll('\\', '/')); };
  for (const [, , name] of text.matchAll(quoted)) if (/\.[a-z0-9]+$/i.test(name!)) { add(resolve(root, dirname(file), name!)); add(resolve(root, name!)); }
  // `join(import.meta.dirname, '..', 'src', 'server', 'main.ts')`
  for (const [, parts] of text.matchAll(/\bjoin\(import\.meta\.dirname,((?:\s*'[^'\n]*',?)+)\)/g)) add(resolve(root, dirname(file), ...[...parts!.matchAll(/'([^']*)'/g)].map((m) => m[1]!)));
  return [...found];
}

/** Liest ganze Ordner des Projekts, zum Beispiel alle Quelltexte oder Workflows. Welche Datei es betrifft, steht dann nirgends. */
const readsFolders = (text: string) => /\b(?:globSync|readdirSync|readdir)\((?:'|corpus|suite|folder\)\.map|pattern)|for \(const folder of \[/.test(text);

/** Hiervon hängt jeder Test ab. */
const everything = /^(package(-lock)?\.json|tsconfig[^/]*\.json|\.nvmrc|test\/(noInternet|shortWaits)\.ts|scripts\/(tests|affected)\.ts)$/;

export function affected(changed: string[], tests: string[], root: string): string[] {
  if (changed.some((file) => everything.test(file))) return tests;
  const wanted = new Set(changed), code = /\.(ts|js|cjs|mjs)$/;
  // Bei Daten und Texten setzt der Test den Ordner oft erst zusammen. Dort genügt es, dass irgendwo ihr Name steht.
  const loose = changed.filter((file) => !code.test(file)).map((file) => basename(file));
  const known = new Map<string, string[]>();
  const namesOf = (file: string) => {
    let names = known.get(file);
    if (!names) {
      names = code.test(file) && existsSync(join(root, file)) ? named(file, root, wanted) : [];
      if (code.test(file) && loose.length > 0 && existsSync(join(root, file))) { const text = readFileSync(join(root, file), 'utf8'); names.push(...changed.filter((c) => !code.test(c) && text.includes(basename(c)))); }
      known.set(file, names);
    }
    return names;
  };
  return tests.filter((test) => {
    if (readsFolders(readFileSync(join(root, test), 'utf8'))) return true;
    const seen = new Set([test]);
    for (const file of seen) { if (wanted.has(file)) return true; for (const next of namesOf(file)) seen.add(next); }
    return false;
  });
}
