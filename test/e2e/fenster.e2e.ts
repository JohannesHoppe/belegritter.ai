/** Die Prüfungen aus `test/browser.test.ts` mit dem Lexware-Bereich, den die Anwendung selbst mitbringt, und was nur es dort gibt: Platz, Klicks des Nutzers, weitere Seiten. */
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openBrowser } from '../../src/browser.ts';
import { inShell } from '../fixtures/inShell.ts';
import { removeFolder } from '../fixtures/removeFolder.ts';
import { until } from '../fixtures/until.ts';

process.env['BELEGRITTER_IN_HUELLE'] = '1';
const shell = await inShell();
await import('../browser.test.ts');

test('im schmalen Bereich erscheint Lexware verkleinert, ein Klick des Nutzers hält an, und ein PDF liegt darüber', { timeout: 60_000 }, async (t) => {
  const server = createServer((_, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<title>Lexware</title><style>button,a{position:absolute;top:100px;width:200px;height:60px}</style><button style="left:720px" onclick="document.title+=\'x\'">Speichern</button><a target="_blank" style="left:100px">PDF</a><script>document.querySelector("a").href = URL.createObjectURL(new Blob(["<title>Rechnung</title>"], { type: "text/html" }))</script>'); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo, dir = await mkdtemp(join(tmpdir(), 'belegritter-')), browser = await openBrowser({ visible: true, profileDir: join(dir, 'profil') });
  t.after(async () => { server.close(); await browser.close(); await removeFolder(dir); });
  const page = await browser.front();
  shell.place({ x: 800, y: 100, width: 640, height: 700 });
  await page.goto(`http://127.0.0.1:${port}/`);
  await until(async () => Math.abs(await page.evaluate(() => innerWidth) - 1024) < 20);
  const press = () => page.getByRole('button').click({ timeout: 5000 }), user = () => { shell.click(500, 65); };
  await press();
  assert.equal(await page.title(), 'Lexwarex');
  user();
  await until(async () => await page.title() === 'Lexwarexx');
  assert.equal(shell.news.some((n) => 'touched' in n), false);

  shell.lock(true);
  user();
  await until(() => shell.news.some((n) => 'touched' in n));
  await press();
  assert.equal(await page.title(), 'Lexwarexxx', 'nur sein eigener Klick kam an');
  assert.equal(shell.news.filter((n) => 'touched' in n).length, 1, 'der eigene Klick hält ihn nicht an');
  shell.lock(false);

  shell.place(null);
  await press();
  assert.equal(await page.title(), 'Lexwarexxxx', 'auch ohne Platz arbeitet er weiter');

  await page.getByRole('link').click();
  await until(() => shell.shown()?.extra === true && shell.shown()?.title === 'Rechnung');
  assert.equal(shell.shown()?.host, `127.0.0.1:${port}`);
  shell.closeExtra();
  await until(() => shell.shown()?.extra === false);

  await browser.leave();
  assert.equal(shell.shown()?.host, `127.0.0.1:${port}`, 'nach dem Trennen bleibt die Seite stehen');
  const again = await openBrowser({ visible: true, profileDir: join(dir, 'profil') });
  t.after(() => again.close());
  assert.deepEqual([again.found, await (await again.front()).title()], [true, 'Lexwarexxxx']);
  await again.close();
  assert.equal(shell.shown(), null);
});

for (const visible of [true, false]) test(`öffnet ein Link eine neue Seite, aus der nur eine Datei kommt, gehört der Download zu Lexware, und die leere Seite verschwindet (${visible ? 'vor dem Nutzer' : 'nebenher'})`, { timeout: 60_000 }, async (t) => {
  const server = createServer((_, res) => { res.setHeader('content-type', 'text/html'); res.end('<a target="_blank">Export</a><script>document.querySelector("a").href = URL.createObjectURL(new Blob(["Umsatz;Betrag"], { type: "application/zip" }))</script>'); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), browser = await openBrowser({ visible, profileDir: join(dir, 'profil') });
  t.after(async () => { server.close(); await browser.close(); await removeFolder(dir); });
  // Lexware war hier noch nie zu sehen. Auch dann kommen seine Klicks an.
  shell.place(null);
  const page = visible ? await browser.front() : browser.context.pages()[0]!;
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  for (let round = 0; round < 2; round++) {
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.getByRole('link').click()]);
    assert.equal(await readFile(await download.path(), 'utf8'), 'Umsatz;Betrag');
    await until(() => !shell.shown()?.extra && browser.context.pages().length === 1);
  }
});

test('was nur zur Übung offen war, hinterlässt keinen Ordner und keine Anmeldung', { timeout: 60_000 }, async (t) => {
  const server = createServer((_, res) => { res.setHeader('set-cookie', 'sitzung=erfunden'); res.end('da'); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), browser = await openBrowser({ visible: true, profileDir: join(dir, 'profil'), fleeting: true });
  t.after(async () => { server.close(); await browser.close(); await removeFolder(dir); });
  await (await browser.front()).goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  await browser.close();
  assert.deepEqual(await readdir(join(dir, 'profil')), []);
});

test('beim Beenden geht Lexware mit dem Fenster zu, ohne Fehler, auch mit offenen Eingaben', { timeout: 60_000 }, async (t) => {
  const own = await inShell(), dir = await mkdtemp(join(tmpdir(), 'belegritter-')), browser = await openBrowser({ visible: true, profileDir: join(dir, 'profil') });
  t.after(async () => { await browser.close(); await removeFolder(dir); });
  own.place({ x: 0, y: 0, width: 800, height: 700 });
  const page = await browser.front();
  await page.setContent('<input><script>onbeforeunload = () => "offen"</script>');
  await page.getByRole('textbox').fill('halb fertig');
  assert.equal(await own.quit(), 0);
});

test('nach einem Neustart ist er bei Lexware noch angemeldet, und die Anmeldung liegt verschlüsselt da', { timeout: 60_000 }, async (t) => {
  const server = createServer((req, res) => { if (req.url === '/anmelden') res.setHeader('set-cookie', 'kurz=erfunden; HttpOnly; SameSite=Lax'); res.end(req.headers.cookie ?? 'abgemeldet'); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, dir = await mkdtemp(join(tmpdir(), 'belegritter-')), home = await mkdtemp(join(tmpdir(), 'belegritter-huelle-')), profileDir = join(dir, 'profil');
  t.after(async () => { server.close(); await removeFolder(dir); await removeFolder(home); });
  const visit = async (path: string) => {
    const own = await inShell(false, home), browser = await openBrowser({ visible: false, profileDir }), page = await browser.context.newPage();
    await page.goto(url + path);
    const shown = await page.locator('body').innerText();
    await browser.close();
    assert.equal(await own.quit(), 0);
    return shown;
  };
  assert.equal(await visit('/anmelden'), 'abgemeldet');
  // Ohne Schlüsselspeicher, wie auf manchen Linux-Rechnern, schützt sie allein das Verzeichnis.
  if (process.platform !== 'linux') assert.ok(!(await readFile(join(profileDir, 'fenster', 'anmeldung.json'), 'utf8')).includes('erfunden'));
  assert.equal(await visit('/'), 'kurz=erfunden');
});

test('einen Anschluss, den andere Programme benutzen könnten, gibt es nicht', async () => {
  const root = join(import.meta.dirname, '..', '..', 'desktop');
  for (const file of await readdir(root)) if (/\.(ts|cjs)$/.test(file)) assert.doesNotMatch(await readFile(join(root, file), 'utf8'), /remote-debugging/, file);
});
