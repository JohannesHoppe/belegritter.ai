import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { prepareEach, prepareTransfer, type TransferOrder } from '../src/lexware/prepareTransfer.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { inventedIban } from '../testdaten/belege.ts';
import { full, FullLogbook, pending } from './fixtures/watchedLogbook.ts';

interface Fake { /** Was am Beleg schon hängt. */ stored?: { recipient: string; purpose: string; amount: string }; /** Lexware zeigt erst den Knopf und danach die vorhandene Überweisung. */ storedLate?: boolean; danger?: boolean; /** So lange braucht die Auskunft zur IBAN. */ lookupMs?: number; fails?: boolean; /** Überschreibt den Empfänger noch nach dem Öffnen. */ lateFill?: boolean; /** Speichert, zeigt aber nichts mehr. */ silent?: boolean; /** Nimmt keinen anderen Betrag an. */ fixedAmount?: boolean; /** Merkt sich einen anderen Betrag. */ wrong?: boolean; /** Lexware hat eine passende Abbuchung gefunden, sofort oder erst nach so vielen Millisekunden. */ suggestion?: number }
let browser: OpenBrowser, dir: string, page: Page, fake: Fake = {}, saves: Record<string, string>[] = [], sent = 0, watched: Logbook, pendingAtSave: number[] = [];

