import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { finishDraft, viewDraft, type Lack } from '../src/lexware/finishDraft.ts';
import { Logbook } from '../src/storage/logbook.ts';

/** `main`: was auf dem großen Knopf steht. `box`, `later` und `checklist` sind die Einwände, die Lexware vorher zeigt. */
interface Fake { main?: 'Abschließen + speichern' | 'Per E-Mail senden'; box?: boolean; later?: boolean; checklist?: boolean; gross?: number; stuck?: boolean; /** Lexware weiß erst später, ob Angaben fehlen, oder sagt es gar nicht. */ answer?: 'late' | 'failed' }
let browser: OpenBrowser, dir: string, page: Page, fake: Fake = {}, pressed: string[] = [];

const form = () => `<!doctype html><meta charset="utf-8"><style>button { text-transform: uppercase }</style><h1>Rechnung bearbeiten</h1><button onclick="tell('Vorschau'); setTimeout(${fake.checklist ? 'list' : 'preview'}, 300)">Weiter zur Vorschau</button><div id="box"></div><script>
const tell = (what) => fetch('/gedrueckt?' + encodeURIComponent(what)), words = ['Abschließen + speichern', 'Per E-Mail senden', 'Abschließen + drucken'], main = ${JSON.stringify(fake.main ?? 'Abschließen + speichern')};
const list = () => { box.innerHTML = '<p>Noch 2 Punkte offen</p><button onclick="preview()">Weiter ohne E-Rechnung</button>'; };
const entry = (w, role) => '<button ' + role + ' onclick="tell(\\'' + w + '\\')">' + w + '</button>';
const preview = () => { box.innerHTML = '<button>Entwurf speichern</button>' + entry(main, '') + '<button aria-label="select merge strategy" onclick="menu.hidden = false">v</button><div id="menu" role="menu" hidden>' + words.filter((w) => w !== main).map((w) => entry(w, 'role="menuitem"')).join('') + '</div><div id="more"></div>';
  ${fake.answer ? "fetch('/x/firstTimeUseSettings/').then((r) => r.ok &&" : '('} setTimeout(() => { more.innerHTML = ${JSON.stringify(`${fake.box ? '<p>Für ein <b>ordnungsgemäßes Geschäftsdokument</b> fehlen noch wenige wichtige Angaben.</p>' : ''}${fake.later ? '<div id="ask"><button onclick="ask.remove()">Mache ich später</button></div>' : ''}`)}; }, 300)); };
</script>`;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    const { pathname, search } = new URL(route.request().url());
    if (pathname === '/gedrueckt') pressed.push(decodeURIComponent(search.slice(1)));
    if (pathname === '/x/firstTimeUseSettings/') return void setTimeout(() => { void route.fulfill({ status: fake.answer === 'failed' ? 500 : 200, body: '{}' }); }, 1500);
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: form() });
  });
});
after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

const save = 'Abschließen + speichern';
function setUp(next: Fake = {}) {
  fake = next; pressed = [];
  const logbook = new Logbook(':memory:'), seen = { version: 1 };
  const api = { get: async () => {
    const done = pressed.includes(save) && !fake.stuck;
    return { voucherStatus: done ? 'open' : 'draft', version: pressed.length > 0 ? 3 : seen.version, ...(done ? { voucherNumber: 'RE-7' } : {}), address: { name: 'Schmiede Amboss' }, lineItems: [{ type: 'custom', name: 'Beratung', quantity: 2, unitName: 'Stunde', lineItemAmount: 100 }], totalPrice: { totalGrossAmount: pressed.length > 0 ? fake.gross ?? 119 : 119 } };
  } } as unknown as Parameters<typeof viewDraft>[0];
  const view = () => viewDraft(api, { id: 'r-7', kind: 'invoice' });
  return { logbook, seen, view, go: async (despite: Lack[] = [], shown = view(), own = { saved: false }) => finishDraft(page, api, logbook, await shown, despite, { kind: 'user', device: 'desktop' }, { waitMs: 1500, settleMs: 900, own }) };
}

test('schließt den Entwurf ab, auch wenn der große Knopf etwas anderes täte, und verschickt nie etwas', async () => {
  for (const main of [save, 'Per E-Mail senden'] as const) {
    const { go, view, logbook } = setUp({ main });
    const shown = await view();
    assert.deepEqual([shown.customer, shown.grossCents, shown.lines.length, shown.number], ['Schmiede Amboss', 11900, 1, '']);
    assert.deepEqual(await go(), { outcome: 'done', detail: '', number: 'RE-7' });
    assert.deepEqual(pressed, ['Vorschau', save], main);
    assert.match(showEntry(logbook.list()[0]!), /Schmiede Amboss, Rechnung, 119,00.€\n.*Entwurf abgeschlossen, nicht verschickt\n.*gespeichert und nachgesehen/);
    await assert.rejects(view(), /schon fertig/);
  }
});

test('bemängelt Lexware etwas, bleibt der Entwurf einer, bis der Nutzer es trotzdem will', async () => {
  for (const [next, lacks] of [[{ box: true }, ['details']], [{ later: true }, ['details']], [{ checklist: true }, ['eInvoice']]] as [Fake, Lack[]][]) {
    const { go, logbook } = setUp(next);
    assert.deepEqual((await go()).lacks, lacks);
    assert.deepEqual([pressed, logbook.list()], [['Vorschau'], []]);
    pressed = [];
    assert.equal((await go(lacks)).outcome, 'done');
  }
  const both = setUp({ box: true, later: true, checklist: true });
  assert.deepEqual((await both.go(['eInvoice'])).lacks, ['eInvoice', 'details'], 'das Ja zum einen gilt nicht für das andere');
});

test('sagt Lexware erst spät oder gar nicht, ob Angaben fehlen, schließt er nicht vorher ab', async () => {
  const late = setUp({ box: true, answer: 'late' });
  assert.deepEqual((await late.go()).lacks, ['details']);
  await assert.rejects(setUp({ answer: 'failed' }).go(), /sagt gerade nicht, ob noch Angaben fehlen/);
  assert.deepEqual(pressed, ['Vorschau']);
  assert.equal((await setUp({ answer: 'late' }).go()).outcome, 'done');
});

test('hat sich der Entwurf geändert, wird nichts abgeschlossen', async () => {
  const { go, view, seen } = setUp(), shown = view();
  await shown;
  seen.version = 2;
  await assert.rejects(go([], shown), /inzwischen geändert/);
  await assert.rejects(setUp({ gross: 120 }).go(), /inzwischen geändert/, 'die Vorschau rechnet anders');
  assert.ok(!pressed.includes(save));
});

test('nach Stopp und Weiter hält er das eigene Speichern nicht für eine fremde Änderung', async () => {
  const { go, view } = setUp(), shown = view(), own = { saved: false };
  await shown;
  // So steht es, wenn der Nutzer angehalten hat, während die Vorschau lud.
  pressed.push('Vorschau');
  await assert.rejects(go([], shown), /inzwischen geändert/, 'ohne dieses Wissen');
  own.saved = true;
  assert.equal((await go([], shown, own)).outcome, 'done');
});

test('bleibt es bei Lexware ein Entwurf, meldet er das', async () => {
  const { go, logbook } = setUp({ stuck: true }), result = await go();
  assert.deepEqual([result.outcome, logbook.interrupted().length], ['unclear', 0]);
  assert.match(result.detail, /noch als Entwurf/);
});
