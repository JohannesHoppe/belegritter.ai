import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { zipNames } from '../src/documents/zip.ts';
import { exportMonth } from '../src/flow/exportMonth.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { full, FullLogbook, pending } from './fixtures/watchedLogbook.ts';

/** Eine ZIP-Datei mit leeren Einträgen, nur das Nötigste. */
function zip(names: string[]): Buffer {
  const local: Buffer[] = [], central: Buffer[] = [];
  let at = 0;
  for (const name of names) {
    const text = Buffer.from(name), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(text.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(text.length, 28); entry.writeUInt32LE(at, 42);
    local.push(head, text); central.push(entry, text);
    at += 30 + text.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...local, directory, end]);
}

interface Fake { files: string[]; clicks: number; loads: number; /** So oft lädt die Seite nach dem Klick noch, bevor die Datei da ist. */ slow: number; tab?: boolean; question?: boolean; never?: boolean; /** Der Export scheitert mit diesem Grund. */ broken?: string; /** Viele Belege verteilt Lexware auf zwei Dateien. */ two?: boolean; /** In diesem Monat gibt es keine Belege. */ none?: boolean; /** Ein Export desselben Monats, der früher schon gescheitert ist. Der neue steht erst nach dem zweiten Laden da. */ earlier?: string }
let browser: OpenBrowser, dir: string, page: Page, fake: Fake, started: string | undefined, watched: Logbook, pendingAtClick: number[];
const cards = () => {
  const card = (range: string, link: string) => `<div class="card"><div class="card-body"><strong> Belegbilder mit Buchungsvorschlag </strong><div> Daten vom ${range} </div>${link}<div>Exportiert am 24.12.2026</div></div></div>`;
  const ready = started !== undefined && !fake.never && fake.loads >= fake.slow;
  return (fake.earlier ? card('01.12.25 bis 31.12.25', `<span class="text-danger"><span>${fake.earlier}</span></span>`) : '') + (started && !fake.none && !(fake.earlier && fake.loads < 2) ? card(started, !ready ? 'Export läuft ...' : fake.broken ? `<span class="text-danger"><span>${fake.broken}</span></span>` : '<a target="_blank" href="/datei/neu"> DATEV-Export.zip </a>' + (fake.two ? '<a target="_blank" href="/datei/zwei"> (2/2) DATEV-Export.zip </a>' : '')) : '') + card('01.12.25 bis 31.12.25', '<a target="_blank" href="/datei/alt"> DATEV-Export.zip </a>');
};
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: join(dir, 'profil') });
  await browser.context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/los') { fake.clicks++; pendingAtClick.push(pending(watched)); fake.loads = 0; started = url.searchParams.get('zeitraum')!; return route.fulfill({ body: '' }); }
    if (url.pathname.startsWith('/datei/')) return route.fulfill({ contentType: 'application/zip', headers: { 'Content-Disposition': 'attachment; filename="DATEV-Export_2025-12.zip"' }, body: zip(url.pathname === '/datei/neu' ? fake.files : url.pathname === '/datei/zwei' ? ['document.xml', 'c.xml'] : ['alt.xml']) });
    if (/file-exports-for-common-list$|export-engine\/v100\/jobs$/.test(url.pathname)) return route.fulfill({ json: [] });
    fake.loads++;
    // Nachgebaut: gleiche Merkmale wie in Lexware, erfundene Daten. Keine Anfrage verlässt den Rechner.
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<h1>Export</h1>${fake.tab ? '<a>Datenübertragung an Steuerkanzlei</a>' : ''}<input type="radio" name="z" id="selectionModeQuick" onchange="field.hidden = false"><label for="selectionModeQuick">Vordefiniert</label><input type="radio" name="z" checked><input type="text" readonly hidden value="November 2026"><div id="k"></div>
<input type="radio" name="e" id="exportCsvFilesDatev" checked><input type="radio" name="e" id="exportDocImages"><label for="exportDocImages">Belegbilder</label><button id="los">Export starten</button><div id="d"></div>${cards()}
<script>fetch('/dataexport/dataexport-rest/job/v100/file-exports-for-common-list'); fetch('/grld-rest/export-engine/v100/jobs'); const names = ['Jan.','Feb.','März','Apr.','Mai','Juni','Juli','Aug.','Sep.','Okt.','Nov.','Dez.'], long = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember']; let year = 2026, month = 10; const field = document.querySelector('[readonly]');
const draw = () => { k.innerHTML = '<div id="calendar-dropdown"><a href="#" onclick="year--;draw()"><i class="bi-caret-left-fill">‹</i></a><span class="yearDisplay">' + year + '</span><a href="#" onclick="year++;draw()"><i class="bi-caret-right-fill">›</i></a>' + names.map((n, i) => '<a href="#" onclick="month=' + i + ';pick()"> ' + n + ' </a>').join('') + '</div>'; };
const pick = () => { field.value = long[month] + ' ' + year; k.innerHTML = ''; }; field.onclick = draw;
los.onclick = () => { if (!exportDocImages.checked) return; ${fake.question ? 'd.innerHTML = \'<div role="dialog">Jetzt festschreiben?<button>Ja</button></div>\'; return;' : ''} const m = String(month + 1).padStart(2, '0'), y = String(year).slice(2), last = new Date(year, month + 1, 0).getDate(); fetch('/los?zeitraum=' + encodeURIComponent('01.' + m + '.' + y + ' bis ' + last + '.' + m + '.' + y))${fake.none ? ".then(() => { d.textContent = 'Der ausgewählte Zeitraum enthält keine Belege'; })" : ''}; };</script>` });
  });
  page = browser.context.pages()[0]!;
});
beforeEach(() => { started = undefined; pendingAtClick = []; fake = { files: ['document.xml', 'a.xml', 'a.pdf', 'b.xml', 'b.pdf'], clicks: 0, loads: 0, slow: 2 }; });
after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });

const go = (logbook: Logbook, expected = 2, waitMs = 20_000, mayContinue = () => {}) => exportMonth(page, watched = logbook, { mayContinue, month: '2025-12', expected, folder: join(dir, 'steuerberater'), trigger: { kind: 'user', device: 'desktop' }, waitMs, pauseMs: 100, settleMs: 100 });

test('wählt den Monat im Vorjahr, wartet auf die neue Datei und zählt die Belege darin', async () => {
  const logbook = new Logbook(':memory:');
  const result = await go(logbook);
  assert.deepEqual([result.count, result.expected, result.files.map((f) => basename(f)), fake.clicks, started], [2, 2, ['DATEV-Export_2025-12.zip'], 1, '01.12.25 bis 31.12.25']);
  assert.deepEqual(pendingAtClick, [1], 'die Absicht steht im Logbuch, bevor er klickt');
  assert.match(showEntry(logbook.exports()[0]!), /Dezember 2025 für die Steuerkanzlei\n {2}exportiert\n {2}heruntergeladen/);
  started = undefined;
  // Fehlt etwas, steht es im Logbuch. Die erste Datei bleibt unberührt.
  assert.notDeepEqual((await go(logbook, 3)).files, result.files);
  assert.equal(logbook.exports()[1]!.detail, '2 statt 3 Belege in der Datei.');
  assert.equal((await readdir(join(dir, 'steuerberater'))).length, 2);
  logbook.close();
});

test('mehrere Dateien holt er alle, und einen gescheiterten Export nennt er beim Namen', async () => {
  const logbook = new Logbook(':memory:');
  fake.two = true;
  const { count, files } = await go(logbook, 3);
  assert.deepEqual([count, files.length], [3, 2]);
  assert.equal(logbook.exports()[0]!.detail ?? '', '');
  started = undefined;
  fake.broken = 'Export fehlgeschlagen.';
  await assert.rejects(go(logbook), /nicht geschafft: Export fehlgeschlagen/);
  assert.equal(logbook.exports()[1]!.outcome, 'unclear');
  logbook.close();
});

test('ist eine Kanzlei verbunden, drückt er den Knopf nicht', async () => {
  fake.tab = true;
  const logbook = new Logbook(':memory:');
  await assert.rejects(go(logbook), /verbunden/);
  assert.deepEqual([fake.clicks, logbook.list().length], [0, 0]);
  logbook.close();
});

test('fragt Lexware etwas nach oder kommt keine Datei, hält er an und sagt es', async () => {
  const logbook = new Logbook(':memory:');
  fake.question = true;
  await assert.rejects(go(logbook), /nichts bestätigt/);
  fake.question = false;
  fake.never = true;
  await assert.rejects(go(logbook, 2, 300), /noch nicht fertig/);
  assert.deepEqual([fake.clicks, logbook.exports().map((e) => e.outcome)], [1, ['unclear', 'unclear']]);
  logbook.close();
});

test('ein Stopp vor dem Start und ein Logbuch, das nichts annimmt: Er drückt den Knopf nicht', async () => {
  const logbook = new Logbook(':memory:');
  await assert.rejects(go(logbook, 2, 20_000, () => { throw new Error('Angehalten.'); }), /Angehalten/);
  assert.deepEqual([fake.clicks, logbook.list()], [0, []]);
  logbook.close();
  const none = new FullLogbook();
  await assert.rejects(go(none), full);
  assert.equal(fake.clicks, 0);
  none.close();
});

test('gibt es in dem Monat keine Belege, sagt er genau das', async () => {
  const logbook = new Logbook(':memory:');
  fake.none = true;
  await assert.rejects(go(logbook, 2, 1000), /findet in diesem Monat keine Belege/);
  assert.equal(logbook.list()[0]!.outcome, 'failed', 'das Ergebnis steht fest');
  logbook.close();
});

test('ein früher gescheiterter Export desselben Monats zählt nicht als neuer', async () => {
  const logbook = new Logbook(':memory:');
  fake.earlier = 'Export fehlgeschlagen.';
  fake.slow = 3;
  assert.equal((await go(logbook)).count, 2);
  logbook.close();
});

test('eine abgebrochene ZIP-Datei gilt nicht als vollständig', () => {
  const whole = zip(['a.xml', 'Übersicht.csv']);
  assert.deepEqual(zipNames(whole), ['a.xml', 'Übersicht.csv']);
  assert.throws(() => zipNames(whole.subarray(0, whole.length - 30)), /unvollständig/);
});
