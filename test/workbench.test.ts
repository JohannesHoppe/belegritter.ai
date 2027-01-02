import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { LexwareError, Stopped } from '../src/lexware/publicApi.ts';
import { bakery } from '../testdaten/betriebe/baeckerei.ts';
import { bill, type Business } from '../src/practice/business.ts';
import { Live } from '../src/server/live.ts';
import { PracticeLexware } from '../src/practice/practiceLexware.ts';
import { practise } from './fixtures/practise.ts';
import type { LiveEvent } from '../src/server/protocol.ts';
import { Workbench } from '../src/server/workbench.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { testFolder } from './fixtures/testFolder.ts';

const user = { kind: 'user', device: 'desktop' } as const;

const open = (t: TestContext, business?: Business) => practise(t, business ? { business } : {});

/** Hält an, sobald der genannte Schritt beginnt, also nach dem Ja und vor dem Schreiben. */
function stopAt(live: Live, text: RegExp): () => void {
  return live.subscribe((event: LiveEvent) => {
    if (event.type === 'activity' && !event.activity.running?.stopping && event.activity.steps.some((s) => s.state === 'running' && text.test(s.text))) live.stop();
  });
}

test('ein Stopp nach dem Ja, aber vor dem Schreiben: Es ändert sich nichts, an keiner Stelle', async (t) => {
  const { live, workbench } = await open(t);
  const read = await workbench.begin({ job: 'readTransactions' });
  assert.ok(read.ok, [read.text, ...read.problems].join(' '));
  const row = (name: string) => workbench.transactions().find((r) => r.name.startsWith(name))!;
  const before = workbench.log().length;
  const cinema = row('Kino').id;
  const [part] = workbench.splittable([500], (l) => l.name.startsWith('Kistenwerk'));
  const offer = { id: workbench.sources('invoice')[0]!.id, type: 'quotation' } as const;
  const { grossCents } = await workbench.viewSource(offer, 'invoice');
  const writes: [string, RegExp, () => Promise<unknown>][] = [
    ['Umsatz bestätigen', /als privat/, () => workbench.confirmTransaction(cinema, row('Kino').match!.message)],
    ['Teil privat', /als privat/, () => workbench.splitPrivate(part!.id, 500, part!.wholeCents)],
    ['Rechnung aus Angebot', /Ich lese|Ich sehe/, () => workbench.carryForward(offer, 'invoice', grossCents)],
    ['Erinnerung', /Ich lese|Ich sehe/, () => workbench.remind('rechnung-1')],
  ];
  for (const [what, step, write] of writes) {
    const off = stopAt(live, step);
    await assert.rejects(write(), Stopped, what);
    off();
    assert.equal(workbench.log().length, before, what);
  }
  assert.notEqual(row('Kino').state, 'assigned');
  // Danach geht dasselbe wieder.
  await workbench.confirmTransaction(cinema, row('Kino').match!.message);
  assert.equal(row('Kino').state, 'assigned');
});

test('im Auftrag Zugeordnetes steht als eigene Entscheidung im Logbuch, Bestätigtes als die des Nutzers', async (t) => {
  const { workbench } = await open(t);
  const outcome = await workbench.begin({ job: 'linkTransactions' });
  assert.ok(outcome.ok, outcome.text);
  const linked = workbench.log();
  assert.ok(linked.length > 0);
  assert.deepEqual([...new Set(linked.map((e) => e.by))], ['match']);
  const { id, match } = workbench.transactions().find((r) => r.name.startsWith('Stromkreis'))!, before = workbench.log().length;
  await assert.rejects(workbench.confirmTransaction(id, 'Passt zu einem anderen Beleg.'), /inzwischen etwas anderes/);
  assert.equal(workbench.log().length, before, 'das Ja gilt nur dem, was zu sehen war');
  await workbench.confirmTransaction(id, match!.message);
  assert.equal(workbench.log()[0]!.by, 'user');
});

