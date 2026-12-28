import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../src/browser.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { cancelInvoice, draftFollowUp, viewInvoice, whyNotCancel, whyNotCredit, type Follow } from '../src/lexware/correctInvoice.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { full, FullLogbook, pending } from './fixtures/watchedLogbook.ts';

interface Fake { status?: string; introduction?: string; openAmount?: number; version?: number; related?: object[]; items?: { paymentItemType: string; amount: number }[]; rates?: number[]; taxType?: string; /** Lexware nennt im Fenster einen Grund und storniert nicht. */ refuses?: boolean; /** Das Fenster schließt, storniert ist aber nichts. */ silent?: boolean; /** Auf der Seite ist eine andere Rechnung zu sehen. */ other?: boolean; /** So antwortet die API auf einen neuen Entwurf. */ post?: () => { id: string }; draftTotal?: number }
let browser: OpenBrowser, dir: string, page: Page, fake: Fake = {}, cancelled: string[] = [], posted: { path: string; body: Record<string, unknown> }[] = [], watched: Logbook, pendingThen: number[] = [];

/** Belegansicht mit dem Menü „Weitere Aktionen“. Das Storno liegt in einem eigenen Rahmen, wie in Lexware. */
const view = () => `<!doctype html><meta charset="utf-8"><h1>Schmiede Amboss | ${fake.other ? 'RE-8' : 'RE-7'}</h1><a class="btn" onclick="menu.hidden = false"><i tooltip="Weitere Aktionen" class="grld-icon" style="display:block;width:20px;height:20px"></i></a>
<ul id="menu" class="dropdown-menu" hidden><li><a href="#" onclick="open_()"> Stornieren</a></li><li><a href="#">Mahnen</a></li></ul><div id="box"></div><script>
const open_ = () => { menu.hidden = true; box.innerHTML = '<iframe style="width:700px;height:500px" src="reversal/?voucherId=r-7"></iframe>'; };
addEventListener('message', () => { box.innerHTML = ''; });</script>`;
const reversal = () => `<!doctype html><meta charset="utf-8"><div role="dialog">Möchtest du den Beleg stornieren?<p id="no"></p><input role="combobox" aria-label="Stornierungsgrund"><button>Abbrechen</button><button onclick="go()">Stornieren</button></div><script>
const go = async () => { await fetch('/storno?' + encodeURIComponent(document.querySelector('input').value)); ${fake.refuses ? "no.textContent = 'Der weitergeführte Beleg GS-1 muss zuerst gelöscht oder storniert werden.'" : "parent.postMessage('zu', '*')"}; };</script>`;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  browser = await openBrowser({ visible: false, profileDir: dir });
  page = await browser.context.newPage();
  await browser.context.route('**/*', (route) => {
    const { pathname, search } = new URL(route.request().url());
    if (pathname === '/storno') { cancelled.push(decodeURIComponent(search.slice(1))); pendingThen.push(pending(watched)); if (!fake.refuses && !fake.silent) fake.status = 'voided'; }
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: pathname.includes('/reversal/') ? reversal() : view() });
  });
});
after(async () => {
  await browser?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const user = { kind: 'user', device: 'desktop' } as const;
function setUp(next: Fake = {}, logbook = new Logbook(':memory:')) {
  fake = next; cancelled = []; posted = []; pendingThen = []; watched = logbook;
  const api = {
    get: async (path: string) => {
      if (path.startsWith('/payments/')) return { openAmount: fake.openAmount ?? 119, paymentItems: fake.items ?? [] };
      if (path.endsWith('/neu')) return { voucherStatus: 'draft', totalPrice: { totalGrossAmount: fake.draftTotal ?? (posted[0]!.body.title === 'Rechnung' ? 119 : 50) } };
      return {
        voucherStatus: fake.status ?? 'open', voucherNumber: 'RE-7', voucherDate: '2026-12-01T00:00:00.000+01:00', version: fake.version ?? 1, language: 'de', address: { contactId: 'k-1', name: 'Schmiede Amboss' }, remark: 'Vielen Dank', ...(fake.introduction ? { introduction: fake.introduction } : {}),
        lineItems: (fake.rates ?? [19]).map((taxRatePercentage) => ({ type: 'custom', name: 'Beratung', quantity: 2, unitName: 'Stunde', lineItemAmount: 100, unitPrice: { taxRatePercentage } })),
        taxConditions: { taxType: fake.taxType ?? 'net' }, shippingConditions: { shippingType: 'service', shippingDate: '2026-11-30' }, totalPrice: { currency: 'EUR', totalGrossAmount: 119 }, relatedVouchers: fake.related ?? [],
      };
    },
    post: async (path: string, body: Record<string, unknown>) => { posted.push({ path, body }); pendingThen.push(pending(watched)); return fake.post?.() ?? { id: 'neu' }; },
  } as unknown as Parameters<typeof draftFollowUp>[0];
  const seen = () => viewInvoice(api, 'r-7');
  return {
    api, logbook, seen,
    cancel: async (reason = 'Weil die Adresse falsch ist', shown = seen()) => cancelInvoice(page, api, logbook, await shown, reason, user, 1500),
    follow: async (follow: Follow, shown = seen()) => draftFollowUp(api, logbook, await shown, follow, '2026-12-25', user),
  };
}

test('storniert nach dem Ja, trägt den Grund ein und sieht in Lexware nach', async () => {
  for (const reason of ['Weil die Adresse falsch ist', '']) {
    const { cancel, logbook } = setUp();
    assert.deepEqual(await cancel(reason), { outcome: 'done', detail: '' });
    assert.deepEqual([cancelled, pendingThen], [[reason], [1]]);
    assert.match(showEntry(logbook.list()[0]!), reason ? /Rechnung RE-7, 119,00.€\n {2}storniert, Grund: Weil die Adresse falsch ist\n {2}storniert und nachgesehen/ : /\n {2}storniert\n/);
  }
});

test('was sich nicht stornieren lässt, sagt er vorher, und nichts geschieht', async () => {
  for (const [next, why] of [
    [{ status: 'voided' }, /schon storniert/], [{ status: 'draft' }, /noch ein Entwurf/], [{ status: 'paid' }, /Geld darauf eingegangen/], [{ openAmount: 69 }, /Geld darauf eingegangen/],
    [{ related: [{ id: 'g', voucherNumber: 'GS-1', voucherType: 'creditnote' }] }, /schon eine Gutschrift, GS-1/],
  ] as [Fake, RegExp][]) {
    const { api, seen, cancel, logbook } = setUp(next);
    assert.match((await whyNotCancel(api, await seen()))!, why);
    await assert.rejects(cancel(), why);
    assert.deepEqual([cancelled, logbook.list().length], [[], 0]);
  }
  const { cancel } = setUp({}, new FullLogbook());
  await assert.rejects(cancel(), full);
  await assert.rejects(setUp({ other: true }).cancel(), /RE-7/);
  const shown = await setUp().seen();
  await assert.rejects(setUp({ version: 2 }).cancel('', Promise.resolve(shown)), /inzwischen geändert/);
  assert.deepEqual(cancelled, []);
});

test('ganz gutgeschrieben oder ausgebucht führt Lexware als bezahlt, mehr gutzuschreiben gibt es dann nicht', async () => {
  const item = (paymentItemType: string, amount: number) => ({ paymentItemType, amount });
  const check = async (next: Fake, cents: number) => { const { api, seen } = setUp(next), invoice = await seen(); return [await whyNotCredit(api, invoice, cents), await whyNotCancel(api, invoice), invoice.receivedCents]; };
  const all = await check({ status: 'paid', openAmount: 0, items: [item('partPaymentCreditNote', 119)] }, 11900);
  assert.match(all[0] as string, /schon ganz gutgeschrieben/); assert.match(all[1] as string, /Davon sind schon 119,00.€ gutgeschrieben/); assert.equal(all[2], 0);
  const part = await check({ openAmount: 0, status: 'paid', items: [item('partPaymentCreditNote', 50), item('manualPayment', 69)] }, 11900);
  assert.match(part[0] as string, /Möglich sind noch 69,00.€/); assert.equal(part[2], 6900);
  const lost = await check({ status: 'paid', openAmount: 0, items: [item('irrecoverableReceivable', 119)] }, 5000);
  assert.match(lost[0] as string, /ausgebucht/); assert.match(lost[1] as string, /schon ausgebucht/);
  assert.equal((await check({ status: 'paid', openAmount: 0, items: [item('manualPayment', 119)] }, 5000))[0], undefined);
});

test('lehnt Lexware ab, ist es gescheitert, schweigt es, ist es unklar', async () => {
  const refused = await setUp({ refuses: true }).cancel();
  assert.deepEqual([refused.outcome, refused.detail], ['failed', 'Lexware lehnt es ab: Der weitergeführte Beleg GS-1 muss zuerst gelöscht oder storniert werden.']);
  const silent = await setUp({ silent: true }).cancel();
  assert.equal(silent.outcome, 'unclear');
});

test('die neue Rechnung ist eine Kopie mit Verweis und dem alten Leistungsdatum', async () => {
  const { follow, logbook } = setUp({ status: 'voided' });
  assert.deepEqual(await follow({ kind: 'copy' }), { outcome: 'done', detail: '' });
  const [{ path, body }] = posted as [typeof posted[number]];
  assert.equal(path, '/invoices');
  assert.equal(body.introduction, 'Diese Rechnung ersetzt die stornierte Rechnung RE-7 vom 01.12.2026.');
  assert.deepEqual([body.shippingConditions, body.remark, (body.lineItems as object[]).length], [{ shippingType: 'service', shippingDate: '2026-11-30' }, 'Vielen Dank', 1]);
  assert.deepEqual(pendingThen, [1]);
  assert.match(showEntry(logbook.list()[0]!), /neu für RE-7.*\n {2}Rechnung als Entwurf/);
  await assert.rejects(setUp().follow({ kind: 'copy' }), /nicht storniert/);
});

test('eine Gutschrift hängt an der offenen Rechnung, an einer bezahlten nicht', async () => {
  for (const [next, path] of [[{}, '/credit-notes?precedingSalesVoucherId=r-7'], [{ status: 'paid' }, '/credit-notes']] as [Fake, string][]) {
    const { follow } = setUp(next);
    assert.equal((await follow({ kind: 'credit', grossCents: 5000 })).outcome, 'done');
    assert.equal(posted[0]!.path, path);
    assert.deepEqual(posted[0]!.body.lineItems, [{ type: 'custom', name: 'Teilgutschrift zur Rechnung RE-7', quantity: 1, unitName: 'pauschal', unitPrice: { currency: 'EUR', netAmount: 42.02, taxRatePercentage: 19 } }]);
  }
  await setUp({ taxType: 'gross' }).follow({ kind: 'credit', grossCents: 5000 });
  assert.equal((posted[0]!.body.lineItems as { unitPrice: { grossAmount: number } }[])[0]!.unitPrice.grossAmount, 50);
  await setUp({ draftTotal: 119 }).follow({ kind: 'credit', grossCents: 11900 });
  assert.equal((posted[0]!.body.lineItems as { name: string }[])[0]!.name, 'Beratung');
});

test('zu viel, mehrere Steuersätze oder ein Entwurf: keine Gutschrift', async () => {
  for (const [next, cents, why] of [[{}, 12000, /lautet nur über 119,00/], [{ openAmount: 40 }, 5000, /Offen sind nur noch 40,00/], [{ rates: [7, 19] }, 5000, /mehrere Steuersätze/], [{ status: 'draft' }, 5000, /noch ein Entwurf/], [{ status: 'voided' }, 5000, /storniert/]] as [Fake, number, RegExp][]) {
    const { api, seen, follow } = setUp(next);
    assert.match((await whyNotCredit(api, await seen(), cents))!, why);
    await assert.rejects(follow({ kind: 'credit', grossCents: cents }), why);
    assert.deepEqual(posted, []);
  }
  const { api, seen } = setUp({ rates: [7, 19] });
  assert.equal(await whyNotCredit(api, await seen(), 11900), undefined, 'ganz geht auch mit mehreren Steuersätzen');
});

test('nach einem offenen Ausgang legt er nicht sofort noch einmal an, eine klare Absage sperrt nicht', async () => {
  const credit = { kind: 'credit', grossCents: 5000 } as const;
  const lost = setUp({ post: () => { throw new Error('Zeitüberschreitung'); } });
  assert.equal((await lost.follow(credit)).outcome, 'unclear');
  await assert.rejects(lost.follow(credit), /eben schon versucht/);
  assert.equal(posted.length, 1);
  const refused = setUp({ post: () => { throw new LexwareError('Lexware nimmt das so nicht an.', 406); } });
  assert.equal((await refused.follow(credit)).outcome, 'failed');
  assert.equal((await refused.follow(credit)).outcome, 'failed');
  const wrong = await setUp({ draftTotal: 50.01 }).follow(credit);
  assert.deepEqual([wrong.outcome, /50,01.€ statt 50,00/.test(wrong.detail)], ['unclear', true]);
});

test('was bei Nettopreisen nie herauskommt, sagt er vorher und nennt die nächsten Beträge', async () => {
  const { api, seen, follow } = setUp();
  assert.match((await whyNotCredit(api, await seen(), 1500))!, /Möglich sind 14,99\s€ oder 15,01\s€/);
  await assert.rejects(follow({ kind: 'credit', grossCents: 1500 }), /Nettopreise/);
  assert.deepEqual(posted, []);
  const gross = setUp({ taxType: 'gross' });
  assert.equal(await whyNotCredit(gross.api, await gross.seen(), 1500), undefined);
});

test('die Einleitung der stornierten Rechnung bleibt, der Verweis steht davor, auch beim zweiten Mal', async () => {
  for (const introduction of ['Ihre Bestellung 4711', 'Diese Rechnung ersetzt die stornierte Rechnung RE-6 vom 30.11.2026.\nIhre Bestellung 4711']) {
    await setUp({ status: 'voided', introduction }).follow({ kind: 'copy' });
    assert.equal(posted[0]!.body.introduction, 'Diese Rechnung ersetzt die stornierte Rechnung RE-7 vom 01.12.2026.\nIhre Bestellung 4711');
  }
});