/** Die Belegmaske wie in Lexware: in einem eigenen Rahmen, mit „Jetzt übermitteln“ direkt neben „Überweisung speichern“. Aufgeklappte Vorschläge tragen denselben Namen wie ihr Feld. */
const editor = () => `<!doctype html><meta charset="utf-8"><h2>Belegstatus</h2><div id="status"></div><div id="drawer"></div><script>
const fake = ${JSON.stringify(fake)};
const box = (t) => { status_.innerHTML = '<h3>Überweisungen</h3><div role="region" aria-label="Überweisungen"><p>' + t.recipient + ' vorbereitet</p><p>' + t.purpose + '</p><button></button><p>25.12.2026</p>-' + t.amount + '&nbsp;€</div>'; };
const status_ = document.querySelector('#status'), drawer = document.querySelector('#drawer');
if (!fake.stored || fake.storedLate) status_.innerHTML = '<button data-testid="pay" onclick="open_()">Überweisung vorbereiten</button>';
fetch('/bankTransfers/voucher/' + parent.location.pathname.split('/').pop()).then(() => { if (fake.stored) box(fake.stored); });
if (fake.suggestion !== undefined) setTimeout(() => { status_.innerHTML = '<h2>Zuordnungsvorschlag</h2><button>ABLEHNEN</button><p>-987,65 €</p>'; }, fake.suggestion);
const field = (role, name, value) => '<label>' + name + '<' + 'input role="' + role + '" aria-label="' + name + '" value="' + value + '" onfocus="if (this.getAttribute(\\'role\\') === \\'combobox\\') list.setAttribute(\\'aria-label\\', this.getAttribute(\\'aria-label\\'))"></label>';
const open_ = () => { drawer.innerHTML = '<div role="dialog"><h2>Überweisung vorbereiten</h2>' + field('combobox', 'Name oder Kontoinhaber', 'Alter Name') + field('combobox', 'IBAN', '') + '<ul role="listbox" id="list"></ul>' + field('textbox', 'Verwendungszweck', 'UE-1 10.12.2026') + field('textbox', 'Betrag in EUR', '1.234,56')
  + '<p id="note"></p><button onclick="fetch(\\'/uebermitteln\\')">Jetzt übermitteln</button><button onclick="save()">Überweisung speichern</button></div>';
  const [name, iban, , amount] = inputs();
  iban.oninput = () => { iban.value = iban.value.replace(/\\s/g, '').replace(/(.{4})(?=.)/g, '$1 '); if (iban.value.length > 20) setTimeout(async () => { await fetch('/bankInfos?searchTerm=' + encodeURIComponent(iban.value)); if (fake.danger) note.textContent = 'Lexware Gefahrenabwehr: Gefahr erkannt.'; }, 300); };
  if (fake.fixedAmount) amount.oninput = () => { amount.value = '1.234,56'; };
  if (fake.lateFill) setTimeout(() => { name.value = 'Alter Name'; }, 900); };
const inputs = () => [...drawer.querySelectorAll('input')];
const save = async () => {
  const [recipient, iban, purpose, amount] = inputs().map((i) => i.value);
  if (fake.fails) return note.textContent = 'Die Überweisungsvorlage konnte nicht gespeichert werden';
  await fetch('/speichern', { method: 'POST', body: JSON.stringify({ recipient, iban, purpose, amount }) });
  drawer.innerHTML = fake.silent ? '' : '<div role="dialog">So funktioniert der neue Workflow<button>Fertig</button></div>'; };
</script>`;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', async (route) => {
    const request = route.request(), { pathname } = new URL(request.url());
    if (pathname === '/speichern') {
      const saved = request.postDataJSON() as { recipient: string; iban: string; purpose: string; amount: string };
      saves.push(saved);
      pendingAtSave.push(pending(watched));
      fake.stored = { ...saved, ...(fake.wrong ? { amount: '9,99' } : {}) };
    }
    if (pathname === '/uebermitteln') sent++;
    if (pathname === '/bankInfos') await sleep(fake.lookupMs ?? 0);
    if (pathname.startsWith('/bankTransfers/') && fake.storedLate) await sleep(1500);
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: pathname.startsWith('/capsa/') ? editor() : `<!doctype html><h1>Eingangsbelege</h1><iframe src="/capsa/voucher-editor-embeddable?voucherId=x" style="width:900px;height:900px"></iframe>` });
  });
});
after(async () => {
  await browser?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const iban = inventedIban('4711');
const order: TransferOrder = { voucherId: 'b-1', supplier: 'Drahtwerk Klinke', number: 'UE-1', transfer: { recipient: 'Drahtwerk Klinke GmbH', iban, cents: 98765, purpose: 'Rechnung UE-1 vom 10.12.2026' } };
function setUp(next: Fake = {}, { status = 'open', logbook = new Logbook(':memory:') } = {}) {
  fake = next; saves = []; pendingAtSave = []; watched = logbook;
  const api = { get: async () => ({ voucherStatus: status }) } as unknown as Parameters<typeof prepareTransfer>[1];
  return { logbook, go: () => prepareTransfer(page, api, logbook, order, { kind: 'user', device: 'desktop' }, 'Von dir bestätigt.') };
}
test.afterEach(() => assert.equal(sent, 0, '„Jetzt übermitteln“ wird nie gedrückt'));

test('füllt genau das Bestätigte ein, speichert die Vorlage und liest sie am Beleg zurück', async () => {
  const { logbook, go } = setUp({ lateFill: true });
  assert.deepEqual(await go(), { outcome: 'done', detail: '' });
  assert.deepEqual(saves.map((s) => ({ ...s, iban: s.iban!.replaceAll(' ', '') })), [{ recipient: 'Drahtwerk Klinke GmbH', iban, purpose: 'Rechnung UE-1 vom 10.12.2026', amount: '987,65' }]);
  assert.deepEqual(pendingAtSave, [1], 'die Absicht steht im Logbuch, bevor gespeichert wird');
  assert.match(showEntry(logbook.list()[0]!), /Überweisung über 987,65.€ vorbereitet, IBAN DE\d\d 1234 .*Zweck „Rechnung UE-1 vom 10\.12\.2026“/);
  await assert.rejects(go(), /schon vorbereitet/);
  assert.equal(saves.length, 1);
});

test('speichert nichts, wenn etwas nicht stimmt, und schreibt dann auch nichts ins Logbuch', async () => {
  for (const [next, why, status] of [
    [{ stored: { recipient: 'x', purpose: 'x', amount: '1,00' }, storedLate: true }, /schon eine Überweisung/], [{ danger: true }, /warnt vor der IBAN/], [{ danger: true, lookupMs: 3000 }, /warnt vor der IBAN/], [{ fixedAmount: true }, /Betrag/], [{ stored: { recipient: 'x', purpose: 'x', amount: '1,00' } }, /schon eine Überweisung/], [{}, /nicht mehr offen/, 'paid'],
    [{ suggestion: 0 }, /passende Abbuchung/], [{ suggestion: 1500 }, /passende Abbuchung/],
  ] satisfies [Fake, RegExp, string?][]) {
    const { logbook, go } = setUp(next, status ? { status } : {});
    await assert.rejects(go(), why);
    assert.deepEqual([saves.length, logbook.list().length], [0, 0], String(why));
  }
});

test('was Lexware ablehnt, ist gescheitert; was anders dasteht, bleibt unklar und sperrt den nächsten Versuch', async () => {
  const failed = setUp({ fails: true });
  assert.equal((await failed.go()).outcome, 'failed');
  const wrong = setUp({ wrong: true });
  const { outcome, detail } = await wrong.go();
  assert.deepEqual([outcome, wrong.logbook.list()[0]!.outcome], ['unclear', 'unclear']);
  assert.match(detail, /andere Überweisung/);
  fake = {};
  await assert.rejects(wrong.go(), /weiß nicht, ob es geklappt hat/);
  assert.equal(saves.length, 1);
});

test('ein Beleg, zu dem es nicht geht, hält die übrigen nicht auf, ein unklarer Ausgang schon', async () => {
  const run = async (next: Fake[]) => {
    const { logbook } = setUp(next[0]), said: string[] = [];
    let at = 0;
    const api = { get: async () => { fake = next[at++]!; return { voucherStatus: 'open' }; } } as unknown as Parameters<typeof prepareTransfer>[1];
    const jobs = next.map((_, i) => ({ order: { ...order, voucherId: `b-${i}` }, trigger: { kind: 'user', device: 'desktop' } as const, reason: 'Von dir bestätigt.' }));
    await prepareEach(page, api, logbook, jobs, () => {}, ({ voucherId }, { outcome }) => said.push(`${voucherId} ${outcome}`));
    return said;
  };
  assert.deepEqual(await run([{ suggestion: 0 }, {}]), ['b-0 failed', 'b-1 done']);
  assert.deepEqual(await run([{ wrong: true }, {}]), ['b-0 unclear']);
});

test('nimmt das Logbuch nichts an, wird nichts gespeichert', async () => {
  const { go } = setUp({}, { logbook: new FullLogbook() });
  await assert.rejects(go(), full);
  assert.equal(saves.length, 0);
});
