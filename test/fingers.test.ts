import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { checkLostTap, lastTap, loadedPage } from './fixtures/fingers.ts';
import { openTestBrowser } from './fixtures/testBrowser.ts';

const at = (...events: string[]) => events.map((event) => `2.8 s ${event} bei 100,270 auf Handy koppeln`);

test('ein Fingertipp ohne Wirkung ist nur in Ordnung, wenn Safari ihn abgebrochen hat', () => {
  checkLostTap(['0.9 s pageshow', ...at('pointerdown', 'pointercancel')]);
  assert.throws(() => { checkLostTap(at('pointerdown', 'pointerup', 'click')); }, /App tat nichts/);
  assert.throws(() => { checkLostTap(at('pointerdown', 'pointercancel', 'pointerdown', 'pointerup', 'click')); }, /App tat nichts/);
  assert.throws(() => { checkLostTap(['0.9 s pageshow']); }, /Angekommen: nichts/);
  assert.throws(() => { checkLostTap(at('pointerdown')); }, /Angekommen: pointerdown/);
});

test('fertig geladen ist nur die Seite, die gerade offen ist', () => {
  const old = ['0.0 s Seite beginnt [aaaaa]', '2.3 s pageshow [aaaaa]', '21.2 s hashchange [aaaaa]'];
  assert.equal(loadedPage(old), 'aaaaa');
  assert.equal(loadedPage([...old, '22.8 s pagehide [aaaaa]']), undefined);
  const fresh = [...old, '22.8 s pagehide [aaaaa]', '0.0 s Seite beginnt [bbbbb]'];
  assert.equal(loadedPage(fresh), undefined, 'das pageshow der alten Seite zählt nicht');
  assert.equal(loadedPage([...fresh, '2.4 s pageshow [bbbbb]']), 'bbbbb');
  assert.equal(loadedPage([]), undefined);
});

test('der Abstand zwischen Laden und Fingertipp, auch wenn der Finger schneller war', () => {
  const start = ['0.0 s Seite beginnt [bbbbb]'], down = (at: string) => `${at} s pointerdown bei 100,294 auf Handy koppeln [bbbbb]`;
  assert.deepEqual(lastTap([...start, '0.4 s pageshow [bbbbb]', down('2.0')]), { page: 'bbbbb', afterLoading: 1.6 });
  assert.deepEqual(lastTap([...start, down('2.1'), '2.4 s pageshow [bbbbb]']), { page: 'bbbbb', afterLoading: -0.3 });
  assert.deepEqual(lastTap([...start, down('2.1')]), { page: 'bbbbb', afterLoading: undefined });
  assert.equal(lastTap(start), undefined);
});

test('die Mitschrift zeigt, ob die Seite selbst den Fingertipp verschluckt hat', async (t) => {
  const browser = await openTestBrowser();
  t.after(() => browser.close());
  const script = await readFile(new URL('./fixtures/finger.js', import.meta.url), 'utf8');
  /** Tippt auf einer kleinen Seite auf den Knopf. `own` ist, was die Seite selbst mit der Berührung macht. */
  const tap = async (own: string): Promise<string[]> => {
    const page = await browser.context.newPage(), said: string[] = [], finger = await browser.context.newCDPSession(page);
    await finger.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await page.route('**/*', (route) => {
      if (!route.request().url().endsWith('/finger')) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<script>${script}</script><button data-testid="pair-accept">Handy koppeln</button><script>const knopf = document.querySelector('button'); ${own}</script>` });
      said.push(route.request().postData()!);
      return route.fulfill({ body: '' });
    });
    await page.goto('http://seite.test/');
    const box = (await page.getByTestId('pair-accept').boundingBox())!;
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    while (!said.some((line) => line.includes('läuft noch 0.5 s'))) await page.waitForEvent('request', { timeout: 5000 }).catch((error: unknown) => { throw new Error(`Angekommen:\n${said.join('\n')}`, { cause: error }); });
    await page.close();
    return said;
  };
  const has = (said: string[], what: RegExp) => { assert.ok(said.some((line) => what.test(line)), `Es fehlt ${what} in:\n${said.join('\n')}`); };

  const calm = await tap('');
  assert.ok(loadedPage(calm)); assert.equal(lastTap(calm)?.page, loadedPage(calm));
  has(calm, / click bei /); has(calm, /touchend auf Handy koppeln, \d+ ms nach pointerdown, defaultPrevented false/);
  has(calm, /Loslassen, .*dasselbe Element, das erste hängt noch/); has(calm, /nach pointerup, 0 Änderungen/);

  const held = await tap("knopf.addEventListener('touchend', (e) => e.preventDefault());");
  has(held, /touchend .*defaultPrevented true/);
  assert.throws(() => { checkLostTap(held); }, /ohne dass Safari ihn abbrach/);

  const redrawn = await tap("knopf.addEventListener('pointerdown', () => knopf.replaceWith(knopf.cloneNode(true)));");
  has(redrawn, /das erste ist nicht mehr im Dokument/); has(redrawn, /Änderung \d+ ms nach pointerdown: childList an BODY, 1 dazu, 1 weg/);
});
