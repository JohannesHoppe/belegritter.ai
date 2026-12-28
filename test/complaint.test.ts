import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { meansComplaint } from '../src/core/complaint.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { previewComplaint, sendComplaint, type Complaint } from '../src/lexware/complaint.ts';
import { Logbook } from '../src/storage/logbook.ts';

test('eine Reklamation beim Lieferanten erkennt der Code, andere Sätze nicht', () => {
  for (const text of ['Reklamiere die E-Rechnung von Turmfunk', 'Die E-Rechnung ist falsch, fordere eine neue an', 'Lass die Rechnung von Turmfunk korrigieren, sie ist fehlerhaft', 'Fordere für den Beleg TF-20 eine Korrektur an']) assert.ok(meansComplaint(text), text);
  for (const text of ['Die Rechnung an Burg Zinne ist falsch, storniere sie', 'Die Regel für Turmfunk ist falsch', 'Fordere die fehlende Rechnung an', 'Schreib eine neue Rechnung an die Burg', 'Ist die E-Rechnung von Turmfunk fehlerhaft?', 'Turmfunk ist falsch gebucht, richtig ist Internet']) assert.ok(!meansComplaint(text), text);
});

let browser: OpenBrowser, dir: string, page: Page, sent = 0, version = 1, fake: { fine?: boolean; subject?: string; to?: string; asked?: string; silent?: boolean; /** So lange braucht Lexware für die Prüfung. */ checkMs?: number; checkFails?: boolean } = {};
const editor = () => {
  const asked = sent > 0 && !fake.silent ? '26.12.2026 um 10:15 Uhr' : fake.asked;
  return `<!doctype html><meta charset="utf-8"><button>Speichern + Schließen</button><div id="hint"></div><div id="check" hidden><p>Korrekturprozess</p><p>${asked ? `Eine Korrekturanfrage wurde zuletzt am ${asked} per E-Mail versendet.` : 'Übermittle den Prüfbericht und weitere Änderungswünsche per E‑Mail.'}</p><button onclick="box.innerHTML = '<iframe style=&quot;width:600px;height:400px&quot; src=&quot;/customermail/compose/embedded/x&quot;></iframe>'">Korrektur anfordern</button></div><div id="box"></div>
<script>addEventListener('message', () => { box.innerHTML = ''; });fetch('/x/rectificationprocess/hint', { method: 'POST' })${fake.fine ? '' : `.then((r) => r.ok && setTimeout(() => { hint.innerHTML = '<p>Fehlerhafte E-Rechnung</p><button onclick="check.hidden = false">Belegkorrektur öffnen</button>'; }, 300))`}</script>`;
};
const mail = () => `<!doctype html><meta charset="utf-8">${fake.to === '' ? '' : `<div role="button">${fake.to ?? 'lieferant@beispiel.invalid'}</div>`}<input name="subject"><textarea name="body">Bitte korrigieren.
</textarea><textarea aria-hidden="true">x</textarea><textarea name="signature">Elektro Ritterberg</textarea><p>Pruefbericht-TF-20.pdf</p><p>Beleg-TF-20.xml</p>
<button data-testid="cancel-button" onclick="parent.postMessage('', '*')">Abbrechen</button><button data-testid="submit-button" onclick="fetch('/hinaus').then(() => parent.postMessage('', '*'))">Senden</button><script>setTimeout(() => { document.querySelector('[name=subject]').value = ${JSON.stringify(fake.subject ?? 'Korrektur für Beleg TF-20 notwendig')}; }, 500);</script>`;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/hinaus') sent++;
    if (pathname === '/x/rectificationprocess/hint') return void setTimeout(() => { void route.fulfill({ status: fake.checkFails ? 500 : 200, body: '{}' }); }, fake.checkMs ?? 0);
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: pathname.startsWith('/customermail/') ? mail() : pathname.startsWith('/capsa/') ? editor() : '<!doctype html><h1>Turmfunk</h1><iframe style="width:900px;height:700px" src="/capsa/voucher-editor-embeddable?voucherId=v1"></iframe>' });
  });
});
after(async () => {
  await browser?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const api = { get: async <T>(): Promise<T> => ({ version }) as T }, receipt = { voucherId: 'v1', supplier: 'Turmfunk', number: 'TF-20' };
const preview = (next: typeof fake = {}) => { [fake, sent, version] = [next, 0, 1]; return previewComplaint(page, api, receipt, 1500); };
const send = (complaint: Complaint, logbook = new Logbook(':memory:')) => sendComplaint(page, api, logbook, complaint, { kind: 'user', device: 'desktop' }, { waitMs: 1500, hintMs: 1500 });

test('zeigt die E-Mail an den Lieferanten und verschickt sie erst nach dem Ja', async () => {
  const seen = await preview();
  assert.deepEqual([seen, sent], [{ ...receipt, version: 1, to: ['lieferant@beispiel.invalid'], subject: 'Korrektur für Beleg TF-20 notwendig', text: 'Bitte korrigieren.\n\nElektro Ritterberg', attachments: ['Pruefbericht-TF-20.pdf', 'Beleg-TF-20.xml'] }, 0]);
  const logbook = new Logbook(':memory:');
  assert.deepEqual([await send(seen!, logbook), sent], [{ outcome: 'done', detail: '' }, 1]);
  assert.match(showEntry(logbook.list()[0]!), /Turmfunk, Reklamation zu TF-20\n.*per E-Mail an lieferant@beispiel\.invalid/);
});

test('ohne Hinweis von Lexware gibt es nichts zu reklamieren', async () => {
  assert.equal(await preview({ fine: true }), undefined);
});

test('ob es etwas zu reklamieren gibt, sagt er erst nach der Prüfung durch Lexware', async () => {
  assert.ok(await preview({ checkMs: 2500 }));
  await assert.rejects(preview({ checkFails: true }), /sagt gerade nicht/);
});

test('steht inzwischen etwas anderes da, geht nichts hinaus', async () => {
  for (const later of [{ subject: 'Anderer Betreff' }, { to: 'fremd@beispiel.invalid' }, { asked: '26.12.2026 um 09:00 Uhr' }, { fine: true }]) {
    const seen = await preview();
    fake = later;
    await assert.rejects(send(seen!), /inzwischen etwas anderes/);
    assert.equal(sent, 0);
  }
  const seen = await preview();
  version = 2;
  await assert.rejects(send(seen!), /inzwischen etwas anderes/);
  await assert.rejects(send((await preview({ to: '' }))!), /kein Empfänger/);
});

test('fehlt danach der neue Zeitpunkt, bleibt der Ausgang unklar', async () => {
  const seen = await preview({ silent: true, asked: '24.12.2026 um 09:00 Uhr' });
  assert.equal(seen!.askedAt, '24.12.2026 um 09:00 Uhr');
  assert.deepEqual([(await send(seen!)).outcome, sent], ['unclear', 1]);
});