test('Erfundenes aus der Übung bleibt nicht im Verlauf stehen', async (t) => {
  const { live, workbench, close } = await open(t);
  await workbench.begin({ job: 'readTransactions' });
  assert.ok(live.activity.steps.length > 0);
  await close();
  assert.deepEqual([live.activity.steps, live.lastNote, live.activity.browserOpen], [[], undefined, false]);
});

/** Nur was `begin` und das Logbuch brauchen. */
function bare(t: TestContext, work: (tools: { live: Live; logbook: Logbook }) => Promise<void>) {
  const live = new Live(), logbook = new Logbook(':memory:');
  t.after(() => logbook.close());
  const workbench = new Workbench({ live, logbook, loadReading: () => work({ live, logbook }), checkReading: () => {} } as unknown as ConstructorParameters<typeof Workbench>[0]);
  return { live, logbook, workbench, run: () => workbench.begin({ job: 'loadReading' }) };
}

test('auch nach sehr vielen Schritten fehlt im Ergebnis keiner, der nicht ging', async (t) => {
  const { run } = bare(t, async ({ live }) => {
    live.note('local', 'Der erste Beleg ging nicht.', 'failed');
    for (let i = 0; i < 300; i++) live.note('local', `Schritt ${i}`);
  });
  assert.deepEqual((await run()).problems, ['Der erste Beleg ging nicht.']);
  assert.deepEqual((await run()).problems, ['Der erste Beleg ging nicht.'], 'nichts aus dem Lauf davor');
});

test('ein Stopp verschweigt nicht, was dabei unklar blieb', async (t) => {
  const intent = { bankAccounts: ['Geschäftskonto'], subject: 'Geschäftskonto', trigger: user, reason: 'Neue Umsätze von der Bank.' };
  const unsure = bare(t, async ({ live, logbook }) => {
    logbook.conclude(logbook.intend(intent), 'unclear', 'Das Fenster ist zu.');
    live.stop();
    throw new Error('Target closed');
  });
  const result = await unsure.run();
  assert.deepEqual([result.ok, result.stopped], [false, true]);
  assert.match(result.text, /^Angehalten\. Unklar ist.*Geschäftskonto.*Sieh bitte in Lexware nach/);
  const clean = await bare(t, async ({ live }) => { live.stop(); throw new Error('Target closed'); }).run();
  assert.deepEqual([clean.ok, clean.stopped, clean.text], [true, true, 'Angehalten. Ich mache nichts weiter.']);
});

test('wie eine unklare Änderung ausging, sagt der Nutzer genau einmal, und danach ist nichts mehr gesperrt', async (t) => {
  const { logbook, workbench } = bare(t, async () => {});
  const state = { status: 'unchecked', grossCents: 3990, contact: 'Turmfunk', items: [] };
  for (const [happened, outcome] of [[true, 'done'], [false, 'failed']] as const) {
    const id = logbook.intend({ voucherId: 'a', subject: 'Turmfunk', before: state, after: { ...state, status: 'open' }, trigger: user, reason: 'Test' });
    logbook.conclude(id, 'unclear', 'Keine Antwort.');
    await workbench.settleEntry(id, happened);
    const entry = logbook.list().find((e) => e.id === id)!;
    assert.deepEqual([entry.outcome, logbook.unresolved()], [outcome, []]);
    assert.match(entry.detail!, /^Du hast in Lexware nachgesehen/);
    await assert.rejects(workbench.settleEntry(id, !happened), /nichts mehr zu klären/);
  }
  await assert.rejects(workbench.settleEntry(99, true), /nichts mehr zu klären/);
});

test('eine Runde sieht sich neue Belege an, jeden nur einmal, und öffnet kein Fenster', async (t) => {
  const { live, workbench } = await open(t);
  const first = await workbench.round();
  assert.deepEqual([first.ok, first.stopped], [true, false]);
  assert.equal(first.asked, workbench.questions().length);
  assert.ok(first.asked > 0 && workbench.receipts().some((r) => r.state === 'booked'));
  const booked = workbench.log().length;
  const again = await workbench.round();
  assert.deepEqual([again.ok, again.asked, workbench.log().length], [true, 0, booked]);
  assert.equal(live.activity.browserOpen, false);
});

