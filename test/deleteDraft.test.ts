import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { settle, type SettleTools } from '../src/flow/settle.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { deleteDraft } from '../src/lexware/deleteDraft.ts';
import { deleteReceipt, viewDoubled } from '../src/lexware/deleteReceipt.ts';
import { viewDraft } from '../src/lexware/finishDraft.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { Logbook } from '../src/storage/logbook.ts';

interface Fake { heading?: string; question?: string; /** Lexware löscht nicht. */ stuck?: boolean; down?: boolean }
let browser: OpenBrowser, dir: string, page: Page, fake: Fake = {}, pressed: string[] = [];
const view = () => `<!doctype html><meta charset="utf-8"><h1>${fake.heading ?? 'Amboss, Zita | RE-7'}</h1><i tooltip="Archivieren" onclick="tell('Archivieren')">A</i><i tooltip="Löschen" onclick="ask.hidden = false">L</i>
<div id="ask" role="dialog" hidden><h3>${fake.question ?? 'Beleg löschen'}</h3><button onclick="tell('OK')">OK</button><button onclick="tell('Abbrechen')">Abbrechen</button></div><script>const tell = (what) => fetch('/gedrueckt?' + encodeURIComponent(what));</script>`;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    const { pathname, search } = new URL(route.request().url());
    if (pathname === '/gedrueckt') pressed.push(decodeURIComponent(search.slice(1)));
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: view() });
  });
});
after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

function setUp(next: Fake = {}) {
  fake = next; pressed = [];
  const logbook = new Logbook(':memory:'), seen = { version: 1, voucherStatus: 'draft', voucherNumber: 'RE-7' };
  const api = { get: async () => {
    if (pressed.includes('OK') && fake.down) throw new LexwareError('Lexware antwortet nicht.', 503);
    if (pressed.includes('OK') && !fake.stuck) throw new LexwareError('Nicht gefunden.', 404);
    return { ...seen, address: { name: 'Zita Amboss' }, lineItems: [{ type: 'custom', name: 'Beratung', quantity: 2, unitName: 'Stunde', lineItemAmount: 100 }], totalPrice: { totalGrossAmount: 119 } };
  } } as unknown as Parameters<typeof viewDraft>[0];
  const shown = () => viewDraft(api, { id: 'r-7', kind: 'invoice' });
  return { api, logbook, seen, shown, go: async (as = shown()) => deleteDraft(page, api, logbook, await as, { kind: 'user', device: 'desktop' }, { waitMs: 1200 }) };
}

test('löscht genau diesen Entwurf und hält im Logbuch fest, was darin stand', async () => {
  const { go, logbook } = setUp();
  assert.deepEqual(await go(), { outcome: 'done', detail: '' });
  assert.deepEqual(pressed, ['OK']);
  assert.match(showEntry(logbook.list()[0]!), /Zita Amboss, Rechnung RE-7, 119,00.€\n.*Entwurf gelöscht: .*Beratung.*\n.*gelöscht und nachgesehen/);
});

test('ist etwas anders als erwartet, löscht er nichts', async () => {
  for (const [next, words] of [[{ heading: 'Amboss, Zita | RE-71' }, /Überschrift/], [{ question: 'Kontakt entfernen' }, /Beleg löschen/]] as [Fake, RegExp][]) {
    const { go, logbook } = setUp(next);
    await assert.rejects(go(), words);
    assert.deepEqual([pressed, logbook.list()], [[], []]);
  }
  const changed = setUp(), as = changed.shown();
  await as;
  changed.seen.version = 2;
  await assert.rejects(changed.go(as), /inzwischen geändert/);
  changed.seen.voucherStatus = 'open';
  await assert.rejects(changed.go(as), /schon fertig/);
  const nameless = setUp();
  nameless.seen.voucherNumber = '';
  await assert.rejects(nameless.go(), /keine Nummer/);
  assert.deepEqual(pressed, []);
});

test('nur wenn Lexware den Entwurf nicht mehr kennt, gilt er als gelöscht', async () => {
  const stuck = setUp({ stuck: true }), result = await stuck.go();
  assert.equal(result.outcome, 'unclear');
  assert.match(result.detail, /führt den Beleg bisher noch/);
  const down = setUp({ down: true });
  assert.equal((await down.go()).outcome, 'unclear', 'eine Störung ist kein Beleg dafür');
  fake = {};
  const entry = down.logbook.list()[0]!;
  assert.equal((await settle(entry, { api: down.api, logbook: down.logbook, inbox: '', page: async () => page } as SettleTools))?.outcome, 'done', 'später zeigt sich, dass er weg ist');
});

test('von einem doppelten Eingangsbeleg geht nur das zweite Stück, und nur solange das andere da ist', async () => {
  const card = { type: 'purchaseinvoice', names: ['Turmfunk'], number: 'TF 7', created: '2026-12-01', grossCents: 3990 }, pair = { drop: { ...card, id: 'neu', status: 'unchecked' }, keep: { ...card, id: 'alt', status: 'open' } };
  const vouchers: Record<string, { voucherStatus: string; version: number; voucherNumber: string; files: string[] }> = { neu: { voucherStatus: 'unchecked', version: 1, voucherNumber: 'TF 7', files: ['a'] }, alt: { voucherStatus: 'open', version: 4, voucherNumber: 'TF-7', files: ['b'] } };
  const asked: string[] = [], api = { get: async (path: string) => {
    asked.push(path);
    const id = path.split('/').at(-1)!;
    if (id === 'neu' && pressed.includes('OK')) throw new LexwareError('Nicht gefunden.', 404);
    return structuredClone(vouchers[id]);
  } } as unknown as Parameters<typeof viewDoubled>[0];
  const logbook = new Logbook(':memory:'), user = { kind: 'user', device: 'desktop' } as const, go = async (shown = viewDoubled(api, pair)) => deleteReceipt(page, api, logbook, await shown, user, { waitMs: 1200 });
  fake = { heading: 'Turmfunk | TF 7 archiviert' }; pressed = [];
  vouchers['alt']!.files = [];
  assert.match((await viewDoubled(api, pair)).no ?? '', /fehlt dort das Belegbild/);
  await assert.rejects(go(), /fehlt dort das Belegbild/);
  vouchers['alt']!.files = ['b'];
  vouchers['neu']!.voucherStatus = 'open';
  assert.equal((await viewDoubled(api, { ...pair, drop: { ...pair.drop, status: 'overdue' } })).no, undefined, 'überfällig ist auch nur offen');
  vouchers['neu']!.voucherStatus = 'unchecked';
  const seen = await viewDoubled(api, pair);
  vouchers['alt']!.voucherStatus = 'voided';
  await assert.rejects(go(Promise.resolve(seen)), /storniert/);
  vouchers['alt']!.voucherStatus = 'open';
  assert.deepEqual([pressed, logbook.list()], [[], []]);
  assert.deepEqual(await go(Promise.resolve(seen)), { outcome: 'done', detail: '' });
  assert.ok(asked.every((p) => p.startsWith('/vouchers/')));
  assert.match(showEntry(logbook.list()[0]!), /Turmfunk, Nr\. TF 7, 39,90.€\n.*Doppelten Beleg gelöscht\. Geblieben ist Turmfunk/);
});
