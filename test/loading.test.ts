import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openBrowser } from '../src/browser.ts';
import { answered, hasRows } from '../src/lexware/loading.ts';

/** Eine Liste wie in Lexware: erst graue Flächen, nach `ms` die Zeilen oder nichts. Nebenbei fragt die Seite ohne Ende etwas ab. */
const list = (ms: number, rows: string) => `<h1>Liste</h1><div id="l"><span class="MuiSkeleton-root" style="display:block;width:50px;height:9px"></span></div><button><span role="progressbar" style="display:block;width:9px;height:9px"></span></button>
<script>setInterval(() => fetch('/immer'), 50); setTimeout(() => { l.innerHTML = '${rows}'; }, ${ms}); setTimeout(() => fetch('/gesucht'), 300);</script>`;

test('wartet auf Zeilen und auf eine bestimmte Auskunft, auch wenn die Seite ständig etwas abfragt', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-')), browser = await openBrowser({ visible: false, profileDir: dir });
  t.after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const page = browser.context.pages()[0]!;
  let html = '', status = 200;
  await page.route('**/*', (r) => (new URL(r.request().url()).pathname === '/' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.fulfill({ status, body: '' })));
  const show = async (ms: number, rows: string) => { html = list(ms, rows); await page.goto('https://app.example.com/'); return page.locator('[role=row]'); };

  assert.equal(await hasRows(await show(1500, '<p role="row">Zeile</p>'), 300), true, 'die Zeile kommt viel später als die Geduld für eine leere Liste');
  assert.equal(await hasRows(await show(800, ''), 300), false);
  await assert.rejects(hasRows(await show(60_000, ''), 200, 900), /noch nicht/, 'lädt es ewig, gilt die Liste nicht als leer');

  // Die Platzhalter gehen kurz vor dem Ende des Wartens weg, die Zeile kommt kurz danach.
  await show(60_000, '');
  await page.evaluate("setTimeout(() => { l.innerHTML = ''; }, 350); setTimeout(() => { l.innerHTML = '<p role=row>Zeile</p>'; }, 550)");
  assert.equal(await hasRows(page.locator('[role=row]'), 400), true, 'zwischen Platzhaltern und Zeilen gilt die Liste nicht als leer');

  const wanted = () => answered(page, (url) => url.pathname === '/gesucht', 3000);
  let answer = wanted();
  await show(0, '');
  await answer;
  status = 500;
  answer = wanted();
  await show(0, '');
  await assert.rejects(answer, /500/);
  await assert.rejects(answered(page, (url) => url.pathname === '/nie', 300));
});

test('keine neuen festen Pausen bei der Arbeit in Lexware und in fremden Portalen', async () => {
  // Eine Pause ist nur als Takt einer Schleife erlaubt, die einen Zustand prüft und eine Frist hat. Die Zahlen dürfen nur kleiner werden.
  const allowed: Record<string, number> = {
    'src/lexware/advisorExport.ts': 3, 'src/lexware/balances.ts': 1, 'src/lexware/bankSync.ts': 3, 'src/lexware/bookVoucher.ts': 1, 'src/lexware/bwa.ts': 1, 'src/lexware/changeDraft.ts': 1,
    'src/lexware/contacts.ts': 1, 'src/lexware/createKey.ts': 2, 'src/lexware/downPayment.ts': 2, 'src/lexware/prepareTransfer.ts': 1, 'src/lexware/publicApi.ts': 2, 'src/lexware/sendSales.ts': 1,
    'src/lexware/takings.ts': 1, 'src/lexware/transactions.ts': 12, 'src/portals/amazon.ts': 2,
  };
  const found: Record<string, number> = {};
  for (const folder of ['src/lexware', 'src/portals']) for (const name of await readdir(folder)) {
    const n = (await readFile(join(folder, name), 'utf8')).match(/\b(?:sleep|waitForTimeout|waitForLoadState)\(|networkidle/g)?.length ?? 0;
    if (n > 0) found[`${folder}/${name}`] = n;
  }
  assert.deepEqual(found, allowed);
});