test('zwei neue Rechnungen desselben Handwerkers zählen für die Bauabzugsteuer zusammen, sobald er beide gelesen hat', async (t) => {
  const painter = { supplier: 'Malerei Pinselstrich', address: 'Farbweg 1, 10001 Beispielstadt', iban: 'DE13123456780000012004' };
  const hints = async (waiting: Business['waiting']) => {
    const { workbench } = await open(t, { ...bakery, waiting });
    const looked = await workbench.begin({ job: 'previewReceipts' });
    assert.ok(looked.ok, [looked.text, ...looked.problems].join(' '));
    return (await workbench.pitfalls()).filter((p) => p.topic === 'bauabzugsteuer').map((p) => p.text.replace(/\s/g, ' '));
  };
  const first = bill(painter, 9, 'PS-1', 'Malerarbeiten im Verkaufsraum', 250000), second = bill(painter, 3, 'PS-2', 'Malerarbeiten in der Backstube', 240000);
  assert.deepEqual(await hints([first]), []);
  const [both, ...more] = await hints([first, second]);
  assert.match(both ?? '', /Malerei Pinselstrich.*im Jahr 2026 schon 5\.831,00 €/);
  assert.equal(more.length, 0);
});

test('was auf einem Beleg steht, führt nach dem Lesen zum passenden Hinweis', async (t) => {
  const { workbench } = await open(t, { ...bakery, waiting: [bill({ supplier: 'Fitness Hantelwerk', address: 'Sportweg 1, 10001 Beispielstadt', iban: 'DE13123456780000012004' }, 3, 'FH-1', 'Mitgliedschaft Dezember', 3000)] });
  const looked = await workbench.begin({ job: 'previewReceipts' });
  assert.ok(looked.ok, looked.text);
  assert.ok((await workbench.pitfalls()).some((p) => p.topic === 'fitnessstudio'));
});

test('ein echter Fehler bleibt auch nach einem Stopp ein Fehler, und ein Stopp allein ist keiner', async (t) => {
  const refused = await bare(t, async ({ live }) => { live.stop(); throw new LexwareError('Der Schlüssel gilt nicht mehr.', 401); }).run();
  assert.deepEqual([refused.ok, refused.stopped, refused.text], [false, false, 'Der Schlüssel gilt nicht mehr.']);
  const calm = await bare(t, async ({ live }) => { live.stop(); await live.step('api', 'Ich sehe mir einen Beleg an.', async () => live.mayContinue()); }).run();
  assert.deepEqual([calm.ok, calm.problems], [true, []]);
});

test('jeder Beleg lässt sich ansehen, auch Rechnungen, Angebote und das, wonach er fragt', async (t) => {
  const { workbench } = await open(t);
  await workbench.begin({ job: 'bookReceipts' });
  const all = workbench.documentsLike(() => true);
  assert.ok(new Set(all.map((e) => e.type)).size > 1);
  for (const { id, type } of all) {
    const view = await workbench.viewDocument(id);
    assert.ok(view.title && view.type !== 'Beleg' && view.state, `${type} hat Angaben in Worten`);
    if (view.files === 0) { assert.ok(view.why, type); continue; }
    const { bytes, type: kind } = await workbench.documentFile(id, 0);
    assert.ok(['application/pdf', 'image/jpeg', 'image/png'].includes(kind) && bytes.length > 0, type);
  }
  assert.ok(workbench.questions().length > 0);
  for (const q of workbench.questions()) assert.ok((await workbench.viewDocument(q.receipt)).title);
  await assert.rejects(workbench.viewDocument('gibt-es-nicht'), /finde ich in Lexware nicht/);
  await assert.rejects(workbench.documentFile(all[0]!.id, 40), /gibt es an dem Beleg nicht mehr/);
});

/** Beim ersten Schreiben während des genannten Schritts geht etwas schief. */
function failsOnce(t: TestContext, live: Live, step: RegExp, error: Error): () => boolean {
  const may = live.mayContinue.bind(live);
  let failed = false;
  t.mock.method(live, 'mayContinue', () => {
    may();
    if (!failed && live.activity.steps.some((s) => s.state === 'running' && step.test(s.text))) { failed = true; throw error; }
  });
  return () => failed;
}

