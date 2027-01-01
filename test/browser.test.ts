import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { browserPaths, openBrowser } from '../src/browser.ts';
import type { Page } from 'playwright-core';
import { LexwareWindow } from '../src/server/lexwareWindow.ts';
import { Live } from '../src/server/live.ts';

/** `test/e2e/fenster.e2e.ts` führt dieselben Prüfungen mit dem Lexware-Bereich der Anwendung aus. Dort gibt es weder ein fremdes Programm noch einen Port. */
const inShell = process.env['BELEGRITTER_IN_HUELLE'] === '1', onlyChrome = { skip: inShell };

test('die Sitzung bleibt nach dem Schließen im eigenen Profil erhalten', async (t) => {
  const server = createServer((req, res) => {
    const loggedIn = /sitzung=erfunden/.test(req.headers.cookie ?? '') && (!inShell || /kurz=auch/.test(req.headers.cookie ?? ''));
    // In der Anwendung muss auch ein Cookie ohne Ablauf bleiben: Damit meldet Lexware an.
    if (req.url === '/anmelden') res.setHeader('set-cookie', ['sitzung=erfunden; Max-Age=3600; HttpOnly', 'kurz=auch; HttpOnly; SameSite=Lax']);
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
  assert.match(await page.evaluate(() => navigator.language), /^de\b/);

  await page.goto(`${url}/anmelden`);
  if (inShell) await first.close();
  else {
    const same = await openBrowser(settings);
    assert.equal(same.context.pages().length, first.context.pages().length, 'ein offenes Fenster wird weiterbenutzt');
    const [, pid] = (await readFile(join(settings.profileDir, 'belegritter-fenster'), 'utf8')).split('\n');
    assert.doesNotThrow(() => process.kill(Number(pid), 0));
    await first.close();
    assert.throws(() => process.kill(Number(pid), 0), { code: 'ESRCH' }, 'erst wenn Chrome beendet ist, liegt die Anmeldung sicher im Profil');
  }

  const second = await open();
  const again = await second.context.newPage();
  await again.goto(url);
  assert.equal(await again.locator('h1').innerText(), 'Angemeldet');
  await second.close();

  if (process.platform !== 'win32') assert.equal((await stat(settings.profileDir)).mode & 0o777, 0o700);
});

test('offene Eingaben halten ihn nicht auf, weder beim Weitergehen noch beim Schließen', { timeout: 60_000 }, async (t) => {
  const server = createServer((_, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<input><script>addEventListener("beforeunload", (e) => { e.preventDefault(); e.returnValue = "x"; });</script>'); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  const browser = await openBrowser({ visible: false, profileDir: join(dir, 'profil') });
  t.after(async () => {
    server.close();
    // Scheitert der Test, darf kein Fenster stehen bleiben, das sich nicht schließen lässt.
    for (const open of browser.context.pages()) await open.evaluate(() => { addEventListener('beforeunload', (e) => { e.stopImmediatePropagation(); }, true); }).catch(() => {});
    await browser.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  const page = browser.context.pages()[0]!;
  const type = async () => { await page.goto(url); await page.locator('input').click(); await page.keyboard.type('offen'); };
  await type();
  await page.goto('about:blank');
  await type();
  await browser.close();
  assert.equal(browser.context.pages().length, 0);
});

test('belegt ein anderes Programm den Port, bevor Chrome startet, findet er sein Fenster trotzdem', { ...onlyChrome, timeout: 60_000 }, async (t) => {
  const taken = createServer((_, res) => { res.end('{}'); });
  await new Promise<void>((resolve) => taken.listen(0, '127.0.0.1', resolve));
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  const browser = await openBrowser({ visible: false, profileDir: join(dir, 'profil') }, async () => (taken.address() as AddressInfo).port);
  t.after(async () => { await browser.close(); taken.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  assert.equal(await (await browser.context.newPage()).evaluate(() => 1 + 1), 2);
});

test('stürzt Chrome beim Start ab, versucht er es genau einmal neu, sonst sagt er gleich Bescheid', { skip: inShell || process.platform === 'win32' }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  const starts = async () => (await readFile(join(dir, 'starts'), 'utf8')).trim().split('\n').length, settings = { visible: false, profileDir: join(dir, 'profil') };
  for (const [end, expected] of [['kill -ABRT $$', 2], ['exit 0', 1]] as const) {
    await rm(join(dir, 'starts'), { force: true });
    await writeFile(join(dir, 'chrome'), `#!/bin/sh\necho x >> "${join(dir, 'starts')}"\n${end}\n`, { mode: 0o700 });
    await assert.rejects(openBrowser(settings, undefined, [join(dir, 'chrome')]), /ließ sich nicht öffnen/);
    assert.equal(await starts(), expected, end);
  }
  // Der zweite Start gelingt: Das nachgestellte Programm stürzt einmal ab und ist danach das echte Chrome.
  const real = browserPaths().find((p) => existsSync(p));
  assert.ok(real);
  await writeFile(join(dir, 'chrome'), `#!/bin/sh\nif [ ! -f "${join(dir, 'abgestuerzt')}" ]; then touch "${join(dir, 'abgestuerzt')}"; kill -ABRT $$; fi\nexec "${real}" "$@"\n`, { mode: 0o700 });
  const browser = await openBrowser(settings, undefined, [join(dir, 'chrome')]);
  t.after(() => browser.close());
  assert.equal(browser.found, false);
});

test('ein Profilordner, den es schon gibt, und die Adresse des Fensters gehören danach nur dem Nutzer', { skip: inShell || process.platform === 'win32' }, async (t) => {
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

test('Arbeit nebenher rührt den Tab des Nutzers nicht an, und ohne offenes Fenster entsteht keines', { timeout: 60_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), live = new Live();
  const window = new LexwareWindow({ visible: false, profileDir: join(dir, 'profil') }, live);
  t.after(async () => { await window.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const title = (page: Page) => page.evaluate(() => { document.title += 'x'; return document.title; });
  assert.equal(await window.aside(title), 'x');
  assert.equal(live.activity.browserOpen, false);
  const own = await window.page();
  await own.evaluate(() => { document.title = 'meins'; });
  assert.equal(await window.aside(title), 'x');
  await assert.rejects(window.aside(() => Promise.reject(new Error('ging nicht'))), /ging nicht/);
  assert.deepEqual([await own.title(), own.context().pages().length, own.isClosed()], ['meins', 1, false]);
});

test('ein Fenster, das noch offen ist, gehört dem Nutzer: Arbeit nebenher rührt es nicht an und lässt es offen', { ...onlyChrome, timeout: 60_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), settings = { visible: false, profileDir: join(dir, 'profil') };
  const theirs = await openBrowser(settings);
  t.after(async () => { await theirs.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const page = theirs.context.pages()[0]!;
  await page.evaluate(() => { document.title = 'meins'; });
  const window = new LexwareWindow(settings, new Live());
  assert.equal(await window.aside((p) => p.title()), '');
  assert.deepEqual([await page.title(), theirs.context.pages().length], ['meins', 1]);
});

test('ist das Fenster schon offen, arbeitet er in einem eigenen Tab und nicht in dem des Nutzers', { ...onlyChrome, timeout: 60_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), settings = { visible: false, profileDir: join(dir, 'profil') };
  const theirs = await openBrowser(settings);
  t.after(async () => { await theirs.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const page = theirs.context.pages()[0]!;
  await page.evaluate(() => { document.title = 'meins'; });
  const own = await new LexwareWindow(settings, new Live()).page();
  await own.evaluate(() => { document.title = 'seins'; });
  assert.deepEqual([await page.title(), theirs.context.pages().length], ['meins', 2]);
});
