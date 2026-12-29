/** Der Zugang vom Handy über die ganze Strecke: Vermittler, Rechner im Übungsbetrieb und ein Handy im Browser. Braucht `npm --prefix app run build`, aber kein Testkonto und keine KI. */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import type { PhoneSetup } from '../../src/server/protocol.ts';
import { relay } from '../../vermittler/server.ts';

const root = join(import.meta.dirname, '..', '..');
const middle = relay({ assets: join(root, 'app/dist/browser') });
const problems: string[] = [];
let base: string, directory: string, server: ChildProcess, browser: Browser, computer: Page, phone: Page;

const watch = (page: Page) => { page.setDefaultTimeout(15_000); page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); }); page.on('pageerror', (e) => problems.push(e.message)); return page; };

before(async () => {
  middle.listen(0, '127.0.0.1');
  await once(middle, 'listening');
  base = `http://127.0.0.1:${(middle.address() as AddressInfo).port}/`;
  directory = await mkdtemp(join(tmpdir(), 'belegritter-handy-'));
  server = spawn(process.execPath, [join(root, 'src/server/main.ts'), '--unsichtbar'], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, BELEGRITTER_VERMITTLER: base, BELEGRITTER_KI: 'anthropic', BELEGRITTER_KI_MODELL: 'claude-haiku-5-5', BELEGRITTER_KI_SCHLUESSEL: 'kein-echter', BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_ORDNER: join(directory, 'ordner'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_MODELLE: process.env.BELEGRITTER_MODELLE ?? join(root, 'data/modelle') },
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
  middle.close(); middle.closeAllConnections();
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
  await phone.getByTestId('chat-text').waitFor();
  assert.equal(new URL(phone.url()).hash, '', 'Das Geheimnis bleibt nicht in der Adresse stehen.');
  await computer.getByTestId('phone').waitFor();
  assert.equal(await computer.getByTestId('phone-code').count(), 0);
  assert.equal(await phone.getByTestId('practice-leave').count(), 0, 'Umschalten geht nur am Rechner.');

  await phone.getByTestId('nav-toggle').click();
  await phone.getByTestId('nav-belege').click();
  // Ein Foto, wie es eine Handykamera macht: zu groß für Lexware, deshalb verkleinert es das Handy.
  const photo = await phone.evaluate(async () => {
    const canvas = new OffscreenCanvas(4000, 3000), drawing = canvas.getContext('2d')!, noise = drawing.createImageData(4000, 3000);
    for (let i = 0; i < noise.data.length; i += 65_536) crypto.getRandomValues(noise.data.subarray(i, i + 65_536));
    for (let i = 3; i < noise.data.length; i += 4) noise.data[i] = 255;
    drawing.putImageData(noise, 0, 0);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.7 })).arrayBuffer());
    return Array.from({ length: Math.ceil(bytes.length / 30_000) }, (_, i) => btoa(String.fromCharCode(...bytes.subarray(i * 30_000, (i + 1) * 30_000))));
  });
  const picture = Buffer.concat(photo.map((part) => Buffer.from(part, 'base64')));
  assert.ok(picture.length > 5_000_000, `${picture.length}`);
  await phone.getByTestId('inbox-camera').setInputFiles({ name: 'image.jpg', mimeType: 'image/jpeg', buffer: picture });
  await phone.getByTestId('inbox-state').getByText('image.jpg').waitFor();

  await phone.locator('app-show-button button').first().click();
  await phone.getByRole('dialog').waitFor();

  await phone.goto(base);
  await phone.getByTestId('chat-text').waitFor();
  assert.deepEqual(problems, []);

  await computer.getByTestId('phone-remove').click();
  await computer.getByTestId('confirm-ok').click();
  await computer.getByTestId('phone').waitFor({ state: 'detached' });
  await phone.goto(base);
  await phone.getByRole('heading', { name: 'Dein Rechner antwortet nicht' }).waitFor();
});