test('fällt nach dem ersten Teil das Internet aus, bucht er danach nur den Rest', async (t) => {
  const { live, workbench } = await open(t);
  await workbench.begin({ job: 'readTransactions' });
  const [part] = workbench.splittable([500], (l) => l.name.startsWith('Kistenwerk'));
  const cut = failsOnce(t, live, /als Tilgung/, new TypeError('fetch failed'));
  await workbench.splitLoan(part!.id, 500, part!.wholeCents);
  assert.equal(cut(), true);
  assert.equal((await workbench.viewAssigned(part!.id)).length, 2);
  assert.equal(workbench.transactions().find((r) => r.id === part!.id)!.state, 'assigned');

  const fees = workbench.withoutReceipt((l) => l.cents === -890), later = failsOnce(t, live, new RegExp(fees[1]!.date.split('-').reverse().join('.')), new TypeError('fetch failed'));
  assert.deepEqual(await workbench.bookTogether(fees.map((l) => l.id), 'Nebenkosten des Geldverkehrs'), { done: 2 });
  assert.equal(later(), true);
});

test('geht der Rest gar nicht, sagt er, was schon gebucht ist', async (t) => {
  const { live, workbench } = await open(t);
  await workbench.begin({ job: 'readTransactions' });
  const [part] = workbench.splittable([500], (l) => l.name.startsWith('Kistenwerk'));
  failsOnce(t, live, /als Tilgung/, new Error('Lexware zeigt etwas anderes.'));
  await assert.rejects(workbench.splitLoan(part!.id, 500, part!.wholeCents), /^Refused: Gebucht sind erst 5,00.€ Zinsen\. Lexware zeigt etwas anderes|^Error: Gebucht sind erst 5,00.€ Zinsen/);
});

test('beginnt das Vorbereiten von Überweisungen nach einer Störung von vorn, zählt nur der letzte Anlauf', async (t) => {
  const live = new Live(), logbook = new Logbook(':memory:'), asked: string[] = [];
  t.after(() => logbook.close());
  // Eine Seite ohne Betrieb darauf, wie bei einem Konto ohne Namen.
  const spot = { or: () => spot, first: () => spot, filter: () => spot, waitFor: async () => {}, count: async () => 0, evaluate: async () => '' };
  const page = { goto: async () => undefined, url: () => 'https://app.example/', locator: () => spot, waitForResponse: async () => ({}) };
  const api = { get: async (path: string) => {
    asked.push(path);
    if (path === '/vouchers/b' && asked.filter((p) => p === path).length === 1) throw new TypeError('fetch failed');
    return { voucherStatus: 'paid' };
  } };
  const workbench = new Workbench({ live, logbook, api, page: async () => page, permissions: { mayWork: () => true }, recovery: { pausesMs: [5] } } as unknown as ConstructorParameters<typeof Workbench>[0]);
  const order = (voucherId: string, supplier: string) => ({ voucherId, supplier, transfer: { recipient: supplier, iban: '', cents: 100, purpose: '' } });
  const { done, problems } = await workbench.prepareTransfers([order('a', 'Turmfunk'), order('b', 'Kistenwerk')]);
  assert.deepEqual(asked.filter((p) => p.startsWith('/vouchers')), ['/vouchers/a', '/vouchers/b', '/vouchers/a', '/vouchers/b']);
  assert.deepEqual([done, problems.map((p) => p.split(':')[0])], [0, ['Turmfunk', 'Kistenwerk']]);
});

test('wer eben als Kontakt gelesen wurde, ist sofort geschützt', async (t) => {
  const logbook = new Logbook(':memory:'), people = [{ id: '1', archived: false, person: { firstName: 'Zita', lastName: 'Amboss' } }];
  t.after(() => logbook.close());
  const workbench = new Workbench({ live: new Live(), logbook, api: { get: async () => ({ content: people, last: true, totalPages: 1 }) }, questions: { open: () => [], left: () => [] } } as unknown as ConstructorParameters<typeof Workbench>[0]);
  const names = async () => (await workbench.names()).map((n) => n.name);
  assert.deepEqual(await names(), ['Zita Amboss']);
  people.push({ id: '2', archived: false, person: { firstName: 'Emil', lastName: 'Tannenzapfen' } });
  await workbench.contactCards();
  assert.deepEqual(await names(), ['Zita Amboss', 'Emil Tannenzapfen']);
});

