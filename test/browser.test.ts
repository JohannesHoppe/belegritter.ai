import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openBrowser } from '../src/browser.ts';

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
    const context = await openBrowser(settings);
    // Läuft auch, wenn eine Prüfung fehlschlägt. Ein offener Browser hielte sonst den ganzen Testlauf fest.
    t.after(() => context.close());
    return context;
  };

  const first = await open();
  const page = await first.newPage();
  await page.goto(url);
  assert.equal(await page.locator('h1').innerText(), 'Abgemeldet');
  await page.goto(`${url}/anmelden`);
  await first.close();

  const second = await open();
  const again = await second.newPage();
  await again.goto(url);
  assert.equal(await again.locator('h1').innerText(), 'Angemeldet');
  await second.close();

  if (process.platform !== 'win32') assert.equal((await stat(settings.profileDir)).mode & 0o777, 0o700);
});
