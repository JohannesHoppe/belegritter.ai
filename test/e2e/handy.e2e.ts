/** Der Zugang vom Handy über die ganze Strecke: Vermittler, Rechner im Übungsbetrieb und ein Handy im Browser. `npm run test:handy` baut vorher die Oberfläche. Braucht kein Testkonto und keine KI. */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { buildPhoneApp } from '../../scripts/phoneApp.ts';
import { relay } from '../../vermittler/server.ts';
import { listen, openCode, pairingUrl, phonePages } from '../fixtures/phonePages.ts';

const root = join(import.meta.dirname, '..', '..');
const seen: string[] = [];
const problems: string[] = [];
let pages: Server, middle: Server, base: string, relayAt: string, directory: string, server: ChildProcess, browser: Browser, computer: Page, phone: Page;

const watch = (page: Page) => { page.setDefaultTimeout(15_000); page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); }); page.on('pageerror', (e) => problems.push(e.message)); return page; };

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'belegritter-handy-'));
  pages = phonePages(directory, (url) => seen.push(url));
  base = `${await listen(pages)}app/`;
  middle = relay({ origin: new URL(base).origin });
  relayAt = await listen(middle);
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

/** Wartet am Rechner, bis etwas ganz im Fenster steht. Playwright rollt beim Klicken selbst und merkte sonst nicht, dass der Nutzer es suchen muss. */
const inWindow = (id: string) => computer.waitForFunction((id) => {
  const box = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
  return box && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight;
}, id, { timeout: 5_000 }).catch(() => { throw new Error(`Am Rechner steht ${id} nicht ganz im Fenster.`); });

test('koppeln, Belege ansehen, wiederkommen und entfernt werden', async () => {
  await phone.goto(base);
  await phone.getByRole('heading', { name: 'Kopple dein Handy' }).waitFor();

  const url = await pairingUrl(computer);
  await inWindow('phone-code');

  await openCode(phone, url);
  await phone.getByTestId('pair-accept').waitFor();
  assert.equal(await computer.getByTestId('phone').count(), 0, 'Ohne Tippen wird nichts gekoppelt.');
  await phone.getByTestId('pair-accept').click();
  const number = await phone.getByTestId('pair-number').textContent();
  assert.equal(await computer.getByTestId('phone-number').textContent(), number, 'Beide zeigen dieselbe Zahl.');
  await inWindow('phone-accept');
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
  const secret = url.split('.').at(-1)!;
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

/** Lässt den Rechner einen QR-Code zeigen und öffnet ihn auf einem neuen Handy, bis dort gefragt wird. */
async function scanned(prepare?: (() => void) | string) {
  const fresh = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  if (prepare) await fresh.addInitScript(prepare);
  const one = await fresh.newPage(), packets: string[] = [];
  one.setDefaultTimeout(15_000);
  one.on('request', (r) => { if (r.url().startsWith(relayAt)) packets.push(r.url()); });
  const scan = async () => {
    await openCode(one, await pairingUrl(computer));
    await one.getByTestId('pair-accept').click();
  };
  return { one, packets, scan, end: () => fresh.close() };
}
const notPaired = 'Das Handy konnte nicht gekoppelt werden. Versuch es bitte noch einmal.';

test('kann das Handy seinen Schlüssel nicht speichern, erfährt der Rechner nichts von ihm', async () => {
  const { one, packets, scan, end } = await scanned(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: { privateKey?: unknown; own?: unknown }, key) {
      if (value.privateKey || value.own) throw new DOMException('The object can not be cloned.', 'DataCloneError');
      return put.call(this, value, key);
    };
  });
  await scan();
  await one.getByText(notPaired).waitFor();
  assert.deepEqual(packets, [], 'Kein Paket geht hinaus.');
  assert.equal(await computer.getByTestId('phone-number').count() + await computer.getByTestId('phone').count(), 0);
  await end();
  await computer.reload();
  await computer.getByTestId('phones').waitFor();
});

test('lehnt der Rechner ab, ist das Handy nicht gekoppelt, und der nächste Versuch klappt', async () => {
  const { one, scan, end } = await scanned();
  await scan();
  await one.getByTestId('pair-number').waitFor();
  await computer.getByTestId('phone-decline').click();
  await one.getByText('Das Koppeln hat nicht geklappt.').waitFor();
  const kept = () => one.evaluate(() => new Promise<unknown[]>((resolve, reject) => {
    const open = indexedDB.open('belegritter', 1);
    open.onerror = () => { reject(open.error!); };
    open.onsuccess = () => { const all = open.result.transaction('handy').objectStore('handy').getAllKeys(); all.onsuccess = () => { open.result.close(); resolve(all.result); }; };
  }));
  assert.deepEqual(await kept(), [], 'Auf dem Handy bleibt nichts liegen.');
  await one.reload();
  await one.getByRole('heading', { name: 'Kopple dein Handy' }).waitFor();
  assert.equal(await computer.getByTestId('phone').count(), 0);

  await scan();
  await one.getByTestId('pair-number').waitFor();
  await computer.getByTestId('phone-accept').click();
  await one.getByTestId('chat-text').waitFor();
  await computer.getByTestId('phone').waitFor();
  assert.deepEqual(await kept(), ['rechner']);
  await end();
});

test('am iPhone koppelt sich die App auf dem Startbildschirm mit dem Code aus dem Browser', async () => {
  // So trennt das iPhone beide: jeder eigene Speicher, gemeinsam ist nur die Zwischenablage.
  const iPhone = (standalone: boolean, held = '') => `Object.defineProperty(navigator, 'standalone', { value: ${standalone} });
    let held = ${JSON.stringify(held)}; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { held = text; }, readText: async () => held } });`;
  const safari = await scanned(iPhone(false));
  await openCode(safari.one, await pairingUrl(computer));
  await safari.one.getByTestId('pair-copy').click();
  await safari.one.getByRole('heading', { name: 'Der Code ist kopiert' }).waitFor();
  assert.deepEqual(safari.packets, [], 'Im Browser koppelt sich nichts.');

  const home = await scanned(iPhone(true, await safari.one.evaluate(() => navigator.clipboard.readText())));
  await home.one.goto(base);
  await home.one.getByTestId('pair-paste').click();
  await home.one.getByTestId('pair-accept').click();
  const number = await home.one.getByTestId('pair-number').textContent();
  assert.equal(await computer.getByTestId('phone-number').textContent(), number);
  await computer.getByTestId('phone-accept').click();
  await home.one.getByTestId('chat-text').waitFor();
  await home.one.reload();
  await home.one.getByTestId('chat-text').waitFor();
  await Promise.all([safari.end(), home.end()]);
});
