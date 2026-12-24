import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, type Browser, type BrowserContext } from 'playwright-core';
import type { Settings } from './settings.ts';

export interface OpenBrowser {
  context: BrowserContext;
  /** Schließt das Fenster. Die Anmeldung bleibt im Profil. */
  close(): Promise<void>;
  /** Erfüllt, sobald das Fenster zu ist, gleich wer es geschlossen hat. */
  closed: Promise<void>;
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
 * Startet den installierten Browser so, wie der Nutzer es täte, mit dem eigenen Profil des Belegritters, und verbindet sich erst danach.
 * Es ist der Browser des Nutzers: Er meldet sich selbst an, sieht zu und kann jederzeit eingreifen.
 *
 * Der Anschluss liegt auf 127.0.0.1 an einem zufälligen Port. Er kennt keine Anmeldung, andere Programme auf diesem Rechner könnten ihn also benutzen, solange das Fenster offen ist.
 */
export async function openBrowser(settings: Pick<Settings, 'visible' | 'profileDir'>): Promise<OpenBrowser> {
  await mkdir(settings.profileDir, { recursive: true, mode: 0o700 });
  await chmod(settings.profileDir, 0o700);
  const addressFile = join(settings.profileDir, 'belegritter-fenster');

  // Ist das Fenster von vorhin noch offen, geht es dort weiter. Ein zweites mit demselben Profil lässt Chrome nicht zu.
  // Die Adresse enthält eine zufällige Kennung und führt deshalb nie in ein fremdes Fenster.
  const [address = '', earlier = ''] = (await readFile(addressFile, 'utf8').catch(() => '')).split('\n');
  let browser = await connect(address);
  let pid = Number(earlier);
  if (!browser) {
    const path = browserPaths().find((p) => existsSync(p));
    if (!path) throw new Error('Belegritter braucht Google Chrome oder Microsoft Edge.');
    const port = await freePort();
    const child = spawn(path, [
      `--user-data-dir=${settings.profileDir}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check',
      '--accept-lang=de-DE,de,en-US,en', '--disable-backgrounding-occluded-windows',
      // Mit Schlüsselbund ginge die Anmeldung in Hintergrund-Sitzungen ohne Bildschirm verloren. So schützt sie das Verzeichnis, das allein der Nutzer lesen darf.
      ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : process.platform === 'linux' ? ['--password-store=basic'] : []),
      ...(settings.visible ? [] : ['--headless=new', '--disable-blink-features=AutomationControlled']), 'about:blank',
    ], { stdio: 'ignore', detached: true });
    let failed = false;
    child.on('error', () => { failed = true; });
    child.unref();
    for (const deadline = Date.now() + 20_000; !browser;) {
      if (failed || Date.now() > deadline) {
        child.kill();
        throw new Error('Der Browser ließ sich nicht öffnen. Ist das Fenster des Belegritters noch offen, bitte schließen und noch einmal versuchen.');
      }
      await sleep(100);
      const found = await windowAddress(port);
      browser = await connect(found);
      pid = child.pid!;
      if (browser) await writeFile(addressFile, `${found}\n${pid}`, { mode: 0o600 });
    }
  }
  const opened = browser;
  const closed = new Promise<void>((resolve) => opened.once('disconnected', () => resolve()));
  return {
    context: opened.contexts()[0]!,
    closed,
    async close() {
      if (!opened.isConnected()) return;
      // `browser.close()` trennt hier nur die Verbindung, das Fenster bliebe offen.
      await (await opened.newBrowserCDPSession()).send('Browser.close').catch(() => {});
      await closed;
      // Erst wenn das Programm beendet ist, liegt die Anmeldung sicher im Profil.
      for (const deadline = Date.now() + 10_000; running(pid) && Date.now() < deadline;) await sleep(50);
    },
  };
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

async function windowAddress(port: number): Promise<string> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) });
    return (await response.json() as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl;
  } catch {
    return '';
  }
}

async function connect(address: string): Promise<Browser | undefined> {
  return address === '' ? undefined : chromium.connectOverCDP(address, { timeout: 5000 }).catch(() => undefined);
}