test('zwei gleich hohe Einzahlungen kurz nacheinander: Jede hat ihren eigenen Eintrag in der Kasse', async (t) => {
  const deposit = (daysAgo: number) => ({ daysAgo, name: 'Bareinzahlung', purpose: 'Einzahlung Automat', cents: 50000 }), out = { category: 'Geldtransit', note: 'Zur Bank gebracht', cents: -50000 };
  const { workbench } = await open(t, { ...bakery, transactions: [deposit(8), deposit(5)], cash: { openingCents: 200000, entries: [{ daysAgo: 8, ...out }] } });
  await workbench.begin({ job: 'readTransactions' });
  const [first, second] = workbench.transactions().sort((a, b) => a.date.localeCompare(b.date));
  assert.deepEqual(await workbench.cashSide(first!.id), { date: '2026-12-16', cents: -50000 });
  assert.deepEqual(await workbench.bookTransits([[first!.id]], true), { done: 1 });
  assert.equal(await workbench.cashSide(second!.id), undefined, 'der Eintrag gehört zur ersten');
  assert.deepEqual(await workbench.bookTransits([[second!.id]], true), { done: 1 });
  assert.equal((await workbench.cashBook()).balance, 200000 - 2 * 50000);
});

test('nach Stopp und Weiter gilt das Ja zu einer Rückfrage weiter, nach Verwerfen steht der Vorschlag wieder da', async (t) => {
  for (const goOn of [true, false]) {
    const { live, workbench } = await open(t);
    await workbench.begin({ job: 'bookReceipts' });
    const { id, receipt } = workbench.questions().find((q) => q.proposal && !q.needsMeal)!;
    const booked = () => workbench.log().filter((e) => e.outcome === 'done').length, before = booked();
    let halted = false;
    const off = live.subscribe((event) => {
      // Die Frage ist schon geschlossen, geschrieben ist noch nichts.
      if (halted || event.type !== 'activity' || !event.activity.steps.some((s) => s.state === 'running' && s.channel === 'api') || workbench.questions().some((q) => q.receipt === receipt)) return;
      halted = true;
      live.pause();
      setTimeout(() => { if (goOn) live.resume(); else live.stop(); }, 5);
    });
    const answered = workbench.answer(id, { answer: 'book' });
    if (goOn) await answered; else await assert.rejects(answered);
    off();
    assert.equal(halted, true);
    const again = workbench.questions().find((q) => q.receipt === receipt);
    assert.deepEqual([booked() > before, again === undefined], [goOn, goOn]);
    if (!goOn) assert.ok(again!.proposal, 'nichts gebucht, also gilt der Vorschlag weiter');
  }
});

test('den neuen Stand holt er noch in der Aufgabe, damit nichts anderes mit alten Zeilen arbeitet', async (t) => {
  const { live, workbench } = await open(t);
  await workbench.begin({ job: 'readTransactions' });
  const { balance, entries } = await workbench.cashBook(), loose: string[] = [];
  assert.ok(balance > 0);
  live.subscribe((event) => { if (event.type === 'activity' && !live.busy) loose.push(...event.activity.steps.filter((s) => s.state === 'running').map((s) => s.text)); });
  await workbench.cancelCash(entries.find((e) => e.cents < 0)!, 'Falsch eingetragen');
  assert.deepEqual(loose, []);
});

