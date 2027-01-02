import { execFile, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { availableParallelism, freemem, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, type Browser, type CDPSession, type Page, type Request } from 'playwright-core';
import { buildPhoneApp } from '../../scripts/phoneApp.ts';
import { relay } from '../../vermittler/server.ts';
import { listen, phonePages } from './phonePages.ts';
import { busiest } from './processes.ts';
import type { ServerReport } from './serverWatch.ts';
import { removeFolder } from './removeFolder.ts';

const root = join(import.meta.dirname, '..', '..');

/** Alles, was ein Handy braucht: die Handy-App, der Vermittler und ein Rechner im Übungsbetrieb. */
export interface PhoneStage {
  /** Adresse der Handy-App. */
  base: string; relayAt: string; browser: Browser; computer: Page;
  /** Was von der Handy-App abgerufen wurde. */
  seen: string[];
  /** Welche Berührungen am Handy angekommen sind, mit `watchFinger`. */
  fingers: string[];
  /** Fehler aus der Konsole aller beobachteten Seiten. */
  problems: string[];
  watch(page: Page): Page;
  /** Trennt die Verbindung wie in einem Funkloch, bis `reconnect` sie wiederherstellt. */
  disconnect(): void;
  reconnect(): Promise<void>;
  /** Baut die Oberfläche ein zweites Mal, mit anderen Dateinamen, und stellt sie an die Stelle der ersten. */
  update(): Promise<void>;
  /** Schickt einen Satz des Nutzers an den Server, wie es die Seite am Rechner tut, aber ohne sie. */
  say(text: string): Promise<void>;
  /** Schreibt ab jetzt mit, wann auf dieser Seite Daten ankommen. */
  follow(page: Page): Promise<void>;
  /** Was seit `from` wann geschah, vom Server über den Vermittler bis zum Handy. Nur Zeitpunkte und Wege, keine Räume, Sitzungen oder Inhalte. */
  story(from: number): string;
  /** Ob dieser Satz am Server im Gespräch steht, ohne eine der Seiten zu fragen. */
  said(text: string): Promise<string>;
  /** Prozess des Servers. */
  serverPid: number;
  /** Was am Rechner gerade los ist, für das Protokoll, wenn ein Schritt dort scheitert. Trennt, ob der Server steht oder der Browser. Ohne Kopplungsadresse und Schlüssel. */
  state(): Promise<string>;
  close(): Promise<void>;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const listed = (what: string[]) => what.join(', ') || 'keine';

/** Baut die Strecke auf. Die Oberfläche muss schon gebaut sein. `watchFinger`: Die Seite am Handy schreibt mit, welche Berührungen bei ihr ankommen. `silentPath`: Darauf antwortet der Server nie. `patience`: So lange darf eine Seite im Aufbau laden, denn ein kleiner Mac von GitHub braucht manchmal lange. Ab `slow` schreibt der Aufbau mit, was gerade los ist. */
export async function phoneStage({ watchFinger = false, silentPath = '', patience = 50_000, slow = 15_000 } = {}): Promise<PhoneStage> {
  const seen: string[] = [], fingers: string[] = [], problems: string[] = [], undo: (() => unknown)[] = [];
  const close = async () => { for (const step of undo.splice(0).reverse()) await step(); };
  const watch = (page: Page) => { page.setDefaultTimeout(15_000); page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); }); page.on('pageerror', (e) => problems.push(e.message)); return page; };
  try {
    const directory = await mkdtemp(join(tmpdir(), 'belegritter-handy-'));
    undo.push(() => removeFolder(directory));
    const pages = phonePages(directory, (url) => seen.push(url), (what) => fingers.push(what)), base = `${await listen(pages)}app/`;
    undo.push(() => { pages.close(); pages.closeAllConnections(); });
    const fromPhone: { method: string; at: number; /** Die wievielte Leitung. */ line: number; status?: number; ended?: number }[] = [], lines: string[] = [], journal: { what: string; at: number }[] = [];
    const line = (session: string) => { if (!lines.includes(session)) lines.push(session); return lines.indexOf(session) + 1; };
    // Nur ein Browser nennt, von welcher Seite er kommt. Der Rechner spricht ohne ihn mit dem Vermittler.
    const between = () => relay({ origin: new URL(base).origin }).on('request', (req, res) => {
      const session = req.url!.split('/').at(-1)!, from = req.headers.origin ? 'Handy' : 'Rechner', at = Date.now();
      // Der Raum des Rechners ist keine Leitung zu einem Handy.
      const where = req.url!.split('/').length > 3 ? `auf Leitung ${line(session)}` : 'an seinem Raum';
      if (req.method !== 'OPTIONS') res.once('close', () => journal.push({ at, what: `Vermittler: ${from} ${req.method} ${where}, ${res.statusCode} nach ${Date.now() - at} ms` }));
      if (!req.headers.origin) return;
      const one: (typeof fromPhone)[number] = { method: req.method!, at: Date.now(), line: line(session) };
      fromPhone.push(one);
      res.once('close', () => { one.status = res.statusCode; one.ended = Date.now(); });
    });
    let middle = between();
    const relayAt = await listen(middle), disconnect = () => { middle.close(); middle.closeAllConnections(); };
    undo.push(disconnect);
    await buildPhoneApp(join(directory, 'app'), { relay: relayAt });
    if (watchFinger) {
      const page = join(directory, 'app', 'index.html'), html = await readFile(page, 'utf8');
      await cp(join(import.meta.dirname, 'finger.js'), join(directory, 'app', 'finger.js'));
      await writeFile(page, html.replace('</head>', '<script src="finger.js"></script></head>'));
    }
    const update = async () => {
      execFileSync('npm', ['--prefix', join(root, 'app'), 'run', '-s', 'build', '--', '--configuration=development', '--output-hashing=all', '--output-path=dist/zweite'], { stdio: 'pipe', shell: process.platform === 'win32' });
      await buildPhoneApp(join(directory, 'app'), { relay: relayAt, from: join(root, 'app/dist/zweite/browser') });
    };
    let url = '', Cookie = '', chrome: CDPSession | undefined;
    const server = spawn(process.execPath, ['--import', join(import.meta.dirname, 'serverWatch.ts'), join(root, 'src/server/main.ts'), '--unsichtbar'], {
      stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
      env: { ...process.env, ...(silentPath ? { STUMMER_WEG: silentPath } : {}), BELEGRITTER_VERMITTLER: relayAt, BELEGRITTER_HANDY: base, BELEGRITTER_KI: 'anthropic', BELEGRITTER_KI_MODELL: 'claude-haiku-5-5', BELEGRITTER_KI_SCHLUESSEL: 'kein-echter', BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_ORDNER: join(directory, 'ordner'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_MODELLE: process.env.BELEGRITTER_MODELLE ?? join(root, 'data/modelle') },
    });
    let report: ServerReport | undefined, heard = Date.now();
    server.on('message', (message) => { report = message as ServerReport; heard = Date.now(); });
    undo.push(async () => { if (server.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); } });
    const waiting = new Map<Request, number>();
    const state = async () => {
      const now = Date.now(), silent = now - heard, known = report;
      const load = `Last ${Math.round(loadavg()[0]! / availableParallelism() * 100)} %, ${Math.round(freemem() / 2 ** 20)} MB frei`;
      const inBrowser = [...waiting].map(([request, from]) => `${request.method()} ${new URL(request.url()).pathname} seit ${seconds(now - from)}`);
      const timed = async (what: Promise<string>) => { const from = performance.now(); const answer = await what; return `${answer} nach ${seconds(performance.now() - from)}`; };
      const [processes, direct, alive] = await Promise.all([
        // Nur Name und Zahlen: Die Aufrufe selbst könnten Adressen enthalten.
        promisify(execFile)('ps', ['-Ao', 'pid=,pcpu=,rss=,comm='], { timeout: 10_000 }).then(({ stdout }) => busiest(stdout, { [server.pid!]: 'unser Server', [process.pid]: 'der Test' }), () => 'nicht zu ermitteln'),
        !url ? 'noch nicht gestartet' : timed(fetch(new URL('/uebersicht', url), { headers: { Cookie }, signal: AbortSignal.timeout(10_000) }).then(async (r) => { await r.text(); return `Antwort ${r.status}`; }, (error: unknown) => `keine Antwort (${(error as Error).name})`)),
        !chrome ? 'noch nicht gestartet' : timed(Promise.race([chrome.send('Browser.getVersion').then(() => 'Antwort', () => 'Fehler'), sleep(10_000, 'keine Antwort', { ref: false })])),
      ]);
      return [
        `Rechner: ${load}`,
        `Rechner: am meisten beschäftigt: ${processes}`,
        `Server: /uebersicht direkt aus Node: ${direct}`,
        `Server: letzte Meldung vor ${seconds(silent)}, sonst jede Sekunde`,
        `Server: offene Anfragen: ${listed(known?.open.map((o) => `${o.what} seit ${seconds(o.ms)}`) ?? [])}`,
        `Server: langsame Anfragen in zwei Minuten: ${listed(known?.slow.map((s) => `${s.what} ${seconds(s.ms)}, fertig vor ${seconds(now - s.at)}`) ?? [])}`,
        `Server: Ereignisschleife stand in zwei Minuten: ${listed(known?.stalls.map((s) => `${seconds(s.ms)} bis vor ${seconds(now - s.at)}`) ?? [])}`,
        `Vermittler: ${fromPhone.length} Anfragen vom Handy${fromPhone.length ? `, zuletzt ${fromPhone.slice(-12).map((one) => `${one.method} auf Leitung ${one.line} vor ${seconds(Date.now() - one.at)} (${one.ended ? `${one.status} nach ${seconds(one.ended - one.at)}` : 'offen'})`).join(', ')}` : ''}`,
        `Browser: ${alive}`,
        `Browser: wartet auf: ${listed(inBrowser)}`,
      ].join('\n');
    };
    /** Ein Schritt im Aufbau. Dauert er lange oder scheitert er, steht im Protokoll, woran es liegen kann. */
    const step = async <T>(what: string, work: () => Promise<T>): Promise<T> => {
      const from = Date.now();
      let told: Promise<void> | undefined;
      const timer = setTimeout(() => { told = state().then((now) => { console.log(`AUFBAU ${what} dauert schon ${seconds(slow)}\n${now}`); }); }, slow);
      try {
        const done = await work();
        if (told) { await told; console.log(`AUFBAU ${what} fertig nach ${seconds(Date.now() - from)}`); }
        return done;
      } catch (error) {
        // Nur die erste Zeile und ohne das Ende der Adresse: Dort steht der Schlüssel der Sitzung.
        throw new Error(`Im Aufbau gescheitert nach ${seconds(Date.now() - from)}: ${what}. ${(error as Error).message.split('\n')[0]!.replace(/[?#]\S*/g, '')}\n${await state()}`);
      } finally { clearTimeout(timer); }
    };
    url = await step('Server starten', () => new Promise<string>((resolve, reject) => {
      server.stdout?.on('data', (text: Buffer) => { const found = /http:\S+/.exec(text.toString()); if (found) resolve(found[0]); });
      server.once('exit', () => reject(new Error('Der Server ist nicht gestartet.')));
    }));
    const opened = await step('Chrome starten', () => chromium.launch({ channel: 'chrome' }));
    undo.push(() => opened.close());
    // Die Seite selbst schweigt, solange sie lädt. Chrome antwortet auch dann.
    chrome = await step('Chrome ansprechen', () => opened.newBrowserCDPSession());
    const computer = watch(await step('Seite öffnen', () => opened.newPage()));
    computer.on('request', (request) => waiting.set(request, Date.now()));
    const ended = (request: Request) => { waiting.delete(request); };
    computer.on('requestfinished', ended).on('requestfailed', ended);
    await step('Startseite laden', () => computer.goto(url, { timeout: patience }));
    await step('Übungsbetrieb wählen', () => computer.evaluate(async (ms) => { await (await fetch('/api/setup', { method: 'POST', body: '{"practice":true}', signal: AbortSignal.timeout(ms) })).text(); }, patience));
    // Jetzt geholt, denn später antwortet der Browser vielleicht nicht mehr.
    Cookie = (await computer.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
    const say = async (text: string) => {
      const answer = await fetch(new URL('/api/chat', url), { method: 'POST', headers: { Cookie, Origin: new URL(url).origin }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(50_000) });
      if (!answer.ok) throw new Error(`Der Server nimmt den Satz nicht an: ${answer.status}`);
    };
    const said = (text: string) => fetch(new URL('/api/chat', url), { headers: { Cookie }, signal: AbortSignal.timeout(10_000) }).then(async (r) => ((await r.json()) as { messages: { text: string }[] }).messages.some((m) => m.text === text) ? 'steht da' : 'fehlt', (error: unknown) => `keine Antwort (${(error as Error).name})`);
    const follow = async (page: Page) => {
      // Nur die Leitung zum Vermittler, nicht die Dateien der Seite.
      const network = await page.context().newCDPSession(page), relayed = new Set<string>();
      network.on('Network.requestWillBeSent', ({ requestId, request }) => { if (request.url.startsWith(relayAt)) relayed.add(requestId); });
      network.on('Network.dataReceived', ({ requestId, dataLength }) => { if (dataLength > 0 && relayed.has(requestId)) journal.push({ at: Date.now(), what: `Handy: ${dataLength} Zeichen angekommen` }); });
      await network.send('Network.enable');
    };
    const story = (from: number) => {
      const server = report?.talk.flatMap(({ what, at, ended }) => [{ at, what: `Server: ${what} beginnt` }, ...(ended ? [{ at: ended, what: `Server: ${what} endet` }] : [])]) ?? [];
      return [...journal, ...server].filter((e) => e.at >= from).sort((a, b) => a.at - b.at).slice(0, 400).map((e) => `${((e.at - from) / 1000).toFixed(3)} s ${e.what}`).join('\n');
    };
    await step('Übersicht laden', () => computer.goto(new URL('/uebersicht', url).href, { timeout: patience }));
    return { base, relayAt, browser: opened, computer, seen, fingers, problems, watch, disconnect, update, say, said, follow, story, close, serverPid: server.pid!, state, reconnect: async () => { middle = between(); await listen(middle, Number(new URL(relayAt).port)); } };
  } catch (error) { await close(); throw error; }
}
