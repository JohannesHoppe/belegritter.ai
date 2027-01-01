import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdir, open, readFile, writeFile } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright-core';
import type { OpenLexware } from './core/lexwareLine.ts';
import { NeverPressed, neverPress } from './core/neverPress.ts';
import type { Settings } from './settings.ts';

export interface OpenBrowser {
  /** Das Fenster war schon offen, vielleicht mit Seiten des Nutzers darin. */
  found: boolean;
  context: BrowserContext;
  /** Die Seite, in der er arbeitet und der Nutzer zusieht. */
  front(): Promise<Page>;
  /** Eine weitere Seite, ohne dem Nutzer die Tastatur wegzunehmen. */
  beside(): Promise<Page>;
  /** Trennt nur die Verbindung. Das Fenster bleibt offen. */
  leave(): Promise<void>;
  /** Schließt das Fenster. Die Anmeldung bleibt im Profil. */
  close(): Promise<void>;
  /** Erfüllt, sobald das Fenster zu ist, gleich wer es geschlossen hat. */
  closed: Promise<void>;
}

/** Wo Lexware aufgeht. `fleeting` heißt, danach soll nichts davon bleiben: Die Anwendung hält es dann nur im Arbeitsspeicher, Chrome und Edge brauchen den Ordner trotzdem. */
export type Where = Pick<Settings, 'visible' | 'profileDir'> & { fleeting?: boolean };

let inShell: OpenLexware | undefined;
/** In der Desktop-Anwendung steht Lexware mit im Fenster. Aus dem Quelltext gestartet, ist es der installierte Browser. */
export function showLexwareIn(open: OpenLexware | undefined): void { inShell = open; }

/** Ein Anschluss, den andere Programme benutzen könnten, entsteht hier nicht. */
async function openInShell(open: OpenLexware, { visible, profileDir, fleeting = false }: Where): Promise<OpenBrowser> {
  const line = await open(resolve(profileDir), visible, fleeting);
  const browser = await chromium.connectOverCDP(line.transport, { timeout: 30_000 }).catch(async (error: unknown) => { await line.end('leave'); throw error; });
  const context = browser.contexts()[0]!, page = () => { const first = context.pages()[0]; if (!first) throw new Error('Lexware ist zu.'); return Promise.resolve(first); };
  context.pages().forEach(guardClicks);
  context.on('page', guardClicks);
  const closed = new Promise<void>((done) => browser.once('disconnected', () => done()));
  return { found: line.found, context, closed, front: page, beside: () => context.newPage(), leave: () => line.end('leave'), close: () => line.end('close') };
}

/** Das installierte Chrome, sonst Edge. */
export function browserPaths(platform: string = process.platform, env: NodeJS.ProcessEnv = process.env): string[] {
  if (platform === 'darwin') {
    return ['Google Chrome', 'Microsoft Edge'].flatMap((name) => ['/Applications', join(homedir(), 'Applications')].map((dir) => join(dir, `${name}.app`, 'Contents', 'MacOS', name)));
  }
  if (platform === 'win32') {
    const bases = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter((b): b is string => !!b);
    return [['Google', 'Chrome', 'Application', 'chrome.exe'], ['Microsoft', 'Edge', 'Application', 'msedge.exe']].flatMap((parts) => bases.map((base) => join(base, ...parts)));
  }
  return ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/usr/bin/microsoft-edge'];
}

/**
 * Öffnet das Lexware-Fenster mit dem eigenen Profil des Belegritters und verbindet sich erst danach.
 * Es ist das Fenster des Nutzers: Er meldet sich selbst an, sieht zu und kann jederzeit eingreifen.
 *
 * Der Anschluss ist nur auf diesem Rechner erreichbar, an einem zufälligen Port. Er kennt keine Anmeldung, andere Programme auf diesem Rechner könnten ihn also benutzen, solange das Fenster offen ist.
 */