test('Einnahmen eines Zeitraums zählen Abschläge nicht noch einmal in der Schlussrechnung, und jede liest er nur einmal', async () => {
  const listed = (id: string, voucherType: string, totalAmount: number, voucherDate: string, contactName = 'Burg Zinne') => ({ id, contactName, totalAmount, voucherType, voucherStatus: 'paid', voucherDate, createdDate: `${voucherDate}T10:00:00Z`, archived: false });
  const content = [listed('a', 'downpaymentinvoice', 2380, '2026-04-04'), listed('s', 'invoice', 5950, '2026-05-04'), listed('v', 'invoice', 100, '2026-03-04'), listed('t', 'invoice', 50, '2026-05-05', 'Turmbau')], asked: string[] = [];
  const api = { get: async (path: string) => {
    if (path === '/profile') return { companyName: 'Elektro', organizationId: 'o' };
    if (path.startsWith('/invoices/')) { asked.push(path); return { totalPrice: { totalTaxAmount: 950 }, closingInvoice: true, claimedGrossAmount: 3570, downPaymentDeductions: [{ receivedTaxAmount: 380 }] }; }
    return { content: path.startsWith('/voucherlist') ? content : [], last: true, totalPages: 1 };
  } };
  const workbench = new Workbench({ live: new Live(), logbook: new Logbook(':memory:'), api, today: () => '2026-12-24', page: () => { throw new Error('Kein Fenster.'); }, permissions: { mayWork: () => false, of: () => undefined }, questions: { open: () => [], left: () => [] } } as unknown as ConstructorParameters<typeof Workbench>[0]);
  await workbench.start();
  const income = async (from: string, to: string) => (await workbench.sums({ from, to })).income;
  assert.deepEqual(await income('2026-01', '2026-12'), { count: 4, cents: 610000 });
  assert.deepEqual(await income('2026-05', '2026-05'), { count: 2, cents: 362000 }, 'der Abschlag zählt in seinem eigenen Monat');
  assert.deepEqual(asked, ['/invoices/s'], 'nur, was nach einem Abschlag an denselben Kunden ging');
});

test('„Bahn“ zählt nicht die Bahnhofsapotheke, und wer unter dem Sammelkontakt steht, zählt mit', async () => {
  const listed = (id: string, contactName: string, totalAmount: number) => ({ id, contactName, totalAmount, voucherType: 'purchaseinvoice', voucherStatus: 'paid', voucherDate: '2026-05-04', createdDate: '2026-05-04T10:00:00Z', archived: false });
  const content = [listed('a', 'Bahn Musterland', 50), listed('b', 'Bahnhofsapotheke', 7), listed('c', 'Sammellieferant', 60)];
  const api = { get: async (path: string) => (path === '/profile' ? { companyName: 'Elektro', organizationId: 'o' } : { content: path.startsWith('/voucherlist') ? content : [], last: true, totalPages: 1 }) };
  const logbook = new Logbook(':memory:');
  logbook.conclude(logbook.intend({ kind: 'booking', voucherId: 'c', subject: 'Tankhof, Nr. 7, 60,00 €', before: {}, after: {}, reason: 'Regel', trigger: user, rules: [] } as unknown as Parameters<Logbook['intend']>[0]), 'done');
  const workbench = new Workbench({ live: new Live(), logbook, api, today: () => '2026-12-24', page: () => { throw new Error('Kein Fenster.'); }, permissions: { mayWork: () => false, of: () => undefined }, questions: { open: () => [], left: () => [] } } as unknown as ConstructorParameters<typeof Workbench>[0]);
  await workbench.start();
  const sums = async (name: string) => { const { expenses, names } = await workbench.sums({ from: '2026-01', to: '2026-12' }, name); return [expenses.cents, names]; };
  assert.deepEqual(await sums('Bahn'), [5000, ['Bahn Musterland']]);
  assert.deepEqual(await sums('Tankhof'), [6000, ['Tankhof']]);
  assert.deepEqual(await sums('Bahnhof'), [700, ['Bahnhofsapotheke']], 'steht der Name nirgends als ganzes Wort, zählt ein Teil');
});

