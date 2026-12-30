import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { buildPhoneApp } from '../../scripts/phoneApp.ts';
import { relay } from '../../vermittler/server.ts';
import { listen, phonePages } from './phonePages.ts';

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
  close(): Promise<void>;
}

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
    const between = () => relay({ origin: new URL(base).origin });
    let middle = between();
    const relayAt = await listen(middle), disconnect = () => { middle.close(); middle.closeAllConnections(); };
    undo.push(disconnect);
    await buildPhoneApp(join(directory, 'app'), { relay: relayAt });
    const server = spawn(process.execPath, [join(root, 'src/server/main.ts'), '--unsichtbar'], {
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...process.env, BELEGRITTER_VERMITTLER: relayAt, BELEGRITTER_HANDY: base, BELEGRITTER_KI: 'anthropic', BELEGRITTER_KI_MODELL: 'claude-haiku-5-5', BELEGRITTER_KI_SCHLUESSEL: 'kein-echter', BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_ORDNER: join(directory, 'ordner'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_MODELLE: process.env.BELEGRITTER_MODELLE ?? join(root, 'data/modelle') },
    });
    undo.push(async () => { if (server.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); } });
    const url = await new Promise<string>((resolve, reject) => {
      server.stdout.on('data', (text: Buffer) => { const found = /http:\S+/.exec(text.toString()); if (found) resolve(found[0]); });
      server.once('exit', () => reject(new Error('Der Server ist nicht gestartet.')));
    });
    const browser = await chromium.launch({ channel: 'chrome' });
    undo.push(() => browser.close());
    const computer = watch(await browser.newPage());
    await computer.goto(url);
    await computer.evaluate(() => fetch('/api/setup', { method: 'POST', body: '{"practice":true}' }));
    await computer.goto(new URL('/uebersicht', url).href);
    return { base, relayAt, browser, computer, seen, problems, watch, disconnect, close, reconnect: async () => { middle = between(); await listen(middle, Number(new URL(relayAt).port)); } };
  } catch (error) { await close(); throw error; }
}
