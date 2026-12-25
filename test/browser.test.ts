import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { browserPaths, openBrowser } from '../src/browser.ts';

test('die Sitzung bleibt nach dem Schließen im eigenen Profil erhalten', async (t) => {
  const server = createServer((req, res) => {
    const loggedIn = req.headers.cookie?.includes('sitzung=erfunden') ?? false;
    if (req.url === '/anmelden') res.setHeader('set-cookie', 'sitzung=erfunden; Max-Age=3600; HttpOnly');
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<h1>${loggedIn ? 'Angemeldet' : 'Abgemeldet'}</h1>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  t.after(async () => {
    server.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  const settings = { visible: false, profileDir: join(dir, 'profil') };
  const open = async () => {
    const browser = await openBrowser(settings);
    // Läuft auch, wenn eine Prüfung fehlschlägt. Ein offener Browser hielte sonst den ganzen Testlauf fest.
    t.after(() => browser.close());
    return browser;
  };

  const first = await open();
  const page = await first.context.newPage();
  await page.goto(url);
  assert.equal(await page.locator('h1').innerText(), 'Abgemeldet');
  assert.equal(await page.evaluate(() => navigator.webdriver), false, 'verhält sich wie der Browser des Nutzers');
  assert.equal(await page.evaluate(() => navigator.language), 'de-DE');

  const same = await openBrowser(settings);
  assert.equal(same.context.pages().length, first.context.pages().length, 'ein offenes Fenster wird weiterbenutzt');
  await page.goto(`${url}/anmelden`);
  const [, pid] = (await readFile(join(settings.profileDir, 'belegritter-fenster'), 'utf8')).split('\n');
  assert.doesNotThrow(() => process.kill(Number(pid), 0));
  await first.close();
  assert.throws(() => process.kill(Number(pid), 0), { code: 'ESRCH' }, 'erst wenn Chrome beendet ist, liegt die Anmeldung sicher im Profil');

  const second = await open();
  const again = await second.context.newPage();
  await again.goto(url);
  assert.equal(await again.locator('h1').innerText(), 'Angemeldet');
  await second.close();

  if (process.platform !== 'win32') assert.equal((await stat(settings.profileDir)).mode & 0o777, 0o700);
});

test('ein Profilordner, den es schon gibt, und die Adresse des Fensters gehören danach nur dem Nutzer', { skip: process.platform === 'win32' }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), profileDir = join(dir, 'profil');
  await mkdir(profileDir, { mode: 0o755 });
  const browser = await openBrowser({ visible: false, profileDir });
  t.after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const mode = async (path: string) => (await stat(path)).mode & 0o777;
  assert.deepEqual([await mode(profileDir), await mode(join(profileDir, 'belegritter-fenster'))], [0o700, 0o600]);
});

test('findet Chrome vor Edge, auf jedem System', () => {
  const windows = browserPaths('win32', { PROGRAMFILES: 'C:\\Programme', LOCALAPPDATA: 'C:\\Nutzer' });
  assert.equal(windows.length, 4);
  assert.match(windows[0]!, /Programme.*chrome\.exe$/);
  assert.match(windows.at(-1)!, /Nutzer.*msedge\.exe$/);
  assert.match(browserPaths('darwin')[0]!, /Google Chrome$/);
  assert.match(browserPaths('linux')[0]!, /google-chrome$/);
});