test('nach dem Start klärt sich auch, was schon Tage her ist', async (t) => {
  const api = { get: async (path: string) => (path === '/profile' ? { companyName: 'Elektro', organizationId: 'o' } : path === '/invoices/r1' ? { voucherStatus: 'voided' } : { content: [], last: true, totalPages: 1 }) };
  let now = new Date('2026-12-18T17:00:00Z');
  const logbook = new Logbook(':memory:', () => now), id = logbook.intend({ cancelled: { id: 'r1' }, subject: 'RE-7', reason: 'Falsche Adresse', trigger: user } as unknown as Parameters<Logbook['intend']>[0]);
  now = new Date();
  const workbench = new Workbench({ live: new Live(), logbook, api, inbox: await testFolder(t), today: () => '2026-12-24', page: () => { throw new Error('Kein Fenster.'); }, permissions: { mayWork: () => false, of: () => undefined }, questions: { open: () => [], left: () => [] } } as unknown as ConstructorParameters<typeof Workbench>[0]);
  await workbench.start();
  assert.equal(logbook.entry(id)!.outcome, 'done');
});

test('was der Nutzer während des Hochladens selbst in Lexware bucht, kennt er danach, sonst fiele ein doppelter Beleg nicht auf', async (t) => {
  const inbox = await testFolder(t), listed = (id: string, voucherStatus: string) => ({ id, contactName: 'Turmfunk', totalAmount: 40, voucherType: 'purchaseinvoice', voucherStatus, voucherDate: '2026-12-04', createdDate: new Date().toISOString(), archived: false });
  await writeFile(join(inbox, 'rechnung.pdf'), '%PDF-1.4 %%EOF');
  let content: ReturnType<typeof listed>[] = [];
  const api = {
    get: async (path: string) => (path === '/profile' ? { companyName: 'Elektro', organizationId: 'o' } : { content: path.startsWith('/voucherlist') ? content : [], last: true, totalPages: 1 }),
    // Erst nach dem Abgleich am Ende des Hochladens stehen beide in der Liste, der eigene Beleg des Nutzers zuletzt.
    upload: async () => { setTimeout(() => { content = [listed('selbst', 'open'), listed('neu', 'unchecked')]; }, 500); return { voucherId: 'neu' }; },
  };
  const workbench = new Workbench({ live: new Live(), logbook: new Logbook(':memory:'), api, inbox, today: () => '2026-12-24', page: () => { throw new Error('Kein Fenster.'); }, permissions: { mayWork: () => true, of: () => true }, questions: { open: () => [], left: () => [] } } as unknown as ConstructorParameters<typeof Workbench>[0]);
  await workbench.start();
  const { ok, problems } = await workbench.begin({ job: 'uploadReceipts' });
  assert.ok(ok, problems.join(' '));
  const asked = t.mock.method(api, 'get');
  assert.deepEqual((await workbench.sums({ from: '2026-12', to: '2026-12' })).expenses, { count: 1, cents: 4000 });
  assert.equal(asked.mock.calls.filter(({ arguments: [path] }) => path.startsWith('/voucherlist')).length, 0, 'sums liest die Liste nicht selbst neu');
});

test('berichtigte Tageseinnahmen zählen sofort mit ihrer neuen Umsatzsteuer, auch wenn die Liste noch das alte Änderungsdatum nennt', async (t) => {
  const { get } = PracticeLexware.prototype, none = { at19: 0, at7: 0, untaxed: 0, tips: 0 };
  t.mock.method(PracticeLexware.prototype, 'get', async function (this: PracticeLexware, path: string) {
    const answer = await get.call(this, path);
    if (!path.startsWith('/voucherlist')) return answer;
    const page = answer as { content: object[] };
    return { ...page, content: page.content.map((v) => ({ ...v, updatedDate: '2026-12-23T10:00:00.000+01:00' })) };
  });
  const { workbench } = await open(t, { ...bakery, cash: { openingCents: 1000, entries: [] } });
  const book = async (at7: number) => { await workbench.bookTakings(await workbench.planTakings({ date: '2026-12-23', cash: none, card: { ...none, at7 }, provider: 'Kartenritter' })); };
  const vat = async () => (await workbench.vat(['2026-12'])).incomeTaxCents;
  const before = await vat();
  await book(10700);
  assert.equal(await vat() - before, 700);
  await book(21400);
  assert.equal(await vat() - before, 1400);
});
