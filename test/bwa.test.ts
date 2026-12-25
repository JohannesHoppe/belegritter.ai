import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { openBrowser } from '../src/browser.ts';
import { readDocument } from '../src/documents/readDocument.ts';
import { saveBwa } from '../src/flow/saveBwa.ts';
import { bwaPeriod } from '../src/lexware/bwa.ts';
import { textPdf } from '../src/documents/textPdf.ts';

/** Die Seite wie in Lexware: Der Kalender bleibt nach der Wahl offen oder schließt sich (`closes`), und das PDF öffnet sich in einem neuen Tab. Es liegt als Blob bereit, denn eine Adresse zum Speichern ginge an der Umleitung vorbei ins Netz. */
const pageHtml = (closes = false) => `<!doctype html><meta charset="utf-8"><h1>Betriebswirtschaftliche Auswertung</h1><input placeholder="Zeitraum wählen" readonly value="Dezember 2026"><button aria-label="PDF herunterladen">Download</button><div id="c"></div><script>
let year = 2026, query = ''; const input = document.querySelector('input'), months = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const draw = () => { c.innerHTML = '<div role="presentation" style="position:fixed;inset:0"><div role="button">' + year + '</div><button aria-label="Vorheriges Jahr">‹</button><button aria-label="Nächstes Jahr">›</button><p></p></div>';
  c.querySelector('[aria-label^=Vor]').onclick = () => { year--; draw(); }; c.querySelector('[aria-label^=N]').onclick = () => { year++; draw(); };
  for (const [i, n] of ['Q1','Q2','Q3','Q4','Jan','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez'].entries()) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { ${closes ? "c.innerHTML = '';" : ''} setTimeout(() => { input.value = i < 4 ? (i + 1) + '. Quartal ' + year : months[i - 4] + ' ' + year; }, 300); }; c.querySelector('p').append(b); } };
input.onclick = draw; document.onkeydown = (e) => { if (e.key === 'Escape') c.innerHTML = ''; };
document.querySelector('[aria-label^=PDF]').onclick = () => fetch('/druck?zeit=' + encodeURIComponent(input.value)).then((r) => r.blob()).then((b) => window.open(URL.createObjectURL(b)));
</script>`;

test('BWA: Zeitraum wählen, als Datei speichern und nachlesen, ob sie stimmt', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  const browser = await openBrowser({ visible: false, profileDir: join(dir, 'profil') });
  t.after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  let wrong = false, body = pageHtml();
  await browser.context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/druck') return route.fulfill({ contentType: 'text/html', body });
    const label = wrong ? 'Mai 2020' : url.searchParams.get('zeit')!;
    return route.fulfill({ contentType: 'application/pdf', body: Buffer.from(textPdf([`Basis-BWA | ${label}`, 'Summe der Betriebsausgaben 1.239,90 € - - 1.239,90 €', 'Vorläufiges betriebliches Ergebnis -1.239,90 € - -'])) });
  });
  const page = browser.context.pages()[0]!, folder = join(dir, 'auswertungen');
  const save = (from: string, to: string) => saveBwa(page, bwaPeriod({ from, to })!, { folder, readFile: (file) => readDocument(file, 'ohne-modelle') });
  const quarter = await save('2025-07', '2025-09');
  assert.equal(quarter.label, '3. Quartal 2025');
  assert.deepEqual(quarter.sums, ['Summe der Betriebsausgaben: 1.239,90 €', 'Vorläufiges betriebliches Ergebnis: -1.239,90 €']);
  assert.equal(basename(quarter.file).endsWith('.pdf'), true);
  assert.equal((await save('2026-11', '2026-11')).label, 'November 2026');
  assert.equal(browser.context.pages().length, 1);
  assert.equal((await readdir(folder)).length, 2);
  await assert.rejects(save('2021-12', '2021-12'), /erst ab 2022/);
  body = pageHtml(true);
  assert.equal((await save('2026-10', '2026-10')).label, 'Oktober 2026', 'auch wenn sich der Kalender nach der Wahl selbst schließt');
  wrong = true;
  await assert.rejects(save('2026-11', '2026-11'), /andere Auswertung/);
  assert.equal((await readdir(folder)).length, 3);
  // Vor der ersten BWA steht statt des Zeitraums die Einrichtung da. Die füllt der Nutzer selbst aus.
  body = '<!doctype html><meta charset="utf-8"><h1>Auswertungen</h1><h2>Betriebswirtschaftliche Auswertung (BWA) einrichten</h2><button>Weiter</button>';
  await assert.rejects(save('2026-11', '2026-11'), /Richte sie dort bitte einmal selbst ein/);
});

test('BWA: nur Zeiträume, die Lexware kennt', () => {
  assert.deepEqual(bwaPeriod({ from: '2026-01', to: '2026-03' }), { label: '1. Quartal 2026', year: 2026, pick: 'Q1' });
  assert.deepEqual(bwaPeriod({ from: '2026-01', to: '2026-12' }), { label: 'Dezember 2026', year: 2026, pick: 'Dez' });
  assert.deepEqual(bwaPeriod({ from: '2026-03', to: '2026-03' })?.pick, 'Mär');
  assert.equal(bwaPeriod({ from: '2026-02', to: '2026-04' }), undefined);
  assert.equal(bwaPeriod({ from: '2025-11', to: '2026-01' }), undefined);
});
