import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { mailedBefore, previewMail, sendMail, type MailPreview } from '../src/lexware/sendSales.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { full, FullLogbook, pending } from './fixtures/watchedLogbook.ts';

interface Fake { /** Eine Mahnung ist immer ein Entwurf, aber Lexware fragt vor dem Fenster nicht nach. */ dunning?: boolean; draft?: boolean; subject?: string; to?: string[]; version?: number; status?: string; /** So oft ging der Beleg schon hinaus. */ earlier?: number; /** Das Fenster schließt, am Beleg erscheint aber nichts. */ silent?: boolean; /** Das Fenster bleibt offen. */ stuck?: boolean; /** Hat jemand „Als Entwurf senden“ angehakt? */ asDraft?: boolean; noFrame?: boolean }
let browser: OpenBrowser, dir: string, page: Page, fake: Fake = {}, sent = 0, watched: Logbook, pendingAtSend: number[] = [];

/** Belegansicht mit Briefsymbol. Bei einem Entwurf fragt Lexware erst nach. Die E-Mail liegt in einem eigenen Rahmen und füllt sich nach und nach. */
const view = () => `<!doctype html><meta charset="utf-8"><h1>Schmiede Amboss | RE-7</h1><a class="btn" onclick="open_()"><i class="grld-icon grld-icon-email" style="display:block;width:20px;height:20px"></i></a><p>erstellt am 24.12.2026</p>${Array.from({ length: (fake.earlier ?? 0) + (fake.silent ? 0 : sent) }, (_, i) => `<p><a>${i ? 'erneut ' : ''}versendet am 2${i}.12.2026</a></p>`).join('')}<div id="box"></div><script>
const fake = ${JSON.stringify(fake)};
const mail = () => { box.innerHTML = fake.noFrame ? '' : '<iframe style="width:900px;height:700px" src="/mail/send/voucherEmail/r-7?v=1&draft=false"></iframe>'; };
const open_ = () => { fake.draft ? box.innerHTML = '<div role="dialog"><label><input type="checkbox"' + (fake.asDraft ? ' checked' : '') + '>Als Entwurf senden</label><button>Abbrechen</button><button onclick="mail()">Abschließen &amp; senden</button></div>' : mail(); };
addEventListener('message', (e) => { box.innerHTML = ''; });
</script>`;
const mail = () => `<!doctype html><meta charset="utf-8"><style>button { text-transform: uppercase }</style><div role="dialog"><button aria-label="close">x</button>
${(fake.to ?? ['kunde@beispiel.invalid']).map((a) => `<div role="button">${a}</div>`).join('')}<input aria-label="Betreff"><textarea aria-label="Nachricht">Guten Tag,

anbei die Rechnung.
</textarea><input type="checkbox" role="switch" aria-label="add" checked><textarea aria-label="Grußformel">
Viele Grüße</textarea><textarea aria-label="Signatur"></textarea><ul id="files"></ul><ul></ul><button>Hinzufügen</button>
<button onclick="parent.postMessage('CLOSE_CANCEL', '*')">Abbrechen</button><button onclick="fetch('/hinaus').then(() => ${fake.stuck ? '0' : `parent.postMessage('CLOSE_SUCCESS', '*')`})">${fake.draft || fake.dunning ? 'Abschließen &amp; senden' : 'Senden'}</button></div>
<script>setTimeout(() => { document.querySelector('[aria-label=Betreff]').value = ${JSON.stringify(fake.subject ?? 'Rechnung RE-7')}; files.innerHTML = '<li><p>Rechnung_RE-7.pdf</p></li>'; }, 700);</script>`;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/hinaus') { sent++; pendingAtSend.push(pending(watched)); }
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: pathname.startsWith('/mail/') ? mail() : view() });
  });
});
after(async () => {
  await browser?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const user = { kind: 'user', device: 'desktop' } as const, order = { id: 'r-7', kind: 'invoice' } as const;
function setUp(next: Fake = {}, logbook = new Logbook(':memory:')) {
  fake = next; sent = 0; pendingAtSend = []; watched = logbook;
  const api = { get: async () => ({ voucherStatus: fake.status ?? (fake.draft && sent === 0 ? 'draft' : 'open'), voucherNumber: 'RE-7', version: fake.version ?? 1, address: { name: 'Schmiede Amboss' }, totalPrice: { totalGrossAmount: 119 } }) } as unknown as Parameters<typeof previewMail>[1];
  return { logbook, preview: () => previewMail(page, api, order), send: (mail: MailPreview) => sendMail(page, api, logbook, mail, user, 1500) };
}

test('einen Entwurf, den Lexware nicht verschickt, öffnet er gar nicht erst', async () => {
  const api = { get: async () => ({ voucherStatus: 'draft', voucherNumber: 'LS-7', version: 1 }) } as unknown as Parameters<typeof previewMail>[1];
  await assert.rejects(previewMail(page, api, { id: 'l-7', kind: 'deliveryNote' }), /noch ein Entwurf, und Lexware verschickt einen Lieferschein erst/);
});

test('zeigt die ganze E-Mail und schließt das Fenster, ohne etwas zu verschicken', async () => {
  for (const draft of [false, true]) {
    const { preview, logbook } = setUp({ draft });
    assert.deepEqual(await preview(), { ...order, number: 'RE-7', customer: 'Schmiede Amboss', grossCents: 11900, draft, version: 1, to: ['kunde@beispiel.invalid'], subject: 'Rechnung RE-7', text: 'Guten Tag,\n\nanbei die Rechnung.\n\nViele Grüße', attachments: ['Rechnung_RE-7.pdf'], customerLink: true, sentOn: [] });
    assert.deepEqual([sent, logbook.list().length, await page.locator('iframe').count()], [0, 0, 0]);
  }
});

test('verschickt nach dem Ja genau einmal, und die Absicht steht vorher im Logbuch', async () => {
  for (const draft of [false, true]) {
    const { preview, send, logbook } = setUp({ draft });
    assert.deepEqual(await send(await preview()), { outcome: 'done', detail: '' });
    assert.deepEqual([sent, pendingAtSend], [1, [1]]);
    assert.match(showEntry(logbook.list()[0]!), /Schmiede Amboss, Rechnung RE-7, 119,00.€\n.*per E-Mail an kunde@beispiel\.invalid, Betreff „Rechnung RE-7“\n.*verschickt, von dir bestätigt/);
    assert.match(mailedBefore(logbook, await setUp({ earlier: 2 }).preview())!, /schon einmal verschickt, zuletzt am 21\.12\.2026/);
    assert.equal(mailedBefore(logbook, { id: 'r-7', sentOn: [] }), undefined);
  }
});

test('steht inzwischen etwas anderes da, geht nichts hinaus', async () => {
  for (const [first, later] of [[{}, { subject: 'Rechnung RE-8' }], [{}, { to: ['fremd@beispiel.invalid'] }], [{}, { version: 2 }], [{ earlier: 1 }, { earlier: 2 }], [{ draft: true }, { draft: false }]] as [Fake, Fake][]) {
    const seen = await setUp(first).preview();
    const { send, logbook } = setUp(later);
    await assert.rejects(send(seen), /etwas anderes, als ich dir gezeigt habe/, JSON.stringify(later));
    assert.deepEqual([sent, logbook.list().length], [0, 0]);
  }
});

test('ohne Empfänger, ohne Logbuch, bei einem Storno oder einer unbekannten Seite geht nichts hinaus', async () => {
  const nobody = setUp({ to: [] });
  await assert.rejects(nobody.send(await nobody.preview()), /kein Empfänger/);
  await assert.rejects(setUp({ status: 'voided' }).preview(), /storniert oder abgelehnt/);
  await assert.rejects(setUp({ draft: true, asDraft: true }).preview(), /Als Entwurf senden/);
  const seen = await setUp().preview();
  await assert.rejects(setUp({}, new FullLogbook()).send(seen), full);
  assert.equal(sent, 0);
});

test('steht die E-Mail danach nicht am Beleg, ist das Ergebnis unklar und nicht gescheitert', async () => {
  for (const [next, detail] of [[{ silent: true }, /führt Lexware die E-Mail bisher nicht auf/], [{ silent: true, stuck: true }, /bisher nicht auf/]] as [Fake, RegExp][]) {
    const { preview, send, logbook } = setUp(next);
    const { outcome, detail: why } = await send(await preview());
    assert.equal(outcome, 'unclear');
    assert.match(why, detail);
    assert.match(mailedBefore(logbook, { id: 'r-7', sentOn: [] })!, /weiß nicht, ob es ankam/);
  }
});

test('Mahnung: ohne Nachfrage ins Fenster, und die Nummer kommt von der Rechnung', async () => {
  const { logbook } = setUp({ dunning: true, subject: 'Mahnung RE-7_1' }), order = { id: 'r-7', kind: 'dunning' } as const;
  const api = { get: async (path: string) => { assert.equal(path, '/dunnings/r-7'); return { voucherStatus: 'draft', version: 1, address: { name: 'Schmiede Amboss' }, totalPrice: { totalGrossAmount: 124 }, relatedVouchers: [{ voucherNumber: 'RE-7', voucherType: 'invoice' }] }; } } as unknown as Parameters<typeof previewMail>[1];
  const mail = await previewMail(page, api, order);
  assert.deepEqual([mail.number, mail.draft, mail.subject, sent], ['RE-7', false, 'Mahnung RE-7_1', 0]);
  assert.deepEqual(await sendMail(page, api, logbook, mail, user, 1500), { outcome: 'done', detail: '' });
  assert.deepEqual([sent, pendingAtSend], [1, [1]]);
});
