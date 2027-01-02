/**
 * `npm test`: alle Tests, die kein Testkonto brauchen. `npm run test:betroffen`: nur die Dateien, die von Änderungen seit dem letzten Commit betroffen sind, oder seit einem Stand, der dahinter steht.
 * `npm test -- --teil 1/3`: nur ein Drittel, wenn sich mehrere Rechner die Tests teilen.
 * Höchstens zwei Browser laufen zugleich, sonst bremsen sich die Tests gegenseitig aus. Was ohne Browser auskommt, läuft daneben. Ein zweiter Lauf auf demselben Rechner wartet deshalb, bis der erste fertig ist.
 */
import { execFileSync, spawn } from 'node:child_process';
import { globSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { holdLock } from '../src/storage/lock.ts';
import { affected } from './affected.ts';
import { share, type Task } from './share.ts';

const root = join(import.meta.dirname, '..'), timesFile = join(root, 'data', 'testzeiten.json');
/** Dateien, die länger dauern als alle anderen, laufen in so vielen Teilen. */
const parts: Record<string, number> = { 'test/transactions.test.ts': 6, 'test/practice.test.ts': 4 };
/** So öffnen Tests einen Browser, manche erst über den Übungsbetrieb. */
const usesBrowser = /chromium|_electron|openBrowser|LexwareWindow|realWorkbench|openPractice\(|practise\(|openTestBrowser/;

const [first, since] = process.argv.slice(2), git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
const all = globSync('{test,scripts}/**/*.test.ts', { cwd: root }).map((file) => file.replaceAll('\\', '/')).sort();
let files = all;
if (first === '--betroffen') {
  const changed = [...new Set([...git('diff', '--name-only', '--no-renames', '-z', since ?? 'HEAD'), ...git('ls-files', '--others', '--exclude-standard', '-z')])];
  files = affected(changed, all, root);
  console.log(`${changed.length} geänderte Dateien betreffen ${files.length} von ${all.length} Testdateien. Vor dem Commit läuft alles: npm test`);
  // Diese Dateien benutzt auch die Oberfläche.
  if (changed.some((file) => file.startsWith('app/') || /^src\/(?:remote\/(?:phone|channel|wire)|server\/protocol)\.ts$/.test(file))) console.log('Die Tests der Oberfläche laufen für sich: npm --prefix app test');
} else if (first && first !== '--teil') files = process.argv.slice(2);

const escaped = (name: string) => name.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
function tasksOf(file: string): Task[] {
  const text = readFileSync(join(root, file), 'utf8'), browser = usesBrowser.test(text), count = parts[file];
  if (!count) return [{ name: file, file, filter: [], browser }];
  const names = [...text.matchAll(/^test\('((?:[^'\\]|\\.)*)'/gm)].map((m) => escaped(m[1]!.replace(/\\(.)/g, '$1')));
  const named = (which: (part: number) => boolean) => `^(${names.filter((_, i) => which(i % count)).join('|')})$`;
  // Der letzte Teil nimmt alles, was die anderen nicht nennen, auch Tests mit zusammengesetztem Namen. So geht keiner verloren.
  return Array.from({ length: count }, (_, part) => ({
    name: `${file} (${part + 1} von ${count})`, file, browser,
    filter: part < count - 1 ? [`--test-name-pattern=${named((i) => i === part)}`] : [`--test-skip-pattern=${named((i) => i < part)}`],
  }));
}

let times: Record<string, number> = {};
try { times = JSON.parse(readFileSync(timesFile, 'utf8')) as Record<string, number>; } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
// Das Längste zuerst, damit am Ende nicht alle auf eine Datei warten. Beim ersten Mal sagt die Größe der Datei, was lange dauert.
const length = ({ name, file }: Task) => times[name] ?? statSync(join(root, file)).size;
/** Sekunden je Aufgabe auf einem Entwicklungsrechner, nur zum gleichmäßigen Verteilen. Neu schreiben lohnt erst, wenn die Teile auf GitHub weit auseinanderliegen. */
const usual = () => JSON.parse(readFileSync(join(root, 'scripts', 'testzeiten.json'), 'utf8')) as Record<string, number>;
const [part = NaN, of = NaN] = (since ?? '').split('/').map(Number), tasks = files.flatMap(tasksOf);
const waiting = (first === '--teil' ? share(tasks, usual(), part, of) : tasks).sort((a, b) => length(b) - length(a));

/** So lange braucht keine Aufgabe. Hinge eine fest, warteten sonst alle anderen Läufe auf diesem Rechner mit. */
const longestMs = 10 * 60_000;
/** Die Sperre gilt für alle Arbeitskopien auf diesem Rechner. Stürzt ein Lauf ab, gibt das Betriebssystem sie frei. */
async function myTurn(): Promise<{ close(): void }> {
  for (let told = false, until = Date.now() + 60 * 60_000; ; told = true) {
    try { return holdLock(join(tmpdir(), 'belegritter-tests')); } catch (error) { if (!/läuft schon/.test((error as Error).message)) throw error; }
    if (Date.now() > until) throw new Error(`Der andere Testlauf ist nach einer Stunde noch nicht fertig. Sieh nach, ob er hängt: ${join(tmpdir(), 'belegritter-tests')}`);
    if (!told) console.log('Auf diesem Rechner läuft schon ein Testlauf. Dieser hier beginnt, sobald er fertig ist.');
    await sleep(2000);
  }
}
const turn = waiting.some((task) => task.browser) ? await myTurn() : undefined;
// Unter hoher Last scheitern Browser-Tests, obwohl das Programm in Ordnung ist.
const load = loadavg()[0]!, cores = availableParallelism();
if (load > 1.5 * cores) console.log(`Achtung: Der Rechner ist stark ausgelastet (Last ${load.toFixed(0)} bei ${cores} Kernen). Was jetzt rot wird, bitte später noch einmal prüfen.`);

/** Mit Farben fände er die Zählung in der Ausgabe nicht. */
const env = { ...process.env, FORCE_COLOR: '0' };
const total = { pass: 0, fail: 0, skipped: 0 }, red: string[] = [], started = Date.now();
function run({ name, file, filter }: Task): Promise<void> {
  const begun = Date.now();
  const child = spawn(process.execPath, ['--import', './test/noInternet.ts', '--import', './test/shortWaits.ts', '--test', '--test-reporter=spec', ...filter, file], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], timeout: longestMs, env });
  const said: Buffer[] = [];
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk: Buffer) => said.push(chunk));
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => {
      const text = Buffer.concat(said).toString('utf8'), count = (what: string) => Number(new RegExp(`^ℹ ${what} (\\d+)$`, 'm').exec(text)?.[1] ?? NaN);
      const [pass, fail, skipped] = [count('pass'), count('fail'), count('skipped')];
      times[name] = Date.now() - begun;
      // Ohne Zählung ist der Lauf abgestürzt, und ohne einen einzigen Test stimmt der Aufruf nicht.
      const good = code === 0 && fail === 0 && pass + skipped > 0;
      total.pass += pass || 0; total.fail += fail || 0; total.skipped += skipped || 0;
      if (!good) red.push(name);
      console.log(`${good ? '✔' : '✖'} ${name}: ${pass} Tests, ${(times[name]! / 1000).toFixed(1)} s${good ? '' : `\n${text}`}`);
      resolve();
    });
  });
}
async function lane(browser: boolean): Promise<void> {
  for (;;) {
    const at = waiting.findIndex((task) => task.browser === browser);
    if (at < 0) return;
    await run(waiting.splice(at, 1)[0]!);
  }
}
await Promise.all([lane(true), lane(true), lane(false), lane(false)]);
turn?.close();

mkdirSync(join(root, 'data'), { recursive: true });
writeFileSync(timesFile, JSON.stringify(times, null, 1));
console.log(`\n${total.pass} Tests bestanden, ${total.fail} gescheitert, ${total.skipped} übersprungen, ${Math.round((Date.now() - started) / 1000)} s${red.length > 0 ? `\nRot: ${red.join(', ')}` : ''}`);
if (red.length > 0) process.exitCode = 1;