export async function openBrowser(settings: Where, choosePort = freePort, paths?: string[], again = true): Promise<OpenBrowser> {
  await mkdir(settings.profileDir, { recursive: true, mode: 0o700 });
  await chmod(settings.profileDir, 0o700);
  if (inShell && !paths) return openInShell(inShell, settings);
  const addressFile = join(settings.profileDir, 'belegritter-fenster');

  // Ist das Fenster von vorhin noch offen, geht es dort weiter. Ein zweites mit demselben Profil lässt Chrome nicht zu.
  // Die Adresse enthält eine zufällige Kennung und führt deshalb nie in ein fremdes Fenster.
  const [address = '', earlier = '', hidden = ''] = (await readFile(addressFile, 'utf8').catch(() => '')).split('\n');
  let browser = await connect(address);
  let pid = Number(earlier);
  if (browser && settings.visible && hidden) {
    // Ein unsichtbarer Browser, der einen Absturz überlebt hat. Der Nutzer wartete sonst auf ein Fenster, das er nie sieht.
    await shut(browser, pid);
    browser = undefined;
  }
  const found = browser !== undefined;
  if (!browser) {
    const path = (paths ?? browserPaths()).find((p) => existsSync(p));
    if (!path) throw new Error('Der Belegritter braucht Google Chrome oder Microsoft Edge.');
    const port = await choosePort(), startFile = join(settings.profileDir, 'belegritter-start.log'), output = await open(startFile, 'w', 0o600);
    const child = spawn(path, [
      `--user-data-dir=${settings.profileDir}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check',
      // Chrome bringt eigene Erweiterungen mit und hält in einem frischen Profil jede Seite an, bis sie geladen sind. Auf einem langsamen Rechner dauert das länger als 30 Sekunden. Der Belegritter braucht keine davon.
      '--disable-component-extensions-with-background-pages',
      '--accept-lang=de-DE,de,en-US,en', '--disable-backgrounding-occluded-windows',
      // Mit Schlüsselbund ginge die Anmeldung in Hintergrund-Sitzungen ohne Bildschirm verloren. So schützt sie das Verzeichnis, das allein der Nutzer lesen darf.
      ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : process.platform === 'linux' ? ['--password-store=basic'] : []),
      ...(settings.visible ? [] : ['--headless=new', '--disable-blink-features=AutomationControlled']), 'about:blank',
    ], { stdio: ['ignore', 'ignore', output.fd], detached: true });
    let failed = '', crashed = false;
    child.on('error', (error) => { failed = error.message; });
    // Gehört das Profil schon zu einem offenen Chrome, übergibt das neue an dieses und beendet sich sofort.
    child.on('exit', (code, signal) => { crashed = signal !== null; failed ||= `Chrome hat sich beendet (${signal ?? code}).`; });
    child.unref();
    await output.close();
    // Auf einem ausgelasteten Rechner braucht Chrome beim ersten Start manchmal deutlich länger als 20 Sekunden.
    for (const deadline = Date.now() + 60_000; !browser;) {
      // Auf dem Mac startet Chrome aus einer frischen Kopie seiner selbst und stürzt dabei selten ab. Beim nächsten Mal klappt es. Ist nur das Profil belegt, endet Chrome ohne Absturz.
      if (crashed && again) return openBrowser(settings, choosePort, paths, false);
      if (failed || Date.now() > deadline) {
        child.kill();
        throw new Error('Der Browser ließ sich nicht öffnen. Ist Lexware noch in einem Browserfenster offen, schließ es bitte und versuch es noch einmal.', { cause: `${failed || 'Chrome hat sich nicht gemeldet.'} ${(await readFile(startFile, 'utf8')).slice(-500)}` });
      }
      await sleep(100);
      // Nur Chrome selbst weiß, wo es erreichbar ist: Hat ein anderes Programm den Port inzwischen belegt, weicht es ohne Fehler auf eine andere Adresse aus.
      const log = await readFile(startFile, 'utf8'), started = /DevTools listening on (ws:\S+)/.exec(log)?.[1] ?? '';
      browser = await connect(started);
      pid = child.pid!;
      if (browser) await writeFile(addressFile, `${started}\n${pid}\n${settings.visible ? '' : 'unsichtbar'}`, { mode: 0o600 });
    }
  }
  const opened = browser;
  const context = opened.contexts()[0]!;
  context.pages().forEach(guardClicks);
  context.on('page', guardClicks);
  const closed = new Promise<void>((resolve) => opened.once('disconnected', () => resolve()));
  return { found, context, closed, /* War das Fenster schon offen, gehören seine Tabs dem Nutzer. Nur in einem frisch geöffneten ist der erste frei. */ front: async () => (found ? undefined : context.pages()[0]) ?? await context.newPage(), beside: () => backgroundTab(context), leave: () => opened.close(), close: () => shut(opened, pid) };
}

/** `newPage` brächte den Tab nach vorn und nähme dem Nutzer die Tastatur weg. */
async function backgroundTab(context: BrowserContext): Promise<Page> {
  const session = await context.browser()!.newBrowserCDPSession();
  try {
    // Nur der Tab mit dieser Kennung ist unserer. Der Nutzer kann im selben Augenblick selbst einen öffnen.
    const { targetId } = await session.send('Target.createTarget', { url: 'about:blank', background: true });
    for (const deadline = Date.now() + 10_000; Date.now() < deadline; await sleep(50)) {
      for (const page of context.pages()) if (await idOf(page) === targetId) return page;
    }
    throw new Error('In Lexware ließ sich keine weitere Seite öffnen.');
  } finally { await session.detach().catch(() => {}); }
}

/** Die Kennung bleibt auch nach einem neuen Verbinden dieselbe. */
export async function idOf(page: Page): Promise<string | undefined> {
  const session = await page.context().newCDPSession(page).catch(() => undefined);
  try { return (await session?.send('Target.getTargetInfo'))?.targetInfo.targetId; } catch { return undefined; } finally { await session?.detach().catch(() => {}); }
}

async function shut(browser: Browser, pid: number): Promise<void> {
  if (!browser.isConnected()) return;
  const closed = new Promise<void>((resolve) => browser.once('disconnected', () => resolve()));
  // `browser.close()` trennt hier nur die Verbindung, das Fenster bliebe offen.
  await (await browser.newBrowserCDPSession()).send('Browser.close').catch(() => {});
  await closed;
  // Erst wenn das Programm beendet ist, liegt die Anmeldung sicher im Profil.
  // Auf einem ausgelasteten Rechner dauert das. Wer vorher neu öffnet, prallt am belegten Profil ab.
  for (const deadline = Date.now() + 30_000; running(pid) && Date.now() < deadline;) await sleep(50);
}

const guarded = Symbol('Klicksperre');

/** Sieht vor jedem Klick in Lexware nach, was auf dem Knopf steht. Betrifft nur Belegritter: Was der Nutzer selbst im Fenster drückt, geht nicht hier entlang. */
export function guardClicks(page: Page): void {
  // Alle Seiten teilen sich diese Klasse, die Playwright selbst nicht herausgibt.
  const locators = Object.getPrototypeOf(page.locator('html')) as Pick<Locator, 'click' | 'dblclick' | 'check' | 'uncheck' | 'setChecked' | 'tap'> & { [guarded]?: true };
  if (locators[guarded]) return;
  locators[guarded] = true;
  for (const way of ['click', 'dblclick', 'check', 'uncheck', 'setChecked', 'tap'] as const) {
    const press = locators[way] as (this: Locator, ...given: unknown[]) => Promise<void>;
    locators[way] = async function (this: Locator, ...given: unknown[]) {
      const { timeout } = (given.at(-1) ?? {}) as { timeout?: number };
      const no = neverPress(await this.evaluate(readButton, undefined, timeout === undefined ? {} : { timeout }));
      if (no !== undefined) throw new NeverPressed(`Den Knopf „${no}“ drücke ich nie. Das machst du bitte selbst in Lexware.`);
      return press.apply(this, given);
    };
  }
}

/** Läuft in der Seite. Gelesen wird der Knopf, in dem das Getroffene liegt. */
function readButton(hit: Element): { kind: 'button' | 'switch' | 'link'; words: string[] } {
  if (!/(^|\.)lexware\.de$/.test(location.hostname)) return { kind: 'button', words: [] };
  const button = hit.closest('button, [role=button], [role=menuitem], a.btn, input[type=submit], input[type=button]');
  const e = (button ?? hit.closest('a, label, input, [role=switch], [role=checkbox], [role=tab], [role=option]') ?? hit) as HTMLElement;
  const labels = e instanceof HTMLInputElement ? [e.value, ...[...(e.labels ?? [])].map((l) => l.innerText)] : [];
  const named = (e.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.innerText ?? '');
  return { kind: button ? 'button' : e.matches('a, [role=tab], [role=option]') ? 'link' : 'switch', words: [e.innerText ?? '', e.getAttribute('aria-label') ?? '', e.title ?? '', ...labels, ...named] };
}

/** Mit Port 0 suchte Chrome selbst einen freien, meldete Webseiten dann aber `navigator.webdriver`. */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function running(pid: number): boolean {
  if (!(pid > 0)) return false;
  try { return process.kill(pid, 0); } catch { return false; }
}

async function connect(address: string): Promise<Browser | undefined> {
  return address === '' ? undefined : chromium.connectOverCDP(address, { timeout: 5000 }).catch(() => undefined);
}
