import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { availableParallelism, freemem, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, type Browser, type Page, type Request } from 'playwright-core';
import { buildPhoneApp } from '../../scripts/phoneApp.ts';
import { relay } from '../../vermittler/server.ts';
import { listen, phonePages } from './phonePages.ts';
import type { ServerReport } from './serverWatch.ts';

const root = join(import.meta.dirname, '..', '..');

/** Alles, was ein Handy braucht: die Handy-App, der Vermittler und ein Rechner im Übungsbetrieb. */
export interface PhoneStage {
  /** Adresse der Handy-App. */
  base: string; relayAt: string; browser: Browser; computer: Page;
  /** Was von der Handy-App abgerufen wurde. */
  seen: string[];
  /** Fehler aus der Konsole aller beobachteten Seiten. */
  problems: string[];
  watch(page: Page): Page;
  /** Trennt die Verbindung wie in einem Funkloch, bis `reconnect` sie wiederherstellt. */
  disconnect(): void;
  reconnect(): Promise<void>;
  /** Baut die Oberfläche ein zweites Mal, mit anderen Dateinamen, und stellt sie an die Stelle der ersten. */
  update(): Promise<void>;
  /** Prozess des Servers. */
  serverPid: number;
  /** Was am Rechner gerade los ist, für das Protokoll, wenn ein Schritt dort scheitert. Trennt, ob der Server steht oder der Browser. Ohne Kopplungsadresse und Schlüssel. */
  state(): Promise<string>;
  close(): Promise<void>;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const listed = (what: string[]) => what.join(', ') || 'keine';

/** Baut die Strecke auf. Die Oberfläche muss schon gebaut sein. */
export async function phoneStage(): Promise<PhoneStage> {
  const seen: string[] = [], problems: string[] = [], undo: (() => unknown)[] = [];
  const close = async () => { for (const step of undo.splice(0).reverse()) await step(); };
  const watch = (page: Page) => { page.setDefaultTimeout(15_000); page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); }); page.on('pageerror', (e) => problems.push(e.message)); return page; };
  try {
    const directory = await mkdtemp(join(tmpdir(), 'belegritter-handy-'));
    undo.push(() => rm(directory, { recursive: true, force: true }));
    const pages = phonePages(directory, (url) => seen.push(url)), base = `${await listen(pages)}app/`;
    undo.push(() => { pages.close(); pages.closeAllConnections(); });
    const fromPhone: { method: string; at: number }[] = [];
    // Nur ein Browser nennt, von welcher Seite er kommt. Der Rechner spricht ohne ihn mit dem Vermittler.
    const between = () => relay({ origin: new URL(base).origin }).on('request', (req) => { if (req.headers.origin) fromPhone.push({ method: req.method!, at: Date.now() }); });
    let middle = between();
    const relayAt = await listen(middle), disconnect = () => { middle.close(); middle.closeAllConnections(); };
    undo.push(disconnect);
    await buildPhoneApp(join(directory, 'app'), { relay: relayAt });
    const update = async () => {
      execFileSync('npm', ['--prefix', join(root, 'app'), 'run', '-s', 'build', '--', '--configuration=development', '--output-hashing=all', '--output-path=dist/zweite'], { stdio: 'pipe', shell: process.platform === 'win32' });
      await buildPhoneApp(join(directory, 'app'), { relay: relayAt, from: join(root, 'app/dist/zweite/browser') });
    };
    const server = spawn(process.execPath, ['--import', join(import.meta.dirname, 'serverWatch.ts'), join(root, 'src/server/main.ts'), '--unsichtbar'], {
      stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
      env: { ...process.env, BELEGRITTER_VERMITTLER: relayAt, BELEGRITTER_HANDY: base, BELEGRITTER_KI: 'anthropic', BELEGRITTER_KI_MODELL: 'claude-haiku-5-5', BELEGRITTER_KI_SCHLUESSEL: 'kein-echter', BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_ORDNER: join(directory, 'ordner'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_MODELLE: process.env.BELEGRITTER_MODELLE ?? join(root, 'data/modelle') },
    });
    let report: ServerReport | undefined, heard = Date.now();
    server.on('message', (message) => { report = message as ServerReport; heard = Date.now(); });
    undo.push(async () => { if (server.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); } });
    const url = await new Promise<string>((resolve, reject) => {
      server.stdout?.on('data', (text: Buffer) => { const found = /http:\S+/.exec(text.toString()); if (found) resolve(found[0]); });
      server.once('exit', () => reject(new Error('Der Server ist nicht gestartet.')));
    });
    const browser = await chromium.launch({ channel: 'chrome' });
    undo.push(() => browser.close());
    const computer = watch(await browser.newPage());
    const waiting = new Map<Request, number>();
    computer.on('request', (request) => waiting.set(request, Date.now()));
    const ended = (request: Request) => { waiting.delete(request); };
    computer.on('requestfinished', ended).on('requestfailed', ended);
    await computer.goto(url);
    await computer.evaluate(() => fetch('/api/setup', { method: 'POST', body: '{"practice":true}' }));
    await computer.goto(new URL('/uebersicht', url).href);
    // Jetzt geholt, denn später antwortet der Browser vielleicht nicht mehr.
    const Cookie = (await computer.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
    // Die Seite selbst schweigt, solange sie lädt. Chrome antwortet auch dann.
    const chrome = await browser.newBrowserCDPSession();
    const state = async () => {
      const now = Date.now(), silent = now - heard, known = report;
      const load = `Last ${Math.round(loadavg()[0]! / availableParallelism() * 100)} %, ${Math.round(freemem() / 2 ** 20)} MB frei`;
      const inBrowser = [...waiting].map(([request, from]) => `${request.method()} ${new URL(request.url()).pathname} seit ${seconds(now - from)}`);
      const timed = async (what: Promise<string>) => { const from = performance.now(); const answer = await what; return `${answer} nach ${seconds(performance.now() - from)}`; };
      const [direct, alive] = await Promise.all([
        timed(fetch(new URL('/uebersicht', url), { headers: { Cookie }, signal: AbortSignal.timeout(10_000) }).then(async (r) => { await r.text(); return `Antwort ${r.status}`; }, (error: unknown) => `keine Antwort (${(error as Error).name})`)),
        timed(Promise.race([chrome.send('Browser.getVersion').then(() => 'Antwort', () => 'Fehler'), sleep(10_000, 'keine Antwort', { ref: false })])),
      ]);
      return [
        `Rechner: ${load}`,
        `Server: /uebersicht direkt aus Node: ${direct}`,
        `Server: letzte Meldung vor ${seconds(silent)}, sonst jede Sekunde`,
        `Server: offene Anfragen: ${listed(known?.open.map((o) => `${o.what} seit ${seconds(o.ms)}`) ?? [])}`,
        `Server: langsame Anfragen in zwei Minuten: ${listed(known?.slow.map((s) => `${s.what} ${seconds(s.ms)}, fertig vor ${seconds(now - s.at)}`) ?? [])}`,
        `Server: Ereignisschleife stand in zwei Minuten: ${listed(known?.stalls.map((s) => `${seconds(s.ms)} bis vor ${seconds(now - s.at)}`) ?? [])}`,
        `Vermittler: ${fromPhone.length} Anfragen vom Handy${fromPhone.length ? `, zuletzt ${fromPhone.slice(-5).map((one) => `${one.method} vor ${seconds(Date.now() - one.at)}`).join(', ')}` : ''}`,
        `Browser: ${alive}`,
        `Browser: wartet auf: ${listed(inBrowser)}`,
      ].join('\n');
    };
    return { base, relayAt, browser, computer, seen, problems, watch, disconnect, update, close, serverPid: server.pid!, state, reconnect: async () => { middle = between(); await listen(middle, Number(new URL(relayAt).port)); } };
  } catch (error) { await close(); throw error; }
}
