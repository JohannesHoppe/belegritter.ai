/** Der Zugang vom Handy über die ganze Strecke: Vermittler, Rechner im Übungsbetrieb und ein Handy im Browser. Braucht `npm --prefix app run build`, aber kein Testkonto und keine KI. */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import type { PhoneSetup } from '../../src/server/protocol.ts';
import { buildPhoneApp } from '../../scripts/phoneApp.ts';
import { relay } from '../../vermittler/server.ts';

const root = join(import.meta.dirname, '..', '..');
/** Liefert die Handy-App aus wie GitHub Pages: /app/belege ist die Datei belege.html. */
const pages = createServer((req, res) => {
  const { pathname } = new URL(req.url!, 'http://127.0.0.1'), name = pathname.endsWith('/') ? `${pathname}index.html` : extname(pathname) ? pathname : `${pathname}.html`;
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  seen.push(req.url!);
  readFile(join(directory, name)).then((file) => res.writeHead(200, { 'Content-Type': types[extname(name)] ?? 'application/octet-stream' }).end(file),
    () => res.writeHead(404).end());
});
const seen: string[] = [];
const problems: string[] = [];
let middle: Server, base: string, directory: string, server: ChildProcess, browser: Browser, computer: Page, phone: Page;

const watch = (page: Page) => { page.setDefaultTimeout(15_000); page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); }); page.on('pageerror', (e) => problems.push(e.message)); return page; };

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'belegritter-handy-'));
  const listen = async (one: Server) => { one.listen(0, '127.0.0.1'); await once(one, 'listening'); return `http://127.0.0.1:${(one.address() as AddressInfo).port}/`; };
  base = `${await listen(pages)}app/`;
  middle = relay({ origin: new URL(base).origin });
  const relayAt = await listen(middle);
  await buildPhoneApp(join(directory, 'app'), { relay: relayAt });
  server = spawn(process.execPath, [join(root, 'src/server/main.ts'), '--unsichtbar'], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, BELEGRITTER_VERMITTLER: relayAt, BELEGRITTER_HANDY: base, BELEGRITTER_KI: 'anthropic', BELEGRITTER_KI_MODELL: 'claude-haiku-5-5', BELEGRITTER_KI_SCHLUESSEL: 'kein-echter', BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_ORDNER: join(directory, 'ordner'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_MODELLE: process.env.BELEGRITTER_MODELLE ?? join(root, 'data/modelle') },
  });
  const url = await new Promise<string>((resolve, reject) => {
    server.stdout!.on('data', (text: Buffer) => { const found = /http:\S+/.exec(text.toString()); if (found) resolve(found[0]); });
    server.once('exit', () => reject(new Error('Der Server ist nicht gestartet.')));
  });
  browser = await chromium.launch({ channel: 'chrome' });
  computer = watch(await browser.newPage());
  await computer.goto(url);
  await computer.evaluate(() => fetch('/api/setup', { method: 'POST', body: '{"practice":true}' }));
  await computer.goto(new URL('/uebersicht', url).href);
  phone = watch(await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage());
});
after(async () => {
  if (server?.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); }
  await browser?.close();
  for (const one of [middle, pages]) { one?.close(); one?.closeAllConnections(); }
  if (directory) await rm(directory, { recursive: true, force: true });
});

test('koppeln, Belege ansehen, wiederkommen und gestrichen werden', async () => {
  await phone.goto(base);
  await phone.getByRole('heading', { name: 'Kopple dein Handy' }).waitFor();

  const answered = computer.waitForResponse((r) => r.url().endsWith('/api/phones') && r.request().method() === 'POST');
  await computer.getByTestId('phone-pair').click();
  const setup = await (await answered).json() as PhoneSetup;
  assert.ok('code' in setup && setup.code);
  await computer.getByTestId('phone-code').waitFor();

  await phone.goto('about:blank');
  await phone.goto(setup.code.url);
  await phone.getByTestId('pair-accept').waitFor();
  assert.equal(await computer.getByTestId('phone').count(), 0, 'Ohne Tippen wird nichts gekoppelt.');
  await phone.getByTestId('pair-accept').click();
  const number = await phone.getByTestId('pair-number').textContent();
  assert.equal(await computer.getByTestId('phone-number').textContent(), number, 'Beide zeigen dieselbe Zahl.');
  // Die Eingabetaste allein bestätigt nichts.
  await computer.keyboard.press('Enter');
  assert.equal(await computer.getByTestId('phone').count(), 0);
  await computer.getByTestId('phone-accept').click();
  await phone.getByTestId('chat-text').waitFor();
  assert.equal(new URL(phone.url()).hash, '', 'Das Geheimnis bleibt nicht in der Adresse stehen.');
  await computer.getByTestId('phone').waitFor();
  assert.equal(await computer.getByTestId('phone-code').count(), 0);
  assert.equal(await phone.getByTestId('practice-leave').count(), 0, 'Umschalten geht nur am Rechner.');

  await phone.getByTestId('nav-toggle').click();
  await phone.getByTestId('nav-belege').click();
  await phone.locator('app-show-button button').first().click();
  await phone.getByRole('dialog').waitFor();
  assert.equal(new URL(phone.url()).pathname, '/app/belege');
  await phone.reload();
  await phone.locator('app-show-button button').first().waitFor();

  await phone.goto(base);
  await phone.getByTestId('chat-text').waitFor();
  assert.deepEqual(problems, []);
  const secret = setup.code.url.split('.').at(-1)!;
  assert.ok(seen.length > 0 && !seen.some((url) => url.includes(secret)), 'Das Geheimnis geht nie an den, der die Seite ausliefert.');

  // Eine fremde Seite, die ihn einbettet, bekommt nichts zu sehen.
  const foreign = await phone.context().newPage();
  await foreign.goto(new URL('handy/symbol-192.png', base).href);
  await foreign.evaluate((url) => { document.body.append(Object.assign(document.createElement('iframe'), { src: url })); }, base);
  await foreign.frameLocator('iframe').getByText('nicht in einer anderen Seite').waitFor();
  await foreign.close();

  await computer.getByTestId('phone-remove').click();
  await computer.getByTestId('confirm-ok').click();
  await computer.getByTestId('phone').waitFor({ state: 'detached' });
  await phone.goto(base);
  await phone.getByRole('heading', { name: 'Dein Rechner antwortet nicht' }).waitFor();
});
