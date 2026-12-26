import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openBrowser } from '../src/browser.ts';
import { NotSignedIn, openLexware, readCash } from '../src/lexware/transactions.ts';

/** Wie ein Captcha bei Lexware aussieht, hat noch niemand gesehen. Nachgestellt ist nur, dass die Seite außer dem Rahmen eines bekannten Anbieters nichts zeigt. */
const frame = (style = '') => `<iframe src="https://captcha.beispiel.invalid/frage" style="width:300px;height:80px;${style}"></iframe>`;

test('ohne eröffnetes Kassenbuch sagt er das und drückt den Knopf zum Eröffnen nicht', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), browser = await openBrowser({ visible: false, profileDir: dir });
  t.after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  let pressed = false;
  await browser.context.route('**/*', (route) => {
    pressed ||= route.request().url().endsWith('/eroeffnen');
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><h1>Kassenbuch</h1><button onclick="fetch(\'/eroeffnen\')">Jetzt Kassenbuch eröffnen</button>' });
  });
  await assert.rejects(readCash(await browser.context.newPage()), /noch kein Kassenbuch eröffnet.*privat bezahlt/);
  assert.equal(pressed, false);
});

test('Captcha: Er hält an und bittet den Nutzer, statt etwas zu drücken; unsichtbar auf einer gewöhnlichen Seite stört es nicht', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), browser = await openBrowser({ visible: false, profileDir: dir });
  t.after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const pages: Record<string, string> = { '/captcha': frame(), '/gewoehnlich': `<h1>Umsätze</h1>${frame('display:none')}`, '/fremd': `<p>Wartung</p>${frame('display:none')}` };
  const asked: string[] = [];
  await browser.context.route('**/*', (route) => {
    const { hostname, pathname } = new URL(route.request().url());
    if (hostname.startsWith('captcha.')) return route.fulfill({ contentType: 'text/html', body: '<button onclick="fetch(\'/gedrueckt\')">Ich bin ein Mensch</button>' });
    // Der Browser ruft im Hintergrund auch Eigenes ab, das zählt nicht.
    if (/(^|\.)lex(ware|office)\.de$/.test(hostname)) asked.push(pathname);
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html>${pages[pathname] ?? ''}` });
  });
  const open = async (path: string) => openLexware(await browser.context.newPage(), path);
  await Promise.all([
    assert.rejects(open('/captcha'), (error: Error) => error instanceof NotSignedIn && /ob du ein Mensch bist/.test(error.message)),
    assert.rejects(open('/fremd'), /sieht anders aus als erwartet/),
    open('/gewoehnlich'),
  ]);
  assert.deepEqual(asked.filter((p) => p !== '/favicon.ico').sort(), ['/captcha', '/fremd', '/gewoehnlich'], 'jede Seite einmal, kein weiterer Versuch');
});
