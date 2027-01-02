/** Belege aus dem Ordner ins Testkonto. Legt je Lauf fünf Belege an. */
import assert from 'node:assert/strict';
import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { bringIn, doneFolder, resolveUploads } from '../../src/flow/inbox.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { photograph } from '../../testdaten/scans.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { removeFolder } from '../fixtures/removeFolder.ts';

const run = String(Date.now()).slice(-7);
let api: PublicApi, folder: string;
const files = new Map<string, Uint8Array>();
before(async () => {
  api = await openTestAccount();
  folder = await mkdtemp(join(tmpdir(), 'belegritter-'));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 600, height: 800 } });
    // Jede Datei ist ein eigener Beleg, sonst gälte die zweite als Kopie.
    const show = (kind: string) => page.setContent(`<h1>Ordnerladen ${run}</h1><p>Rechnung ${kind}-${run} vom 01.12.2026</p><p>Büromaterial 11,90 EUR inkl. 19 % USt.</p>`);
    await show('PDF'); files.set('a.pdf', await page.pdf());
    await show('JPG'); files.set('b.jpg', await photograph(page, 'jpeg'));
    await show('PNG'); files.set('c.png', await photograph(page, 'png'));
    await show('ABBRUCH'); files.set('d.pdf', await page.pdf());
    await show('ABBRUCH-BILD'); files.set('e.jpg', await photograph(page, 'jpeg'));
  } finally { await browser.close(); }
});
after(() => removeFolder(folder));

test('PDF, JPG und PNG kommen an, und eine Kopie wird nicht noch einmal hochgeladen', async () => {
  const logbook = new Logbook(':memory:');
  const names = ['a.pdf', 'b.jpg', 'c.png'];
  for (const name of names) await writeFile(join(folder, name), files.get(name)!);
  const ids: string[] = [];
  const watched = { upload: async (...file: Parameters<PublicApi['upload']>) => { const sent = await api.upload(...file); ids.push(sent.voucherId); return sent; } };
  assert.deepEqual((await bringIn({ folder, api: watched, logbook })).map((r) => r.did), ['uploaded', 'uploaded', 'uploaded']);
  assert.deepEqual((await readdir(join(folder, doneFolder))).sort(), names);
  for (const id of ids) assert.equal((await api.get<{ files: string[] }>(`/vouchers/${id}`)).files.length, 1);
  await writeFile(join(folder, 'kopie.pdf'), files.get('a.pdf')!);
  assert.deepEqual((await bringIn({ folder, api: watched, logbook })).map((r) => r.did), ['known']);
  assert.equal(ids.length, 3);
});

test('bricht die Verbindung nach dem Hochladen ab, findet Belegritter ein PDF wieder und fragt bei einem Bild', async () => {
  const logbook = new Logbook(':memory:');
  for (const name of ['d.pdf', 'e.jpg']) await writeFile(join(folder, name), files.get(name)!);
  const broken = { upload: async (...file: Parameters<PublicApi['upload']>): Promise<never> => { await api.upload(...file); throw new TypeError('fetch failed'); } };
  assert.deepEqual((await bringIn({ folder, api: broken, logbook })).map((r) => r.did), ['unclear', 'unclear']);
  const open = () => logbook.unresolvedUploads().map((u) => u.file);
  // Die Belegliste hinkt nach.
  for (const deadline = Date.now() + 90_000; open().includes('d.pdf'); await sleep(5_000)) {
    assert.ok(Date.now() < deadline, 'Der Beleg taucht in der Belegliste nicht auf.');
    await resolveUploads({ folder, api, logbook });
  }
  // Auch lange danach behauptet er nicht, das Bild sei verloren.
  await resolveUploads({ folder, api, logbook }, () => new Date(Date.now() + 600_000));
  assert.deepEqual(open(), ['e.jpg']);
  assert.deepEqual((await bringIn({ folder, api, logbook })).map((r) => r.did), ['known', 'unclear']);
});
