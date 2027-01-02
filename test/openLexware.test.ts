import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright-core';
import { leavePage, NotSignedIn, openLexware, readCash } from '../src/lexware/transactions.ts';
import { openTestBrowser } from './fixtures/testBrowser.ts';

/** Wie ein Captcha bei Lexware aussieht, hat noch niemand gesehen. Nachgestellt ist nur, dass die Seite außer dem Rahmen eines bekannten Anbieters nichts zeigt. */
const frame = (style = '') => `<iframe src="https://captcha.beispiel.invalid/frage" style="width:300px;height:80px;${style}"></iframe>`;

test('lädt sich die Seite gerade selbst neu, verlässt er sie beim nächsten Versuch', async () => {
  const leave = async (...errors: string[]) => { let calls = 0; await leavePage({ goto: async () => { const error = errors[calls++]; if (error) throw new Error(error); } } as unknown as Page); return calls; };
  assert.equal(await leave('page.goto: Navigation to "about:blank" is interrupted by another navigation to "https://app.beispiel.invalid/"', 'page.goto: net::ERR_ABORTED'), 3);
  await assert.rejects(leave('Target page, context or browser has been closed'), /closed/);
  await assert.rejects(leave(...Array.from({ length: 9 }, () => 'net::ERR_ABORTED')), /ABORTED/, 'endlos versucht er es nicht');
});

test('ohne eröffnetes Kassenbuch sagt er das und drückt den Knopf zum Eröffnen nicht', async (t) => {
  const browser = await openTestBrowser();
  t.after(() => browser.close());
  let pressed = false;
  await browser.context.route('**/*', (route) => {
    pressed ||= route.request().url().endsWith('/eroeffnen');
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><h1>Kassenbuch</h1><button onclick="fetch(\'/eroeffnen\')">Jetzt Kassenbuch eröffnen</button>' });
  });
  await assert.rejects(readCash(await browser.context.newPage()), /noch kein Kassenbuch eröffnet.*privat bezahlt/);
  assert.equal(pressed, false);
});

test('Captcha: Er hält an und bittet den Nutzer, statt etwas zu drücken; unsichtbar auf einer gewöhnlichen Seite stört es nicht', async (t) => {
  const browser = await openTestBrowser();
  t.after(() => browser.close());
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
