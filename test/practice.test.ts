import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { german } from '../src/core/day.ts';
import { tipsCategory } from '../src/core/takings.ts';
import { euro } from '../src/core/decide.ts';
import { checkRule, type Condition } from '../src/core/rules.ts';
import { privateAccount } from '../src/core/privatePayments.ts';
import { feeAccount, isFee, isTaxOffice, taxes, taxOf } from '../src/core/withoutReceipt.ts';
import { readDocument } from '../src/documents/readDocument.ts';
import { lines } from '../src/practice/paper.ts';
import { textPdf } from '../src/documents/textPdf.ts';
import { PracticeLexware } from '../src/practice/practiceLexware.ts';
import { businesses } from '../testdaten/betriebe/alle.ts';
import { bill } from '../src/practice/business.ts';
import { electrician } from '../src/practice/story.ts';
import type { Mailbox } from '../src/mail/gmail.ts';
import { MailSignedOut } from '../src/mail/googleSignIn.ts';
import { servePractice } from '../src/practice/pages.ts';
import { LexwareWindow } from '../src/server/lexwareWindow.ts';
import { Chat } from '../src/server/chat.ts';
import { Live } from '../src/server/live.ts';
import { Workbench } from '../src/server/workbench.ts';
import { ChatStore } from '../src/storage/chatStore.ts';
import { FollowUpStore } from '../src/storage/followUpStore.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { MailStore } from '../src/storage/mailStore.ts';
import { NoteStore } from '../src/storage/noteStore.ts';
import { PermissionStore } from '../src/storage/permissionStore.ts';
import { QuestionStore } from '../src/storage/questionStore.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';
import { TextStore } from '../src/storage/textStore.ts';
import { openPractice } from '../src/server/practice.ts';
import type { Order } from '../src/core/orders.ts';
import type { Job, TransactionRow } from '../src/server/protocol.ts';

const today = '2026-12-24';

test('was erst später eintrifft, kommt genau einmal dazu, der neueste Umsatz zuerst', async () => {
  let minutes = 0;
  const bill = electrician.inFolder[0]!, line = { daysAgo: 0, name: 'Musterpost Kurier GmbH', purpose: bill.number, cents: -1999 };
  const lexware = new PracticeLexware({ business: { ...electrician, later: [{ afterMinutes: 5, papers: [bill], transactions: [line] }] }, today, read: async () => '', pauseMs: 0, now: () => minutes * 60_000 });
  const seen = async () => [(await lexware.get<{ content: { voucherNumber?: string }[] }>('/voucherlist')).content.filter((v) => v.voucherNumber === bill.number).length, lexware.lines.length - electrician.transactions.length];
  assert.deepEqual(await seen(), [0, 0]);
  minutes = 5;
  assert.deepEqual([await seen(), await seen(), lexware.lines[0]!.name], [[1, 1], [1, 1], line.name]);
});

test('jeder Beleg behält seine Steuersätze, auch die längst gebuchten', async () => {
  const booked = { paper: { ...electrician.inFolder[0]!, positions: [{ text: 'Mehl', netCents: 10000, taxPercent: 7 }, { text: 'Tüten', netCents: 1000, taxPercent: 19 }] }, category: 'Wareneinkauf' };
  const lexware = new PracticeLexware({ business: { ...electrician, booked: [booked] }, today, read: async () => '', pauseMs: 0 });
  const { voucherItems } = await lexware.get<{ voucherItems: unknown }>(`/vouchers/${lexware.known()[0]!.voucherId}`);
  assert.deepEqual(voucherItems, [{ amount: 107, taxAmount: 7, taxRatePercent: 7, categoryId: 'Wareneinkauf' }, { amount: 11.9, taxAmount: 1.9, taxRatePercent: 19, categoryId: 'Wareneinkauf' }]);
});

test('wird die Zuordnung gelöst, steht auch eine Gutschrift wieder zur Wahl', async () => {
  const lexware = new PracticeLexware({ today, read: async () => '', pauseMs: 0 }), line = lexware.lines.find((l) => l.cents > 0)!;
  const { id } = await lexware.post<{ id: string }>('/vouchers', { type: 'purchasecreditnote', voucherStatus: 'open', voucherNumber: 'GS-1', voucherDate: today, totalGrossAmount: 10, totalTaxAmount: 1.6, taxType: 'gross', voucherItems: [] });
  const offered = () => lexware.payable(line.cents).some((p) => p.number === 'GS-1'), state = async () => (await lexware.get<{ voucherStatus: string }>(`/vouchers/${id}`)).voucherStatus;
  assert.equal(offered(), true);
  lexware.assign(line.id, ['GS-1']);
  assert.deepEqual([offered(), await state()], [false, 'paidoff']);
  lexware.release(line.id);
  assert.deepEqual([offered(), await state()], [true, 'open']);
});

test('Kassenbuch: Barzahlung mit Beleg, Einlage ohne Beleg, und mehr als drin ist geht nicht hinaus', async (t) => {
  const live = new Live();
  const cash = { openingCents: 10000, entries: [{ daysAgo: 3, category: 'Porto', note: 'Briefmarken', cents: -950 }] };
  const { workbench, close } = await openPractice({ business: { ...electrician, cash }, live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  assert.deepEqual([(await workbench.cashBook()).balance, (await workbench.cashBook()).entries.map((e) => [e.date, e.name, e.cents])], [9050, [['2026-12-21', 'Porto', -950]]]);
  const put = (cents: number, what: { voucherId: string } | { category: string; note: string }) => workbench.enterCash({ date: today, cents, for: what });
  const [bill] = workbench.receiptsLike((e) => e.number === electrician.unpaid[0]!.paper.number);
  await assert.rejects(put(-23800, { voucherId: bill!.id }), /waren nur 90,50.€ in der Kasse/);
  await put(700, { category: 'Privateinlagen', note: 'Vertippt' });
  const buttons = () => workbench.log().map((r) => r.cash);
  assert.deepEqual(buttons(), [true], 'im Logbuch steht der Knopf zum Stornieren');
  await workbench.cancelCash((await workbench.cashBook()).entries.find((e) => e.cents === 700)!, 'Falsch eingetragen');
  assert.deepEqual(buttons(), [undefined, undefined]);
  await put(20000, { category: 'Privateinlagen', note: 'Wechselgeld' });
  await put(-23800, { voucherId: bill!.id });
  assert.equal((await workbench.cashBook()).balance, 5250);
  await assert.rejects(put(-1000, { category: 'Porto', note: 'Briefmarken' }), /Dafür braucht es einen Beleg/);
});

test('zu einem Angebot nennt er Menge und Einzelpreis, zu einem Eingangsbeleg nichts', async (t) => {
  const { workbench, close } = await openPractice({ live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const [quote] = workbench.documentsLike((e) => e.type === 'quotation'), [bill] = workbench.documentsLike((e) => e.type === 'purchaseinvoice');
  assert.match((await workbench.soldItems(quote!.id)).join('\n'), /^Position: \d.*, je [\d.,]+.€$/m);
  assert.deepEqual(await workbench.soldItems(bill!.id), []);
});

test('ein Rundgang durch den Übungsbetrieb: hochladen, buchen, fragen, verknüpfen, erinnern', async (t) => {
  const live = new Live();
  const { workbench, close } = await openPractice({ live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const run = async (job: Job) => { workbench.begin({ job }); while (live.busy) await new Promise((r) => setTimeout(r, 20)); };
  const failed = () => live.activity.steps.filter((s) => s.state === 'failed').map((s) => s.text);
  assert.deepEqual([workbench.overview().stage, workbench.overview().open], ['practice', { receipts: 6, questions: 0, transactions: 0, left: 0 }]);

  await run('uploadReceipts');
  assert.deepEqual([(await workbench.inbox()).waiting, workbench.overview().open.receipts], [[], 7]);
  // Dieselbe Datei noch einmal: Er erkennt sie wieder und sagt es.
  const { folder } = await workbench.inbox();
  const [done] = await readdir(join(folder, 'erledigt'));
  await copyFile(join(folder, 'erledigt', done!), join(folder, 'noch einmal.pdf'));
  const twice = await workbench.begin({ job: 'uploadReceipts' });
  assert.match(twice.text, /^Einen Beleg habe ich früher schon hochgeladen und nur einsortiert\. 0 Belege sind neu/);
  assert.deepEqual([(await workbench.inbox()).waiting, workbench.overview().open.receipts], [[], 7]);
  await run('bookReceipts');
  assert.deepEqual(workbench.receipts().filter((r) => r.state === 'booked').map((r) => r.number).sort(), ['FK-705', 'TT-4105']);
  const doubts = workbench.questions().map((q) => `${q.number}: ${q.doubts.join(' ')}`).join('\n');
  assert.equal(workbench.overview().open.fraud, 1, 'die fremde Bankverbindung steht schon in der Übersicht');
  for (const expected of [/TT-4106: .*ungewöhnlich/, /DE-55080: .*möglicher Betrug/, /DE-55072: .*Zu wenig Vergleich/, /RW-1301: .*noch keine Regel/, /RP-884: Bisher steht .* immer unter „Porto“/]) assert.match(doubts, expected);
  const book = workbench.questions().find((q) => q.number === 'DE-55072')!;
  assert.deepEqual(book.proposal?.map((s) => s.category), ['Materialeinkauf', 'Zeitschriften/Bücher']);
  await workbench.answer(book.id, { answer: 'book' });
  const old = (when: Condition) => workbench.bookedBefore([{ type: 'ask', name: 'Kanzlei', text: 'Vorher hat die Kanzlei gebucht.', when }]).map((r) => r.number);
  assert.equal(old({ before: today }).length, 3, 'das hat vielleicht schon die Kanzlei gebucht');
  assert.deepEqual([old({ before: '2020-01-01' }), old({ before: today, suppliers: ['Mustertel'] }), old({ suppliers: ['Mustertel'] })], [[], ['TT-4105'], []]);
  // Danach zählt „gerade gebucht“ nur, was der nächste Durchgang bucht. Auf der Belegseite steht weiter alles.
  assert.deepEqual(workbench.justBooked().length, 3);
  await run('bookReceipts');
  assert.deepEqual([workbench.justBooked(), workbench.receipts().filter((r) => r.state === 'booked').length], [[], 3]);

  await run('suggestRules');
  assert.ok(workbench.suggestions().some((s) => s.source === 'books' && /Musterpost/.test(s.text)));

  // Die Umsatzsteuer für mehrere Monate ist die Summe der einzelnen, und der Monatsbericht nennt dieselbe Zahl.
  const months = workbench.reports().months.slice(0, 2);
  const single = [];
  for (const m of months) single.push(await workbench.vat([m]));
  const both = await workbench.vat(months);
  assert.ok(both.count > 0);
  assert.deepEqual([both.count, both.vatCents], [single.reduce((n, v) => n + v.count, 0), single.reduce((n, v) => n + v.vatCents, 0)]);
  await workbench.begin({ job: 'readMonth', month: months[0]! });
  assert.equal(workbench.reports().month!.vatCents, single[0]!.vatCents);
  // Eigene Rechnungen kommen mit ihrer Datei in die Mappe.
  await workbench.begin({ job: 'collectBinder', binder: { from: months.at(-1)!, to: months[0]!, kind: 'income' } });
  const { binder: income } = workbench.reports();
  assert.ok(income!.count > 0 && income!.incomeCents! > 0);
  assert.deepEqual([income!.withoutFile, income!.expenseCents], [[], undefined]);

  // „Diese Regel war falsch“: erst zeigen, was sie gebucht hat, dann ändern, dann jede Buchung einzeln vorlegen.
  const [advisor, ...more] = workbench.bookRules('Zahlemann');
  assert.deepEqual(more, []);
  const open = workbench.questions().length;
  const fix = await workbench.planRuleFix(advisor!.id, 'Porto');
  assert.deepEqual([fix.booked.length, fix.fixed?.type === 'book' && fix.fixed.category, workbench.bookRules('Zahlemann')[0]!.text], [1, 'Porto', advisor!.text]);
  assert.match(fix.booked[0]!, /FK-705/);
  workbench.fixRule(fix);
  assert.throws(() => workbench.fixRule(fix), /inzwischen geändert/);
  await run('reviewBookings');
  assert.deepEqual([workbench.questions().length, workbench.questions().find((q) => q.number === 'FK-705')!.proposal![0]!.category], [open + 1, 'Porto']);
  // Doch richtig gewesen: Zurückgeändert, erledigt sich die Rückfrage von selbst.
  workbench.fixRule(await workbench.planRuleFix(advisor!.id, 'Buchführungskosten'));
  await run('reviewBookings');
  assert.equal(workbench.questions().length, open);

  await run('linkTransactions');
  const rows = (): Record<string, TransactionRow> => Object.fromEntries(workbench.transactions().map((r) => [r.name.split(' ')[0], r]));
  assert.deepEqual(Object.values(rows()).map((r) => [r.state, r.confirm, r.missing]), [
    ['assigned', undefined, undefined], ['assigned', undefined, undefined], ['assigned', undefined, undefined], ['open', 'discount', undefined], ['open', 'private', undefined], ['open', undefined, true], ['assigned', undefined, undefined], ['open', undefined, true],
  ]);
  for (const name of ['Stromkreis', 'Kino']) await workbench.confirmTransaction(rows()[name]!.id, rows()[name]!.match!.message);
  assert.equal(workbench.transactions().filter((r) => r.state === 'assigned').length, 7);

  // Eine Auszahlung von PayPal steht auf beiden Konten als Umbuchung. Eine Seite gelöst, fragt er.
  const payout = () => workbench.transactions().find((r) => r.name === 'PayPal Europe')!;
  assert.deepEqual(await workbench.viewAssigned(payout().id), ['Geldtransit (1460), 117,85 €']);
  await workbench.release(payout().id, await workbench.viewAssigned(payout().id));
  assert.deepEqual([payout().confirm, payout().match!.sure], ['transit', false]);
  await workbench.confirmTransaction(payout().id, payout().match!.message);
  assert.equal(payout().state, 'assigned');

  // Beide Seiten gelöst: Ein Ja bucht beide, am Umsatz wie im Gespräch.
  const sides = () => workbench.transactions().filter((r) => r.name.startsWith('PayPal')), free = async () => { for (const r of sides()) await workbench.release(r.id, await workbench.viewAssigned(r.id)); };
  await free();
  await workbench.confirmTransaction(payout().id, payout().match!.message);
  assert.deepEqual(sides().map((r) => r.state), ['assigned', 'assigned']);
  await free();
  const [transfer, ...others] = workbench.transits([11785], () => true);
  assert.deepEqual([transfer!.ids.length, transfer!.lines.map((l) => l.cents), others], [2, [-11785, 11785], []]);
  assert.equal(workbench.transits([], () => true).length, 1);
  assert.deepEqual(await workbench.bookTransits([transfer!.ids], false), { done: 1 });
  assert.deepEqual([sides().map((r) => r.state), workbench.transits([11785], () => true)], [['assigned', 'assigned'], []]);

  // Von der Zahlung ohne Beleg war ein Teil privat. Der Rest bleibt offen, und ein zweiter Teil geht auch noch.
  const [part] = workbench.splittable([500], (l) => l.name.startsWith('Kistenwerk'));
  await workbench.splitPrivate(part!.id, 500, part!.wholeCents);
  await assert.rejects(workbench.splitPrivate(part!.id, 500, part!.wholeCents), /inzwischen ein anderer Betrag offen/, 'ein zweites Ja zur selben Frage');
  const split = () => workbench.transactions().find((r) => r.id === part!.id)!;
  assert.deepEqual([split().state, split().openCents, split().missing], ['partial', split().cents + 500, true]);
  assert.deepEqual(workbench.splittable([500, Math.abs(split().cents)], () => true).map((s) => [s.id, s.partCents]), [[part!.id, 500]]);
  await run('readTransactions');
  assert.equal(split().openCents, split().cents + 500);
  await workbench.splitPrivate(part!.id, Math.abs(split().openCents!), Math.abs(split().openCents!));
  assert.equal(split().state, 'assigned');

  // Eine Kreditrate geht mit einem Ja auf zwei Kategorien.
  await workbench.release(part!.id, await workbench.viewAssigned(part!.id));
  await assert.rejects(workbench.splitLoan(part!.id, part!.wholeCents, part!.wholeCents), /nur ein Teil der Rate/);
  await workbench.splitLoan(part!.id, 500, part!.wholeCents);
  assert.equal(split().state, 'assigned');
  assert.match((await workbench.viewAssigned(part!.id)).join('\n'), /langfristige Verbindlichkeiten[^]*Kreditinstituten/);
  await assert.rejects(workbench.splitLoan(part!.id, 500, part!.wholeCents), /inzwischen schon zugeordnet/, 'ein zweites Ja zur selben Frage');

  // Beides war falsch: Der Umsatz ist danach wieder ganz offen. Ein gelöster Beleg wartet wieder auf seine Zahlung.
  const parts = await workbench.viewAssigned(part!.id);
  assert.equal(parts.length, 2);
  await workbench.release(part!.id, parts);
  assert.deepEqual([split().state, split().openCents], ['open', undefined]);
  const [paid] = workbench.assignedTo((l) => l.name.startsWith('Mustertel'));
  const linked = await workbench.viewAssigned(paid!.id);
  assert.match(linked.join(), /TT-/);
  await workbench.release(paid!.id, linked);
  assert.equal(workbench.transactions().find((r) => r.id === paid!.id)!.confirm, 'link');
  const cinema = rows()['Kino']!.id;
  await workbench.release(cinema, await workbench.viewAssigned(cinema));
  assert.equal(rows()['Kino']!.confirm, 'private');
  assert.ok(!workbench.bookings().some((b) => b.subject.startsWith('Kino')), 'gelöst heißt: nicht mehr so gebucht');
  // Alles passt noch wie vorher. Trotzdem wartet er jetzt auf ein Ja.
  await run('linkTransactions');
  assert.deepEqual([rows()['Mustertel']!.state, rows()['Kino']!.state], ['open', 'open']);
  for (const name of ['Mustertel', 'Kino']) await workbench.confirmTransaction(rows()[name]!.id, rows()[name]!.match!.message);
  assert.deepEqual([rows()['Mustertel']!.state, rows()['Kino']!.state], ['assigned', 'assigned']);

  // Kontogebühren kommen ohne Beleg, alle auf einmal und die älteste zuerst.
  const fees = workbench.withoutReceipt(isFee);
  assert.deepEqual(fees.map((l) => l.cents), [-890, -890]);
  assert.ok(fees[0]!.date < fees[1]!.date);
  assert.deepEqual(await workbench.bookTogether(fees.map((l) => l.id), feeAccount), { done: 2 });
  assert.deepEqual([workbench.withoutReceipt(isFee), (await workbench.viewAssigned(fees[0]!.id))[0]], [[], 'Nebenkosten des Geldverkehrs (6855), 8,90 €']);
  const again = await workbench.bookTogether([fees[0]!.id], feeAccount);
  assert.deepEqual([again.done, typeof again.problem], [0, 'string']);

  const sales = await workbench.proposeSales({ kind: 'invoice', customer: electrician.invoices[0]!.customer, items: [{ name: 'Montage', quantity: 2, unit: 'Stunde', unitCents: 8000 }] }, 'Rechnung über 2 Stunden Montage zu 80 €');
  assert.deepEqual([sales.netCents, sales.grossCents], [16000, 19040]);
  await workbench.createSales(sales.draft);
  await assert.rejects(workbench.createSales(sales.draft), /nicht mehr/);
  await workbench.freshen();
  const [made] = workbench.documentsLike((e) => e.status === 'draft' && e.name === electrician.invoices[0]!.customer), { preview } = await workbench.viewDocument(made!.id);
  assert.deepEqual([preview?.items[0]!.name, preview?.taxes, preview?.grossCents], ['Montage', [{ percent: 19, cents: 3040 }], 19040]);

  const offer = workbench.sources('invoice')[0]!;
  const from = { id: offer.id, type: 'quotation' } as const, seen = await workbench.viewSource(from, 'invoice');
  assert.deepEqual([seen.number, seen.grossCents, seen.lines.length], ['AG-1007', 116620, 2]);
  await workbench.carryForward(from, 'invoice', seen.grossCents);
  await assert.rejects(workbench.viewSource(from, 'invoice'), /schon eine Rechnung/);
  await assert.rejects(workbench.viewSource(from, 'deliverynote'), /im Übungsbetrieb nicht/);

  await workbench.remind('rechnung-1');
  await run('checkBooks');
  assert.deepEqual(workbench.reports().invoices.map((i) => [i.number, i.reminder]), [['RE-1029', 'done'], ['RE-1034', undefined]]);
  workbench.begin({ job: 'collectBinder', binder: { from: '2020-01', to: today.slice(0, 7), supplier: 'Stromkreis' } });
  while (live.busy) await new Promise((r) => setTimeout(r, 20));
  const { binder } = workbench.reports();
  assert.ok(binder && binder.count > 0);
  assert.deepEqual(binder.withoutFile, []);
  assert.equal((await readdir(binder.folder)).length, binder.count + 1);
  assert.deepEqual((await workbench.inbox()).waiting, [], 'die Mappe wird nicht wieder hochgeladen');
  assert.ok(workbench.log().every((e) => e.outcome === 'done'));
  assert.deepEqual(failed(), [`Ich buche Musterbank vom ${german(fees[0]!.date)} als ${feeAccount}.`]);
});

test('zu einer Abbuchung ohne Beleg findet er die Rechnung im Postfach, legt sie in den Ordner und sucht sie nicht noch einmal', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-postfach-')), folder = join(directory, 'Belege');
  const live = new Live(), readFile = (file: Uint8Array) => readDocument(file, 'ohne-modelle');
  const lexware = new PracticeLexware({ today, read: readFile, pauseMs: 0 });
  const paper = { ...lexware.paper(electrician.inFolder[0]!), supplier: 'Kistenwerk Eichenhain', number: 'KE-1', date: '2026-12-15', positions: [{ text: 'Regal', netCents: 3959, taxPercent: 19 }] };
  const stores = { rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook: new Logbook(':memory:'), permissions: new PermissionStore(':memory:') };
  const window = new LexwareWindow({ visible: false, profileDir: join(directory, 'fenster') }, live, (context) => servePractice(context, lexware));
  const searches = new MailStore(':memory:');
  const asked: string[] = [];
  let gone = false, ended = '';
  const mailbox: Mailbox = {
    find: async (query) => { asked.push(query); if (gone) throw new MailSignedOut('Melde dich bitte neu an.'); return /kistenwerk/i.test(query) ? ['m1'] : []; },
    open: async () => ({ id: 'm1', attachments: [{ mailId: 'm1', name: 'Rechnung KE-1.pdf', bytes: 900, read: async () => textPdf(lines(paper, electrician)) }] }),
  };
  const workbench = new Workbench({
    ...stores, live, inbox: folder, readFile, today: () => today, api: lexware, page: () => window.page(), checkReading: () => {}, loadReading: async () => {},
    adaptTexts: async () => ({ left: [] }), mail: { postbox: { mailbox, setup: { state: 'on' }, expired: (message) => { ended = message; } }, searches },
  });
  t.after(async () => { await window.close(); searches.close(); for (const s of Object.values(stores)) s.close(); await rm(directory, { recursive: true, force: true, maxRetries: 5 }); });
  await workbench.start();
  const first = await workbench.begin({ job: 'searchMail' });
  assert.deepEqual([first.ok, first.problems, await readdir(folder)], [true, [], ['Rechnung KE-1.pdf']]);
  assert.match(first.text, /^Ein Beleg aus deinem Postfach liegt jetzt im Belegordner\./);
  const row = () => workbench.transactions().find((r) => r.name === 'Kistenwerk Eichenhain')!;
  assert.deepEqual([row().missing, row().mail], [true, 'Im Postfach gefunden: Rechnung KE-1.pdf.']);
  assert.ok(workbench.transactions().every((r) => r.missing || r.mail === undefined));
  assert.equal(stores.logbook.uploads().length, 0, 'bei „Nur ansehen“ kommt nichts nach Lexware');
  asked.length = 0;
  await workbench.begin({ job: 'searchMail' });
  assert.ok(!asked.some((q) => /kistenwerk/i.test(q)), 'der Beleg wartet noch im Ordner');
  gone = true;
  assert.deepEqual([(await workbench.begin({ job: 'searchMail' })).ok, ended], [false, 'Melde dich bitte neu an.']);
});

test('Rückzahlungen: zu viel gezahlt, doppelt gezahlt und eine Rücklastschrift mit Gebühr', async (t) => {
  const live = new Live(), line = (daysAgo: number, name: string, purpose: string, cents: number) => ({ daysAgo, name, purpose, cents });
  const practice = await openPractice({
    live, visible: false, models: 'ohne-modelle', today: () => '2026-12-24', pauseMs: 0,
    more: [line(5, 'Familie Mustermann', 'RE-1034', 25000), line(2, 'Familie Mustermann', 'Zuviel gezahlt', -1200), line(4, 'Kistenwerk Eichenhain', 'Lastschrift Regalsystem', -4711), line(1, 'Kistenwerk Eichenhain', 'Erstattung', 4711), line(1, 'Musterbank', 'Rücklastschrift RE-1031', -83800)],
  });
  t.after(() => practice.close());
  const { workbench } = practice;
  await workbench.start();
  await workbench.begin({ job: 'linkTransactions' });
  const row = (name: string, cents: number) => workbench.transactions().filter((r) => r.name.startsWith(name) && r.cents === cents);
  const settle = async (kind: 'twice' | 'tooMuch' | 'chargeback', name: string) => {
    const found = await workbench.planReturn(kind, [], (l) => l.name.includes(name));
    assert.ok('plan' in found, JSON.stringify(found));
    await workbench.bookReturn(found);
    await assert.rejects(workbench.bookReturn(found), /inzwischen geändert/, 'dasselbe Ja zweimal');
    return found;
  };
  const over = await settle('tooMuch', 'Mustermann');
  assert.equal(over.plan.voucher?.number, 'RE-1034');
  assert.deepEqual(await workbench.viewAssigned(row('Familie', 25000)[0]!.id), ['RE-1034, 238,00 €', 'Durchlaufende Posten (1370), 12,00 €']);
  assert.equal(row('Familie', -1200)[0]!.state, 'assigned');

  await settle('twice', 'Kistenwerk');
  assert.deepEqual(row('Kistenwerk', -4711).map((r) => r.state).sort(), ['assigned', 'open'], 'die richtige Zahlung wartet weiter auf ihren Beleg');
  assert.equal(row('Kistenwerk', 4711)[0]!.state, 'assigned');

  assert.equal(row('Gasthof', 83300)[0]!.state, 'assigned');
  const back = await settle('chargeback', 'Gasthof');
  assert.deepEqual([back.was, back.plan.feeCents], [['RE-1031, 833,00 €'], 500]);
  assert.deepEqual(await workbench.viewAssigned(row('Gasthof', 83300)[0]!.id), ['Durchlaufende Posten (1370), 833,00 €']);
  assert.deepEqual(await workbench.viewAssigned(row('Musterbank', -83800)[0]!.id), ['Durchlaufende Posten (1370), 833,00 €', 'Nebenkosten des Geldverkehrs (6855), 5,00 €']);
});

test('Sammelauszahlung: zwei Rechnungen und die Gebühr dazwischen', async (t) => {
  const live = new Live();
  const practice = await openPractice({
    live, visible: false, models: 'ohne-modelle', today: () => '2026-12-24', pauseMs: 0,
    more: [{ daysAgo: 1, name: 'Stripe', purpose: 'Payout', cents: 70000 }],
  });
  t.after(() => practice.close());
  const { workbench } = practice;
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const found = workbench.planPayout({ numbers: ['RE-1029', 'RE-1034'], provider: 'Stripe', fits: () => true });
  assert.ok('plan' in found, JSON.stringify(found));
  assert.equal(found.plan.feeCents, 1400);
  await workbench.bookPayout(found.plan, 'with');
  const row = workbench.transactions().find((r) => r.name === 'Stripe')!;
  assert.equal(row.state, 'assigned');
  assert.equal((await workbench.viewAssigned(row.id)).length, 2);
  await assert.rejects(workbench.bookPayout(found.plan, 'with'), /inzwischen geändert/, 'dasselbe Ja zweimal');
});

test('Rechnung ohne genannten Steuersatz: Es gilt der aus der letzten Rechnung, und er sagt es dazu', async (t) => {
  const { workbench, close } = await openPractice({ business: { ...electrician, salesTax: 7 }, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const { customer, number } = electrician.invoices[0]!, item = { name: 'Buffet', quantity: 1, unit: 'pauschal', unitCents: 10000 };
  const usual = await workbench.proposeSales({ kind: 'invoice', customer, items: [item] }, '');
  assert.deepEqual([usual.serviceDay, usual.serviceAssumed], [usual.date, true]);
  const dated = await workbench.proposeSales({ kind: 'invoice', customer, items: [item], serviceDay: '2026-12-01' }, '');
  assert.deepEqual([dated.serviceDay, dated.serviceAssumed], ['2026-12-01', undefined]);
  assert.deepEqual([usual.taxes, usual.taxFrom, usual.items[0]!.taxPercent], [[{ percent: 7, cents: 700 }], { number, percent: 7 }, undefined]);
  const mixed = await workbench.proposeSales({ kind: 'invoice', customer, items: [item, { ...item, name: 'Getränke', taxPercent: 19 }] }, '');
  assert.deepEqual([mixed.taxes.map((x) => x.percent), mixed.taxFrom!.percent], [[19, 7], 7], 'genannt wird der übernommene Satz, nicht der höchste');
  const said = await workbench.proposeSales({ kind: 'invoice', customer, items: [item, { ...item, name: 'Getränke', taxPercent: 19 }] }, '');
  assert.deepEqual([said.taxes, said.items.map((i) => i.taxPercent)], [[{ percent: 19, cents: 1900 }, { percent: 7, cents: 700 }], [7, 19]]);
});

test('Sammelauszahlung eines Lieferdienstes: Seine Provision liegt als eigener Beleg vor und mindert sie', async (t) => {
  const { number, grossCents } = electrician.invoices[0]!, category = 'Telekommunikation';
  const riders = { supplier: 'Flinke Sohle', address: 'Eilgasse 30, 20002 Beispielhausen', iban: 'DE69123456780000014003' };
  const { workbench, close } = await openPractice({ business: { ...electrician, unpaid: [{ paper: bill(riders, 3, 'FS-124', 'Provision', 10000), category }], transactions: [{ daysAgo: 1, name: 'Flinke Sohle', purpose: 'Auszahlung Woche', cents: grossCents - 11900 }] }, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const found = workbench.planPayout({ numbers: [number, 'FS-124'], provider: 'Flinke Sohle', fits: () => true });
  assert.ok('plan' in found, JSON.stringify(found));
  await workbench.bookPayout(found.plan, 'without');
  const row = workbench.transactions()[0]!;
  assert.equal(row.state, 'assigned');
  assert.match(row.match!.message, new RegExp(`${number}.* und .*FS-124|FS-124.* und .*${number}`));
  assert.equal(workbench.overview().done.transactions, 1, 'eine Zahlung, auch wenn zwei Belege daran hängen');
});

test('eine Abbuchung, zu der nichts passt, erklärt der Nutzer auf Knopfdruck für privat, einen Eingang nicht', async (t) => {
  const { workbench, close } = await openPractice({ business: { ...electrician, transactions: [{ daysAgo: 1, name: 'Supermarkt Einkaufskorb', purpose: 'Kartenzahlung', cents: -6218 }, { daysAgo: 2, name: 'Wanda Kiesel', purpose: 'Danke', cents: 4711 }] }, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const row = (cents: number) => workbench.transactions().find((r) => r.cents === cents)!;
  assert.deepEqual([row(-6218).mayBePrivate, row(4711).mayBePrivate], [true, undefined]);
  await assert.rejects(workbench.bookPrivate(row(4711).id, row(4711).match!.message), /etwas geändert/);
  await assert.rejects(workbench.bookPrivate(row(-6218).id, 'Etwas anderes.'), /etwas geändert/);
  await workbench.bookPrivate(row(-6218).id, row(-6218).match!.message);
  assert.deepEqual([row(-6218).state, row(-6218).mayBePrivate, row(4711).state], ['assigned', undefined, 'open']);
  assert.match(row(-6218).match!.message, /Ohne Beleg gebucht als Privatentnahmen/);
});

test('Gehälter und mögliche Doppelzahlungen bucht kein einzelner Klick als privat, und die Frage steht an der Zahlung', async (t) => {
  const { workbench, close } = await openPractice({ business: { ...electrician, transactions: [
    { daysAgo: 1, name: 'Mira Muster', purpose: 'Gehalt', cents: -184627 }, { daysAgo: 15, name: 'Mira Muster', purpose: 'Gehalt', cents: -184627 },
    { daysAgo: 2, name: 'Jule Muster', purpose: 'Lohn November', cents: -90000 },
    { daysAgo: 3, name: 'Möbel Wohnfix', purpose: 'Danke', cents: -20000 }, { daysAgo: 4, name: 'Möbel Wohnfix', purpose: 'Danke', cents: -20000 },
  ] }, live: new Live(), visible: false, models: 'ohne-modelle', today: () => '2026-12-27' });
  t.after(close);
  await workbench.start();
  assert.equal(workbench.overview().transactionsRead, false);
  await workbench.begin({ job: 'readTransactions' });
  const rows = workbench.transactions();
  assert.deepEqual(rows.map((r) => r.mayBePrivate), rows.map(() => undefined));
  assert.deepEqual(rows.map((r) => /Ist das doppelt bezahlt\?/.test(r.match!.message)), rows.map((r) => r.name !== 'Jule Muster'));
});

test('Mahnung mit Gebühr: Zahlt der Kunde sie mit, erkennt er das und verknüpft nach dem Ja', async (t) => {
  const live = new Live();
  const practice = await openPractice({
    live, visible: false, models: 'ohne-modelle', today: () => '2026-12-24', pauseMs: 0,
    more: [{ daysAgo: 0, name: 'Wassermühle Grabenrand', purpose: 'Danke', cents: 48100 }],
  });
  t.after(() => practice.close());
  const { workbench } = practice;
  await workbench.start();
  await workbench.remind('rechnung-1');
  const plan = await workbench.planReminder('rechnung-1', { kind: 'dunning', feeCents: 500, payUntil: '2027-01-07' });
  assert.deepEqual([plan.title, plan.earlier.length, plan.totalCents], ['Mahnung', 1, 48100]);
  await workbench.remind('rechnung-1', plan);
  assert.equal((await workbench.letters('rechnung-1')).length, 2);
  await workbench.begin({ job: 'readTransactions' });
  const row = () => workbench.transactions().find((r) => r.cents === 48100)!;
  assert.equal(row().confirm, 'dunning');
  assert.match(row().match!.message, /RE-1029.*5,00.€ Mahngebühr\. Stimmt das\?/);
  await workbench.confirmTransaction(row().id, row().match!.message);
  assert.equal(row().state, 'assigned');
  assert.match(workbench.log()[0]!.reason, /Mahngebühr\.$/, 'im Logbuch steht keine Frage mehr');
});

test('privat bezahlt: Der offene Beleg gilt danach als bezahlt, ein zweites Mal geht es nicht, und zurücknehmen lässt es sich', async (t) => {
  const live = new Live();
  const practice = await openPractice({ live, visible: false, models: 'ohne-modelle', today: () => '2026-12-24', pauseMs: 0 });
  t.after(() => practice.close());
  const { workbench } = practice;
  await workbench.start();
  await workbench.freshen();
  const receipt = () => workbench.receiptsLike((e) => e.type === 'purchaseinvoice').find((e) => e.id === id)!;
  const { id, openCents, date } = workbench.receiptsLike((e) => e.type === 'purchaseinvoice' && e.status === 'open')[0]!;
  await assert.rejects(workbench.payPrivately(id, openCents! + 1, date!), /nicht genau den gezahlten Betrag/);
  await workbench.payPrivately(id, openCents!, date!);
  assert.equal(receipt().status, 'paid');
  await assert.rejects(workbench.payPrivately(id, openCents!, date!), /bezahlt/);
  const payment = await workbench.ownPayment(id);
  assert.deepEqual(payment, { voucherId: id, cents: openCents, date });
  await assert.rejects(workbench.undoPrivate({ ...payment!, cents: 1 }), /inzwischen geändert/);
  await workbench.undoPrivate(payment!);
  assert.deepEqual([receipt().status, receipt().openCents, await workbench.ownPayment(id)], ['open', openCents, undefined]);
  await assert.rejects(workbench.undoPrivate(payment!), /inzwischen geändert/);
});

test('eine Forderung ausbuchen: nur mit dem gesehenen Betrag und nur einmal', async (t) => {
  const practice = await openPractice({ live: new Live(), visible: false, models: 'ohne-modelle', today: () => '2026-12-24', pauseMs: 0 });
  t.after(() => practice.close());
  const { workbench } = practice;
  await workbench.start();
  await workbench.freshen();
  const { id, openCents } = workbench.reports().invoices[0]!;
  await assert.rejects(workbench.writeOff(id, openCents - 1, 'Insolvenz'), /nicht genau den gezahlten Betrag/);
  await workbench.writeOff(id, openCents, 'Insolvenz');
  assert.equal(workbench.reports().invoices.some((i) => i.id === id), false);
  assert.match(workbench.log()[0]!.reason, /uneinbringlich ausgebucht: Insolvenz/);
  await assert.rejects(workbench.writeOff(id, openCents, 'Insolvenz'), /in Lexware bezahlt/);
});

test('Rückfragen im Gespräch: Er legt den Beleg vor, bucht nach dem Ja und sagt, wie viele noch offen sind', async (t) => {
  const live = new Live();
  const practice = await openPractice({ live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(() => practice.close());
  const { workbench } = practice;
  await workbench.start();
  await workbench.begin({ job: 'uploadReceipts' });
  await workbench.begin({ job: 'bookReceipts' });
  const bookable = () => workbench.questions().filter((q) => q.proposal && !q.needsMeal), all = workbench.questions().length;
  let wish: { id: number; category?: string; parts?: { position: number; category: string }[] } | undefined, leave: number | undefined, finished = false, again: number | undefined;
  const chat = new Chat({
    store: new ChatStore(':memory:'), notes: new NoteStore(':memory:'), followUps: new FollowUpStore(':memory:'), workbench, live, today: () => today, mind: { model: 'Testmodell', company: 'Testanbieter' },
    assistant: async ({ questions }) => { const mine = wish; wish = undefined; if (again !== undefined) { questions.askAgain(again); again = undefined; return 'Gut.'; } if (leave !== undefined) { await questions.leave([leave], finished); leave = undefined; return 'Gut.'; } return mine && (await questions.book(mine.id, { ...(mine.category ? { category: mine.category } : {}), ...(mine.parts ? { parts: mine.parts } : {}) })).some((s) => !s.waiting) ? 'Das ging nicht.' : ''; },
  });
  const say = async (next: typeof wish) => { wish = next; chat.say('Den nächsten bitte'); await chat.settled(); return chat.page().messages.at(-1)!; };

  // Erst mit einer anderen Kategorie, dann wie vorgeschlagen.
  const first = bookable()[0]!, asked = await say({ id: first.id, category: 'Porto' });
  assert.match(asked.items!.join('\n'), /Porto, .* Umsatzsteuer$/);
  assert.deepEqual([asked.show!.map((s) => s.id), workbench.questions().length], [[first.receipt], all]);
  await chat.answer(asked.id, true);
  await chat.settled();
  assert.equal(workbench.questions().length, all - 1);
  assert.match(chat.page().messages.at(-1)!.text, /^Gebucht: .*als Porto\. .*offen\.$/);
  // Das Wort „Porto“ fiel im Gespräch nie.
  assert.match(workbench.log().find((e) => /Porto/.test(e.change))!.reason, /^Im Gespräch mit Testmodell festgelegt, von dir bestätigt\. Gefragt wegen: /);
  assert.ok(workbench.receipts().find((r) => r.id === first.receipt)!.shares.every((s) => s.category === 'Porto'));
  assert.equal(workbench.log().find((e) => /Porto/.test(e.change))!.current, true);
  // Ein Ja zu etwas Erledigtem bucht nichts, und unbekannte Kategorien und Privates lehnt er ab.
  assert.equal((await say({ id: first.id })).text, 'Das ging nicht.');
  const next = workbench.questions()[0]!;
  // Anders vorgelegt ersetzt die vorige Frage. Kümmert er sich selbst darum, bleibt keine stehen.
  await say({ id: next.id, category: 'Porto' });
  await say({ id: next.id, category: 'Marketing' });
  assert.deepEqual(chat.page().waiting.map((m) => /Marketing/.test(m.items!.join())), [true]);
  leave = next.id;
  await say(undefined);
  assert.deepEqual([chat.page().waiting, workbench.questions().length], [[], all - 2]);
  assert.match(chat.page().messages.at(-2)!.text, /lasse ich erst einmal liegen\. Er ist noch nicht gebucht\.$/);
  // Zurückgeholt wartet sie wieder, und noch einmal zurückholen geht nicht.
  const state = () => workbench.receipts().find((r) => r.id === next.receipt)!.state;
  assert.equal(state(), 'left');
  again = next.id;
  await say(undefined);
  assert.deepEqual([workbench.questions().length, workbench.questions().some((q) => q.id === next.id), state()], [all - 1, true, 'question']);
  assert.throws(() => workbench.askAgain(next.id), /liegt nicht beiseite/);
  leave = next.id;
  await say(undefined);
  // Für erledigt erklärt, zählt er nirgends mehr als offen, auch nicht nach dem nächsten Durchgang.
  const own = () => [workbench.overview().open.left, workbench.leftOpen().length], unbooked = workbench.unbooked;
  assert.deepEqual(own(), [1, 1]);
  leave = next.id; finished = true;
  await say(undefined);
  assert.match(chat.page().messages.at(-2)!.text, /^Abgehakt: Diesen Beleg buche ich nicht/);
  await workbench.begin({ job: 'bookReceipts' });
  assert.deepEqual([own(), state(), workbench.unbooked], [[0, 0], 'left', unbooked - 1]);
  const other = workbench.questions()[0]!;
  assert.equal((await say({ id: other.id, category: 'Tierbedarf' })).text, 'Das ging nicht.');
  assert.equal(workbench.questions().length, all - 2);
});

test('Posten eines Belegs gehen auf verschiedene Kategorien, Privates ohne Vorsteuer', async (t) => {
  const { workbench, close } = await openPractice({ business: businesses['maler']!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'bookReceipts' });
  const fuel = workbench.questions().find((q) => q.number === 'TW-341')!;
  assert.deepEqual(fuel.positions, [{ text: 'Diesel', grossCents: 8240, taxPercent: 19 }, { text: 'Kaffee', grossCents: 350, taxPercent: 19 }, { text: 'Belegte Brötchen, Zeitschrift', grossCents: 1040, taxPercent: 7 }]);
  await assert.rejects(workbench.planAnswer(fuel.id, { parts: [{ position: 4, category: 'privat' }] }), /passen nicht zum Beleg/);
  const named = { category: 'Kraftstoff/Ladestrom', parts: [{ position: 2, category: 'privat' }, { position: 3, category: 'privat' }] }, plan = await workbench.planAnswer(fuel.id, named);
  assert.deepEqual(plan.shares.map((s) => [s.category, s.taxPercent]), [['Kraftstoff/Ladestrom', 19], ['Privatentnahmen', 0]]);
  assert.equal(plan.shares.reduce((sum, s) => sum + s.grossCents, 0), fuel.grossCents);
  assert.doesNotMatch(plan.doubts.join(), /noch keine Regel/, 'darüber hat der Nutzer gerade entschieden');
  await workbench.answer(fuel.id, { answer: 'book' }, plan.named);
  assert.deepEqual(workbench.receipts().find((x) => x.id === fuel.receipt)!.shares, plan.shares);
});

test('viele alte Belege nach einer neuen Regel: Ein Ja bucht alle, obwohl der Vergleich noch fehlt', async (t) => {
  const { workbench, close } = await openPractice({ business: businesses.tischler!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  workbench.saveRule(workbench.draftRule(checkRule({ type: 'book', name: 'Diesel', text: 'Zapfsäule ist immer Diesel', when: { suppliers: ['Tankhof Zapfsäule'] }, category: 'Kraftstoff/Ladestrom', autonomous: true })));
  await workbench.begin({ job: 'bookReceipts' });
  const fuel = workbench.questions().filter((q) => q.supplier === 'Tankhof Zapfsäule');
  assert.ok(fuel.length >= 3);
  assert.deepEqual(fuel.map((q) => q.asUsual), fuel.map(() => true), fuel.map((q) => q.doubts.join()).join('\n'));
});

test('eine neue Regel sieht nur die Belege an, auf die sie passt, und bucht die ersten nicht ungefragt', async (t) => {
  const { workbench, close } = await openPractice({ business: businesses.tischler!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'bookReceipts' });
  const asked = () => new Map(workbench.questions().map((q) => [q.receipt, q] as const)), before = asked();
  const rule = checkRule({ type: 'book', name: 'Diesel', text: 'Zapfsäule ist immer Diesel', when: { suppliers: ['Tankhof Zapfsäule'] }, category: 'Kraftstoff/Ladestrom', autonomous: true });
  const receipts = workbench.openFor([rule]);
  assert.deepEqual(new Set(receipts), new Set([...before.values()].filter((q) => q.supplier === 'Tankhof Zapfsäule').map((q) => q.receipt)));
  workbench.saveRule(workbench.draftRule(rule));
  await workbench.begin({ job: 'bookReceipts', receipts });
  const after = asked();
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
  for (const [id, q] of after) assert.equal(q.asUsual === true && before.get(id)!.asUsual === undefined, receipts.includes(id), q.supplier);
});

test('steckt die Zahlung einer Rechnung schon in einer früheren Tageseinnahme, warnt er vor dem Buchen', async (t) => {
  const none = { at19: 0, at7: 0, untaxed: 0, tips: 0 };
  const orders: Order[] = [{ command: 'bookTakings', said: '', takings: { date: today, cash: { ...none, at7: 41230 }, card: none, provider: '' } }, { command: 'cashEntry', said: '', move: 'paid', name: 'Kanzlei Siegelring' }];
  const { workbench, chat, close } = await openPractice({ business: businesses.baeckerei!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0, minds: { assistant: async ({ run }) => { await run(orders.shift()!, 'Kasse'); return 'NICHTS'; } } });
  t.after(close);
  await workbench.start();
  for (const sentence of ['Heute hatte ich 412,30 € in der Kasse', 'Die Kanzlei hat bar bezahlt']) {
    chat.say(sentence);
    await chat.settled();
    assert.equal(chat.page().waiting.at(-1)?.items?.filter((i) => /^Achtung, von Kanzlei Siegelring steht schon etwas im Kassenbuch, am .* 584,00.€/.test(i)).length, 1, sentence);
  }
  // In so wenig Bargeld kann ihre Rechnung nicht stecken.
  orders.push({ command: 'bookTakings', said: '', takings: { date: today, cash: { ...none, at7: 20000 }, card: none, provider: '' } });
  chat.say('Heute hatte ich 200 € in der Kasse');
  await chat.settled();
  assert.doesNotMatch(chat.page().waiting.at(-1)!.items!.join(' '), /Siegelring/);
});

test('der Monatsbericht nennt, was nur im Kassenbuch steht', async (t) => {
  const none = { at19: 0, at7: 0, untaxed: 0, tips: 0 };
  const { workbench, close } = await openPractice({ business: businesses.baeckerei!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.bookTakings(await workbench.planTakings({ date: today, cash: { ...none, at7: 9230 }, card: none, provider: '' }));
  await workbench.begin({ job: 'readTransactions' });
  await workbench.begin({ job: 'readMonth', month: today.slice(0, 7) });
  assert.match(workbench.reports().month!.todos.map((x) => x.message).join('\n'), /^3 Einnahmen stehen nur im Kassenbuch, ohne Beleg, zusammen 1\.340,00.€/m);
});

test('bei einer Kreditrate nennt die Übersicht den Zinsanteil aus dem Verwendungszweck', async (t) => {
  const { workbench, chat, close } = await openPractice({ business: businesses.tischler!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0, minds: { assistant: async ({ run }) => { await run({ command: 'status', said: '' }, 'Übersicht'); return 'NICHTS'; } } });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  chat.say('Was ist offen?');
  await chat.settled();
  assert.match(chat.page().messages.flatMap((m) => m.items ?? []).join(' '), /Musterbank Darlehen[^;]*Kreditrate, laut Verwendungszweck 87,70.€ Zinsen/);
});

test('Dollar bleiben Dollar, und was abgebucht ist, muss niemand mehr überweisen', async (t) => {
  const { workbench, close } = await openPractice({ business: businesses.itdienst!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const unread = workbench.receipts().find((r) => r.supplier.startsWith('Pixel Forge'))!;
  assert.equal(unread.foreign, '45,00', 'ungelesen steht die Währung noch nicht fest');
  assert.equal((await workbench.viewDocument(unread.id)).foreign, '45,00 ungeprüft');
  // Ohne den vielleicht doppelten Beleg, denn für ihn liest er gleich die Umsätze.
  await workbench.begin({ job: 'bookReceipts', receipts: workbench.receipts().filter((r) => !r.supplier.startsWith('Blechkiste')).map((r) => r.id) });
  const dollar = workbench.receipts().find((r) => r.supplier.startsWith('Pixel Forge'))!;
  assert.deepEqual([dollar.foreign, dollar.grossCents], ['45,00 USD', undefined]);
  assert.equal((await workbench.viewDocument(dollar.id)).foreign, '45,00 USD');
  const hosting = workbench.questions().find((q) => q.number === 'WH-88268')!;
  await workbench.answer(hosting.id, { answer: 'book' });
  await workbench.begin({ job: 'readTransactions' });
  const { rows } = await workbench.planTransfers(), pay = rows.filter((r) => r.plan.action !== 'none');
  assert.match(rows.map((r) => (r.plan.action === 'none' ? r.plan.why : `${r.supplier} ${r.plan.action}`)).join(), /Dazu passt schon die Abbuchung/);
  const { count, cents, names, rests } = workbench.overview().toPay;
  assert.deepEqual([count, cents, names.length, rests], [pay.length, pay.reduce((sum, r) => sum + r.openCents, 0), pay.length, []]);
});

test('zwei gleiche Notebooks: Hat der Nutzer gesagt, dass es zwei sind, steht der Zweifel nicht noch einmal da', async (t) => {
  const { workbench, close } = await openPractice({ business: businesses.itdienst!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'bookReceipts' });
  const twin = workbench.questions().find((q) => q.doubts.some((d) => /zweiter Kauf/.test(d)))!, category = 'Wareneinkauf';
  assert.match((await workbench.planAnswer(twin.id, { category })).doubts.join(), /zweiter Kauf/);
  const plan = await workbench.planAnswer(twin.id, { category, separate: true });
  assert.deepEqual([plan.doubts, plan.named], [[], { category }]);
  const paid = /genau der Betrag beider Belege zusammen/;
  assert.match(workbench.questions().find((q) => q.id === twin.id)!.doubts.join(), paid);
  assert.match((await workbench.planAnswer(twin.id, { category })).doubts.join(), paid);
  assert.deepEqual((await workbench.planAnswer(twin.id, { category, separate: true })).doubts, []);
});

test('Kreditkarte: Zwei Zettel hängen an der Abbuchung, und was fehlt, bleibt daran offen', async (t) => {
  const { workbench, chat, close } = await openPractice({ business: businesses.tischler!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0, minds: { assistant: async ({ run }) => { await run({ command: 'status', said: '' }, 'Stand'); return 'NICHTS'; } } });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'bookReceipts' });
  const slips = ['BB-70112', 'BB-70391'].map((number) => workbench.questions().find((q) => q.number === number)!);
  for (const { id } of slips) await workbench.answer(id, { answer: 'book' }, (await workbench.planAnswer(id, { category: 'Wareneinkauf' })).named);
  await workbench.begin({ job: 'readTransactions' });
  const card = () => workbench.transactions().find((l) => l.name === 'Musterbank Kreditkarten')!, ids = slips.map((s) => s.receipt), plan = workbench.planLink(card().id, ids);
  assert.deepEqual(plan, { leftCents: 0, discountCents: 0, overCents: 9400 });
  await assert.rejects(workbench.linkPayment(card().id, ids, { leftCents: 0, discountCents: 0 }), /inzwischen etwas geändert/, 'vom offenen Rest muss der Nutzer gewusst haben');
  await workbench.linkPayment(card().id, ids, { leftCents: 0, discountCents: 0, overCents: 9400 });
  assert.equal(card().state, 'partial');
  await workbench.begin({ job: 'readTransactions' });
  assert.equal(card().state, 'partial');
  assert.deepEqual(ids.map((id) => workbench.documentsLike((e) => e.id === id)[0]!.openCents), [0, 0]);
  const rest = 'Ein Teil ist zugeordnet. Zu den übrigen 94,00 € fehlt noch ein Beleg.', loan = workbench.transactions().find((l) => l.name === 'Musterbank Darlehen')!;
  assert.equal(card().match!.message.replace(/\s/g, ' '), rest, 'auch solange die Abrechnung selbst noch eine Rückfrage ist');
  assert.equal(loan.missing, undefined);
  assert.match(loan.match!.message, /87,70.€ Zinsen und 412,30.€ Tilgung/);
  // Die Kartenabrechnung selbst ist keine Ausgabe. Um sie kümmert sich der Nutzer, und offen ist nur noch der Rest.
  await workbench.answer(workbench.questions().find((q) => q.number === 'KK-11')!.id, { answer: 'leave' });
  await workbench.begin({ job: 'readTransactions' });
  assert.deepEqual([card().missing, card().match!.message.replace(/\s/g, ' ')], [true, rest]);
  const { open, done } = workbench.overview();
  assert.equal(open.transactions + done.transactions, workbench.transactions().length, 'ein halb zugeordneter Umsatz zählt nur einmal');
  assert.equal((await workbench.sums({ from: '2026-01', to: '2026-12' })).aside, 1);
  chat.say('Was fehlt noch?');
  await chat.settled();
  const items = chat.page().messages.findLast((m) => m.text === 'Das ist offen:')!.items!.join('\n').replace(/\s/g, ' ');
  assert.match(items, /Musterbank Kreditkarten, noch 94,00 € von 412,37 €/);
  assert.equal(items.split('Musterbank Kreditkarten').length, 2, 'die Karte steht nur einmal da');
  assert.match(items, /^Das musst du noch tun:/, 'was nur der Nutzer kann, steht zuerst');
});

test('dreimal Telefon: Alle Zahlungen, die nur ein Ja brauchen, kommen zusammen in einer Frage', async (t) => {
  const { workbench, chat, close } = await openPractice({ business: businesses.tischler!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0, minds: { assistant: async ({ run }) => { await run({ command: 'confirmPayments', name: 'Mustertel', said: '' }, 'Zahlungen'); return 'NICHTS'; } } });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'bookReceipts' });
  for (const { id } of workbench.questions().filter((q) => q.supplier.startsWith('Mustertel'))) await workbench.answer(id, { answer: 'book' }, (await workbench.planAnswer(id, { category: 'Telekommunikation' })).named);
  await workbench.begin({ job: 'readTransactions' });
  const phone = () => workbench.transactions().filter((l) => l.name.startsWith('Mustertel') && l.confirm === 'link'), before = phone();
  assert.ok(before.length >= 2, `${before.length}`);
  chat.say('Die Telefonzahlungen bitte alle auf einmal');
  await chat.settled();
  const [asked, ...more] = chat.page().waiting;
  assert.deepEqual([asked!.items!.length, more.length], [before.length, 0]);
  await chat.answer(asked!.id, true);
  await chat.settled();
  assert.match(chat.page().messages.at(-1)!.text, new RegExp(`^Alle ${before.length} Zahlungen sind zugeordnet`));
  assert.deepEqual(before.map(({ id }) => workbench.transactions().find((l) => l.id === id)!.state), before.map(() => 'assigned'));
  // In einem Monat fehlt die Abbuchung. Weil der Anbieter sonst abbucht, rät er nicht zur Überweisung.
  const { rows } = await workbench.planTransfers('Mustertel'), open = rows.filter((r) => r.plan.action !== 'none');
  assert.ok(open.length > 0);
  for (const { plan } of open) assert.match(plan.action === 'ask' ? plan.why.join(' ') : plan.action, /bucht sonst ab, zuletzt am/);
});

test('Tankquittungen sind mit Karte bezahlt und stehen nicht unter den offenen Rechnungen', async (t) => {
  const { workbench, close } = await openPractice({ business: businesses.tischler!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'bookReceipts' });
  const diesel = workbench.questions().find((q) => q.supplier === 'Tankhof Zapfsäule')!, wood = workbench.questions().find((q) => q.supplier === 'Holzhandel Jahresring')!;
  for (const [{ id }, category] of [[diesel, 'Kraftstoff/Ladestrom'], [wood, 'Wareneinkauf']] as const) await workbench.answer(id, { answer: 'book' }, (await workbench.planAnswer(id, { category })).named);
  await workbench.begin({ job: 'readTransactions' });
  const { rows } = await workbench.planTransfers(), plan = (id: string) => rows.find((r) => r.voucherId === id)!.plan;
  assert.deepEqual([plan(diesel.receipt).action, plan(wood.receipt).action], ['none', 'prepare']);
  const { count, cents, names, untraced } = workbench.overview().toPay;
  assert.deepEqual([count, cents], [1, wood.grossCents]);
  assert.match(names.join(), /^Holzhandel Jahresring, .*: /);
  assert.match(untraced.join('|'), /^Tankhof Zapfsäule: [\d,.]+.€$/, 'an der Tankstelle bezahlt, aber womit?');
});

test('was die Miete gekostet hat, zählt er aus den Belegen dieser Kategorie zusammen', async (t) => {
  let category = 'Miete';
  const { workbench, chat, close } = await openPractice({ business: businesses.yoga!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0, minds: { assistant: async ({ run }) => { const [seen] = await run({ command: 'sumPeriod', period: { from: '2026-01', to: '2026-12' }, category, said: '' }, 'Jahr'); return seen!.lacks || seen!.failed ? seen!.text : 'NICHTS'; } } });
  t.after(close);
  await workbench.start();
  const booked = workbench.documentsLike((e) => e.name === 'Kulturhaus Alte Mühle e. V.' && e.status !== 'unchecked');
  assert.ok(booked.length > 1);
  const ask = async (what: string) => { category = what; chat.say(`Was hab ich dieses Jahr für ${what} bezahlt?`); await chat.settled(); return chat.page().messages.at(-1)!; };
  const { text, items } = await ask('Miete');
  assert.ok(text.startsWith(`2026, Miete/Pacht: ${euro(booked.reduce((s, e) => s + e.grossCents, 0))} aus ${booked.length} Belegen`), text);
  assert.match(items!.join('\n'), /^Gezählt habe ich: Kulturhaus Alte Mühle e\. V\.\n.*noch nicht gebucht\. Ob davon etwas dazugehört/);
  assert.match((await ask('Bewirtung')).text, /Unter „Bewirtung“ ist nichts gebucht/);
  assert.match((await ask('Tierbedarf')).text, /Eine Kategorie „Tierbedarf“ gibt es in Lexware nicht/);
});

test('ein ganzes Jahr in einer Antwort: Was schon gebucht ist, zählt, der Rest wird genannt', async (t) => {
  const { workbench, chat, close } = await openPractice({ business: businesses.yoga!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0, minds: { assistant: async ({ run }) => { await run({ command: 'sumPeriod', period: { from: '2026-01', to: '2026-12' }, said: '' }, 'Jahr'); return 'NICHTS'; } } });
  t.after(close);
  await workbench.start();
  const { income, expenses, unbooked } = await workbench.sums({ from: '2026-01', to: '2026-12' });
  assert.ok(income.count > 0 && unbooked > 0);
  assert.deepEqual(await workbench.sums({ from: '2020-01', to: '2020-12' }), { income: { count: 0, cents: 0 }, expenses: { count: 0, cents: 0 }, unbooked: 0, aside: 0, names: [], most: { income: [], expenses: [] } });
  chat.say('Wie viel hab ich dieses Jahr eingenommen?');
  await chat.settled();
  const { text, items } = chat.page().messages.findLast((m) => m.text.startsWith('2026'))!;
  assert.ok(text.includes(`${euro(income.cents)} Einnahmen und ${euro(expenses.cents)} Ausgaben, nach Belegdatum. Was noch nicht bezahlt`), text);
  assert.match(items!.join(), /noch nicht gebucht und fehlen darin/);
  assert.match(items!.at(-1)!, /^Mitgezählt sind auch privat gebuchte Belege, .* ausgebuchte Rechnungen\./);
  assert.match(items!.join('\n'), /Am meisten kam von: \S.* 360,00.€\nAm meisten ging an: Kulturhaus Alte Mühle e\. V\. 640,00.€/);
});

test('zur Rückfrage gehört die passende Abbuchung, auch bei einer Rechnung in Dollar', async (t) => {
  const live = new Live(), { workbench, close } = await openPractice({ business: businesses.itdienst!, live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'bookReceipts' });
  await workbench.begin({ job: 'readTransactions' });
  const debits = workbench.questions().map((q) => [q.supplier, q.debit?.cents]);
  assert.deepEqual(debits.find(([supplier]) => supplier === 'Pixel Forge Inc.'), ['Pixel Forge Inc.', 4170], JSON.stringify(debits));
});

test('eine Regel lässt sich mit einem einzigen Ja speichern und freigeben', async (t) => {
  const live = new Live(), { workbench, close } = await openPractice({ business: businesses.itdienst!, live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const chat = new Chat({ store: new ChatStore(':memory:'), notes: new NoteStore(':memory:'), followUps: new FollowUpStore(':memory:'), workbench, live, today: () => today });
  const rule = (supplier: string) => ({ type: 'book' as const, name: supplier, text: `${supplier} ist EDV`, when: { suppliers: [supplier] }, category: 'Lizenzen und Konzessionen', autonomous: false });
  const autonomous = (supplier: string) => workbench.rules().find((r) => r.text === `${supplier} ist EDV`)?.autonomous;
  for (const [supplier, also] of [['Rabenhost', true], ['Burghost', false]] as const) {
    await chat.order({ command: 'newRule', rule: rule(supplier), said: '' });
    const question = chat.page().waiting[0]!;
    assert.deepEqual([question.yes, question.yesAlso], ['Regel speichern', 'Ohne Rückfrage buchen']);
    await chat.answer(question.id, true, also);
    await chat.settled();
    assert.equal(autonomous(supplier), also);
  }
  // Drei Regeln in einem Satz: eine Frage, ein Ja. Was es schon gibt, sagt er dazu.
  await chat.order({ command: 'newRule', rule: rule('Funkhaus'), more: [{ rule: { ...rule('Kabelhof'), autonomous: true } }, { rule: rule('Rabenhost') }], said: '' });
  const all = chat.page().waiting[0]!;
  assert.deepEqual([all.yes, all.items!.length, /^Gibt es schon/.test(all.items![2]!)], ['Beide speichern', 3, true]);
  await chat.answer(all.id, true);
  assert.deepEqual([autonomous('Funkhaus'), autonomous('Kabelhof'), autonomous('Rabenhost')], [false, true, true]);
  // Wo es nicht angeboten war, zählt nur das einfache Ja.
  await chat.order({ command: 'newRule', rule: { ...rule('Zinnhost'), autonomous: true }, said: '' });
  const question = chat.page().waiting[0]!;
  assert.equal(question.yesAlso, undefined);
  await chat.answer(question.id, true, true);
  assert.equal(autonomous('Zinnhost'), true);
});

test('ein Notebook geht auf das Anlagevermögen, und er sagt, dass die Anlage noch fehlt', async (t) => {
  const live = new Live(), { workbench, close } = await openPractice({ business: businesses.itdienst!, live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'bookReceipts' });
  const notebook = workbench.questions().find((q) => q.number === 'BC-5510')!;
  const chat = new Chat({ store: new ChatStore(':memory:'), notes: new NoteStore(':memory:'), followUps: new FollowUpStore(':memory:'), workbench, live, today: () => today, assistant: async ({ questions }) => { await questions.book(notebook.id, { category: 'Betriebs-und Geschäftsausstattung' }); return 'NICHTS'; } });
  chat.say('Das Notebook ist für mich');
  await chat.settled();
  const question = chat.page().waiting[0]!;
  assert.match(question.items!.at(-1)!, /fehlt noch die Anlage/);
  assert.doesNotMatch(question.items!.join(), /Bis 250/);
  await chat.answer(question.id, true);
  await chat.settled();
  assert.match(chat.page().messages.at(-1)!.text, /als Betriebs-und Geschäftsausstattung\. .*„Anlage erfassen“/);
});

test('ein doppelter Beleg ist als solcher gekennzeichnet, gleiche Nummer oder fast gleiche', async (t) => {
  for (const [name, supplier] of [['itdienst', 'Blechkiste Computerhandel'], ['tischler', 'Holzhandel Jahresring']] as const) {
    const { workbench, close } = await openPractice({ business: businesses[name]!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
    t.after(close);
    await workbench.start();
    await workbench.begin({ job: 'bookReceipts' });
    assert.deepEqual(workbench.questions().filter((q) => q.twin).map((q) => q.supplier), [supplier]);
  }
});

test('fehlt nur eine Regel, genügt ein Ja für alle zusammen, und jeder andere Zweifel bleibt eine eigene Frage', async (t) => {
  for (const [name, expected] of [['imbiss', undefined], ['baeckerei', undefined]] as const) {
    const live = new Live(), { workbench, close } = await openPractice({ business: businesses[name]!, live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
    t.after(close);
    await workbench.start();
    await workbench.begin({ job: 'bookReceipts' });
    const before = workbench.questions(), usual = before.filter((q) => q.asUsual);
    if (expected !== undefined) assert.equal(usual.length, expected);
    for (const q of usual) assert.ok(q.doubts.every((d) => /^Bisher steht .* immer unter|^Zu wenig Vergleich|darf noch nicht selbstständig/.test(d)) && !q.fraud && !q.needsMeal, `${name}: ${q.doubts.join()}`);
    if (usual.length === 0) continue;
    const chat = new Chat({ store: new ChatStore(':memory:'), notes: new NoteStore(':memory:'), followUps: new FollowUpStore(':memory:'), workbench, live, today: () => today, assistant: async ({ questions }) => { if (asked++ === 0) await questions.bookUsual(); return 'NICHTS'; } });
    let asked = 0;
    chat.say('Buch alles');
    await chat.settled();
    const question = chat.page().waiting[0]!;
    assert.deepEqual([question.items!.length, workbench.questions().length], [new Set(usual.map((q) => `${q.supplier} ${q.proposal!.map((s) => s.category).join()}`)).size, before.length]);
    for (const q of usual) assert.ok(question.items!.some((i) => i.includes(q.supplier) && i.includes(q.number!)), `${name}: ${q.number} fehlt`);
    await chat.answer(question.id, true);
    await chat.settled();
    assert.deepEqual(workbench.questions().map((q) => q.id), before.filter((q) => !q.asUsual).map((q) => q.id));
    assert.match(chat.page().messages.at(-1)!.text, usual.length === 1 ? /^Ein Beleg ist gebucht\./ : new RegExp(`^${usual.length} Belege sind gebucht\\.`));
  }
});

test('kam auf der Bank weniger an, als aus der Kasse ging, bucht er die Bank und nennt den Unterschied', async (t) => {
  const live = new Live(), { workbench, close } = await openPractice({ business: businesses['baeckerei']!, live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const chat = new Chat({ store: new ChatStore(':memory:'), notes: new NoteStore(':memory:'), followUps: new FollowUpStore(':memory:'), workbench, live, today: () => today, assistant: async ({ run }) => { await run({ command: 'bookTransit', said: '', cents: [95000] }, 'Umbuchung'); return 'NICHTS'; } });
  chat.say('Was ist mit den 950 Euro?');
  await chat.settled();
  const question = chat.page().waiting[0]!;
  assert.match(question.text, /950,00.*1\.000,00.*zur Bank.*50,00.*fehlen/);
  await chat.answer(question.id, true);
  await chat.settled();
  assert.ok(chat.page().messages.some((m) => /Offen sind noch 50,00/.test(m.text)));
  assert.equal((await workbench.cashBook()).entries.filter((e) => e.cents === -95000).length, 0, 'die Kasse bleibt, wie sie ist');
});

test('liegt eine Anzahlung schon auf dem Konto, schreibt er keine Erinnerung über den vollen Betrag', async (t) => {
  const { workbench, close } = await openPractice({ business: { ...electrician, transactions: [...electrician.transactions, { daysAgo: 1, name: electrician.invoices[0]!.customer, purpose: `Anzahlung ${electrician.invoices[0]!.number}`, cents: 5000 }] }, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  workbench.begin({ job: 'readTransactions' });
  while (workbench.transactions().length === 0) await new Promise((r) => setTimeout(r, 20));
  const { id } = workbench.reports().invoices.find((i) => i.receivedCents === 5000)!;
  await assert.rejects(workbench.planReminder(id, { kind: 'reminder', feeCents: 0 }), /Auf dem Konto liegen schon 50,00 €.*nur noch/);
  await assert.rejects(workbench.remind(id), /Ordne die Zahlung zuerst zu/);
});

test('zahlt ein Kunde bar, findet er dessen Rechnung und trägt sie ins Kassenbuch ein', async (t) => {
  const invoice = electrician.invoices[0]!;
  const { workbench, close } = await openPractice({ business: { ...electrician, cash: { openingCents: 1000, entries: [] } }, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const [found] = workbench.documentsLike((e) => e.number === invoice.number);
  assert.deepEqual(workbench.receiptsLike((e) => e.number === invoice.number), [], 'unter den Eingangsbelegen steht sie nicht');
  await workbench.enterCash({ date: today, cents: invoice.grossCents, for: { voucherId: found!.id } });
  assert.equal((await workbench.cashBook()).balance, 1000 + invoice.grossCents);
  const [line] = (await workbench.cashBook()).entries;
  await assert.rejects(workbench.cancelCash({ ...line!, cents: 1 }, 'Falsch'), /steht so nicht mehr/);
  await workbench.cancelCash(line!, 'Falscher Kunde');
  assert.deepEqual([(await workbench.cashBook()).balance, workbench.documentsLike((e) => e.number === invoice.number)[0]!.openCents], [1000, invoice.grossCents], 'storniert ist die Rechnung wieder offen');
  await assert.rejects(workbench.viewInvoice(found!.id, 'whole'), /im Übungsbetrieb nicht/);
});

test('ein selbst geschriebener Eigenbeleg steht danach unter den gebuchten Belegen, der neueste zuerst', async (t) => {
  const { workbench, close } = await openPractice({ business: electrician, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  for (const [what, cents] of [['Parkschein', 350], ['60 Eier', 1800]] as const) await workbench.bookOwn(await workbench.planOwn({ date: '2026-12-23', cents, what, payee: 'Hof Zinnfeld', why: 'es gab keinen Beleg' }, 'Porto'));
  const booked = workbench.receipts().filter((r) => r.state === 'booked');
  assert.deepEqual(booked.map((r) => [r.supplier, r.grossCents, r.shares.map((s) => [s.category, s.grossCents, s.taxPercent])]), [['Hof Zinnfeld', 1800, [['Porto', 1800, 0]]], ['Hof Zinnfeld', 350, [['Porto', 350, 0]]]]);
  assert.match(booked[0]!.reason, /^Eigenbeleg \S+ gebucht: 60 Eier, Porto\.$/);
});

for (const [how, answer] of [['scheitert nur das Nachsehen', () => Promise.reject(new Error('Keine Verbindung'))], ['findet Lexware ihn noch nicht', () => Promise.resolve({ content: [] })]] as const) test(`ist der Eigenbeleg gebucht und ${how}, sagt er das auch so`, async (t) => {
  const { workbench, close } = await openPractice({ business: electrician, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const plan = await workbench.planOwn({ date: '2026-12-23', cents: 350, what: 'Parkschein', payee: 'Parkhaus', why: 'es gab keinen Beleg' }, 'Porto');
  const { attach, get } = PracticeLexware.prototype;
  let attached = false;
  t.mock.method(PracticeLexware.prototype, 'attach', function (this: PracticeLexware, ...args: Parameters<typeof attach>) { attached = true; return attach.apply(this, args); });
  t.mock.method(PracticeLexware.prototype, 'get', function (this: PracticeLexware, path: string) { return attached && path.includes('voucherNumber=') ? answer() : get.call(this, path); });
  await assert.rejects(workbench.bookOwn(plan), new RegExp(`Der Eigenbeleg ${plan.number} ist gebucht, .*${plan.number} habe ich privat bezahlt\\.`));
  assert.equal(workbench.receipts().filter((r) => r.state === 'booked' && r.supplier === 'Parkhaus').length, 1);
});

test('Tageseinnahmen: Bargeld steht danach im Kassenbuch, die Kartenzahlungen warten auf die Auszahlung', async (t) => {
  const none = { at19: 0, at7: 0, untaxed: 0, tips: 0 }, takings = { date: '2026-12-23', cash: { ...none, at7: 23100 }, card: { ...none, at7: 10000 }, provider: 'Kartenritter' };
  const { workbench, close } = await openPractice({ business: { ...electrician, cash: { openingCents: 1000, entries: [] }, transactions: [{ daysAgo: 0, name: 'Kartenritter', purpose: 'Auszahlung', cents: 9800 }] }, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.bookTakings(await workbench.planTakings(takings));
  assert.equal((await workbench.cashBook()).balance, 24100);
  assert.deepEqual(workbench.receipts().filter((r) => r.state === 'booked').map((r) => [r.number, r.grossCents]).sort(), [['KASSE-2026-12-23', 23100], ['KASSE-2026-12-23-KARTE', 10000]]);
  await workbench.begin({ job: 'readTransactions' });
  const found = workbench.planPayout({ numbers: ['KASSE-2026-12-23-KARTE'], provider: 'Kartenritter', fits: () => true });
  assert.ok('plan' in found, JSON.stringify(found));
  assert.equal(found.plan.feeCents, 200);
  await workbench.bookPayout(found.plan, 'with');
  assert.equal(workbench.transactions()[0]!.state, 'assigned');
  await assert.rejects(workbench.planTakings(takings), /schon gebucht/);
  // Das Trinkgeld der Angestellten geht am selben Abend bar hinaus.
  await workbench.enterCash({ date: '2026-12-23', cents: -2200, for: { category: tipsCategory, note: 'Trinkgeld ausgezahlt' } });
  const { balance, entries } = await workbench.cashBook();
  assert.deepEqual([balance, entries.some((e) => e.name.startsWith(tipsCategory) && e.cents === -2200)], [21900, true]);
  // Verzählt, zu viel und danach zu wenig: Der alte Eintrag bleibt, der Unterschied kommt dazu.
  for (const [at7, after] of [[20000, 18800], [21000, 19800]] as const) {
    await workbench.bookTakings(await workbench.planTakings({ ...takings, cash: { ...none, at7 }, card: none }));
    assert.equal((await workbench.cashBook()).balance, after);
  }
});

test('Anzahlung: Er verknüpft sie nach dem Ja als Teilzahlung, danach zahlt der Rest die Rechnung ganz', async (t) => {
  const { number, customer, grossCents } = electrician.invoices[0]!, line = (daysAgo: number, purpose: string, cents: number) => ({ daysAgo, name: customer, purpose, cents });
  const { workbench, close } = await openPractice({ business: { ...electrician, transactions: [line(1, 'Rest', grossCents - 5000), line(3, `Anzahlung ${number}`, 5000)] }, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const row = (cents: number) => workbench.transactions().find((r) => r.cents === cents)!, open = () => workbench.reports().invoices.find((i) => i.number === number)?.openCents;
  assert.equal(row(5000).confirm, 'partial');
  await workbench.confirmTransaction(row(5000).id, row(5000).match!.message);
  assert.deepEqual([row(5000).state, open()], ['assigned', grossCents - 5000]);
  assert.match(row(5000).match!.message, new RegExp(`^Von mir zugeordnet: .*${number}`));
  assert.match(workbench.log()[0]!.change, /^Teilzahlung, offen/);
  // Gelöst ist alles wie vorher, und auf Zuruf geht dieselbe Zahlung wieder an den Beleg.
  await workbench.release(row(5000).id, await workbench.viewAssigned(row(5000).id));
  assert.deepEqual([row(5000).state, open()], ['open', grossCents]);
  const invoice = workbench.documentsLike((e) => e.number === number)[0]!, plan = workbench.planLink(row(5000).id, [invoice.id]);
  assert.deepEqual(plan, { leftCents: grossCents - 5000, discountCents: 0 });
  await assert.rejects(workbench.linkPayment(row(5000).id, [invoice.id], { leftCents: 1, discountCents: 0 }), /inzwischen etwas geändert/);
  await workbench.linkPayment(row(5000).id, [invoice.id], { leftCents: grossCents - 5000, discountCents: 0 });
  assert.deepEqual(workbench.planLink(row(grossCents - 5000).id, [invoice.id]), { leftCents: 0, discountCents: 0 });
  await workbench.linkPayment(row(grossCents - 5000).id, [invoice.id], { leftCents: 0, discountCents: 0 });
  assert.equal(open(), undefined);
  assert.equal(workbench.overview().done.transactions, 2);
});

test('der Laden zahlt eine Rechnung in zwei Teilen: erst der eine, dann ist der andere eindeutig', async (t) => {
  const { workbench, close } = await openPractice({ business: businesses['laden']!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const part = (n: number) => workbench.transactions().find((r) => r.purpose === `PB-1497 Teil ${n}`)!;
  assert.deepEqual([part(1).confirm, part(2).confirm, part(2).match?.sure], ['partial', undefined, false]);
  const { rows } = await workbench.planTransfers('Papierhof');
  assert.match(rows[0]!.plan.action === 'none' ? rows[0]!.plan.why : '', /passt schon die Abbuchung/);
  await workbench.confirmTransaction(part(1).id, part(1).match!.message);
  assert.deepEqual([part(1).state, part(2).match?.sure], ['assigned', true]);
  await workbench.begin({ job: 'linkTransactions' });
  assert.equal(part(2).state, 'assigned');
});

test('der Imbiss bucht die Umsatzsteuer ans Finanzamt ohne Beleg', async (t) => {
  const { workbench, close } = await openPractice({ business: businesses['imbiss']!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const [line] = workbench.withoutReceipt(isTaxOffice);
  assert.equal(line && taxOf(line), 'vat');
  assert.deepEqual(await workbench.bookTogether([line!.id], taxes.vat.category), { done: 1 });
  assert.match((await workbench.viewAssigned(line!.id))[0]!, /^Umsatzsteuer-Vorauszahlungen.*412,00/);
});

for (const go of ['weitermachen', 'verwerfen'] as const) test(`nach Stopp mitten im Zuordnen und ${go} sperrt nichts die übrigen Zahlungen`, async (t) => {
  const live = new Live();
  const { workbench, close } = await openPractice({ live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const run = async (job: Job) => { const { ok, text, problems } = await workbench.begin({ job }); assert.ok(ok, `${job}: ${[text, ...problems].join(' ')}`); };
  await run('uploadReceipts'); await run('bookReceipts'); await run('readTransactions');
  const sure = () => workbench.transactions().filter((l) => l.state !== 'assigned' && l.match?.sure).length;
  assert.ok(sure() > 0, 'es gibt etwas zuzuordnen');

  let stopped = false;
  const watch = setInterval(() => {
    // Die Absicht steht schon im Logbuch, der Klick ist noch nicht bestätigt. Erst das macht den Ausgang unklar.
    if (stopped || !workbench.log().some((e) => e.outcome === 'unclear')) return;
    stopped = true;
    live.pause();
  }, 1);
  t.after(() => clearInterval(watch));
  const first = workbench.begin({ job: 'linkTransactions' });
  while (!stopped) await new Promise((r) => setTimeout(r, 5));
  const since = Date.now();
  if (go === 'weitermachen') live.resume(); else live.stop();
  await first;
  await run('linkTransactions');
  assert.equal(sure(), 0);
  assert.deepEqual(workbench.log().filter((e) => e.outcome === 'unclear'), []);
  assert.ok(Date.now() - since < 20_000);
});

test('auf die Frage, was offen ist, sieht er frisch nach und nennt auch einen eben eingetroffenen Beleg beim Namen', async (t) => {
  const live = new Live(), bill = { ...electrician.inFolder[0]!, number: 'NEU-77' };
  // Kommt gleich nach dem Start an, also nachdem die Belegliste schon einmal gelesen ist.
  const { workbench, chat, close } = await openPractice({ business: { ...electrician, later: [{ afterMinutes: 0.02, papers: [bill] }] }, live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const known = workbench.receipts().length;
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(workbench.receipts().length, known, 'er weiß noch nichts davon');
  await chat.order({ command: 'status', said: 'Ist noch was Neues gekommen?' });
  const { text, items = [] } = chat.page().messages.at(-1)!;
  assert.equal(text, 'Das ist offen:');
  assert.equal(workbench.receipts().length, known + 1);
  const waiting = items.find((i) => i.startsWith('Noch nicht gebucht: '))!;
  assert.match(waiting, /, \d+,\d\d.€/);
  assert.equal(waiting.split('; ').length, known + 1);
  assert.ok(items.some((i) => i.startsWith('Im Ordner, noch nicht in Lexware: ')));
  assert.equal(workbench.overview().transactionsRead, true, 'ohne die Umsätze ist die Liste nicht vollständig');
  assert.ok(items.some((i) => /^(?:Abbuchung noch ungeklärt|Eingang noch ungeklärt|Passt eindeutig, muss nur noch zugeordnet werden): /.test(i)), items.join('\n'));
});

test('auf Zuruf bucht er eine Zahlung mit Skonto und eine andere für zwei Rechnungen, und danach ist nichts mehr offen', async (t) => {
  const [first, second, third] = electrician.invoices, off = Math.round(first!.grossCents * 0.02), both = second!.grossCents + third!.grossCents;
  const line = (name: string, cents: number) => ({ daysAgo: 1, name, purpose: 'Danke', cents });
  const { workbench, close } = await openPractice({ business: { ...electrician, transactions: [line('Skontozahler', first!.grossCents - off), line('Sammelzahler', both), { ...line(first!.customer, first!.grossCents - off), purpose: `${first!.number} abzgl. Retoure` }] }, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const paid = (name: string) => workbench.transactions().find((r) => r.name === name)!, id = (number: string) => workbench.documentsLike((e) => e.number === number)[0]!.id;
  const one = [id(first!.number)], two = [id(second!.number), id(third!.number)];
  assert.deepEqual(workbench.planLink(paid('Skontozahler').id, one), { leftCents: off, discountCents: 0, maybeDiscount: true });
  assert.deepEqual(workbench.planLink(paid(first!.customer).id, one), { leftCents: off, discountCents: 0 }, 'nach einer Rückgabe ist der Rest kein Skonto');
  const plan = workbench.planLink(paid('Skontozahler').id, one, true);
  assert.deepEqual(plan, { leftCents: 0, discountCents: off });
  assert.ok(!('no' in plan));
  await workbench.linkPayment(paid('Skontozahler').id, one, plan);
  const over = workbench.planLink(paid('Sammelzahler').id, [two[0]!]);
  assert.ok(!('no' in over) && over.overCents! > 0, 'ein Teil geht auch, der Rest bleibt an der Zahlung offen');
  await workbench.linkPayment(paid('Sammelzahler').id, two, { leftCents: 0, discountCents: 0 });
  assert.deepEqual([paid('Skontozahler').state, paid('Sammelzahler').state], ['assigned', 'assigned']);
  const open = workbench.reports().invoices.map((i) => i.number);
  for (const { number } of [first!, second!, third!]) assert.ok(!open.includes(number), number);
});

test('privates Geld auf dem Geschäftskonto: Der Lohn wird zur Einlage, andere Eingänge gehen so nicht', async (t) => {
  const pay = { daysAgo: 2, name: 'Metallbau Eisenhart GmbH', purpose: 'Lohn und Gehalt', cents: 214350 };
  const { workbench, close } = await openPractice({ business: { ...electrician, transactions: [pay] }, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const fits = (line: { name: string }) => line.name === pay.name;
  assert.deepEqual(workbench.withoutReceipt(fits), [], 'ein Eingang ist sonst eine Einnahme');
  const [line] = workbench.withoutReceipt(fits, true);
  const wrong = await workbench.bookTogether([line!.id], feeAccount);
  assert.equal(wrong.done, 0);
  assert.match(wrong.problem!, /ist ein Eingang/);
  assert.deepEqual(await workbench.bookTogether([line!.id], privateAccount), { done: 1 });
  assert.match((await workbench.viewAssigned(line!.id))[0]!, /^Privateinlagen \(2180\), 2\.143,50.€$/);
});

test('in einer GmbH bucht er nichts als privat, auch nicht nach einer Regel', async (t) => {
  const { workbench, close } = await openPractice({ business: { ...electrician, company: 'Elektro Markus', legalForm: 'Gesellschaft mit beschränkter Haftung (GmbH)' }, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const cinema = workbench.transactions().find((r) => /kino/i.test(r.name))!;
  assert.notEqual(cinema.confirm, 'private');
  await assert.rejects(workbench.bookTogether([cinema.id], privateAccount), /Rechtsform/);
  await assert.rejects(workbench.splitPrivate(cinema.id, 100, Math.abs(cinema.cents)), /Rechtsform/);
});

test('eine Abbuchung zu einem privat bezahlten Beleg erkennt er, eine zu einem anderen nicht', async (t) => {
  const { workbench, close } = await openPractice({ live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const bill = workbench.receiptsLike((e) => e.type === 'purchaseinvoice' && (e.openCents ?? 0) > 0)[0]!;
  const line = { name: bill.name, purpose: 'Lastschrift', date: bill.date!, cents: -bill.grossCents };
  assert.deepEqual(await workbench.privatelyPaid([line]), []);
  await workbench.payPrivately(bill.id, bill.openCents!, bill.date!);
  assert.deepEqual((await workbench.privatelyPaid([line])).map((e) => e.id), [bill.id]);
  assert.deepEqual(await workbench.privatelyPaid([{ ...line, cents: line.cents - 1 }]), []);
});

test('der Knopf an einer Bareinzahlung fragt nach der Umbuchung aus der Kasse', async (t) => {
  const { workbench, chat, close } = await openPractice({ business: businesses.baeckerei!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const { ok, text } = await workbench.begin({ job: 'readTransactions' });
  assert.ok(ok, text);
  const [deposit, ...more] = workbench.transactions().filter((r) => r.fromCash);
  assert.deepEqual([deposit?.name, more.length], ['Bareinzahlung', 0]);
  chat.pressDeposit(deposit!.id);
  while (chat.page().messages.at(-1)?.by !== 'ritter') await new Promise((resolve) => setTimeout(resolve, 20));
  const asked = chat.page().messages.at(-1)!;
  assert.match(asked.text, /^Soll ich 950,00.€ als Umbuchung aus der Kasse auf die Bank buchen\? .* 50,00.€ fehlen also noch\./);
});

test('vor dem Buchen nennt er die Belege beim Namen, auch die Dateien im Ordner', async (t) => {
  const { workbench, chat, close } = await openPractice({ live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const fresh = workbench.receipts().filter((r) => ['waiting', 'clear', 'doubtful'].includes(r.state));
  assert.ok(fresh.length > 0);
  await chat.order({ command: 'bookReceipts', said: 'Buche die neuen Belege' });
  const asked = chat.page().waiting.at(-1)!.items!.join(' ');
  assert.ok(asked.includes(fresh[0]!.supplier), asked);
  assert.match(asked, /Im Ordner: \S+\.pdf/, 'er sieht selbst im Ordner nach');
  await workbench.begin({ job: 'uploadReceipts' });
  await chat.order({ command: 'bookReceipts', said: 'Buche die neuen Belege' });
  assert.match(chat.page().messages.at(-1)!.text, /^Soll ich diese \d+ Belege buchen\?/);
});

test('Malerin: Schulden zwei Kunden denselben Betrag, nennt die Übersicht die Rechnungen, zu denen die Zahlung passt', async (t) => {
  const { workbench, chat, close } = await openPractice({ business: businesses.maler!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await chat.order({ command: 'status', said: '' });
  const line = chat.page().messages.at(-1)!.items!.find((i) => i.startsWith('Passt eindeutig'))!;
  assert.match(line, /Hausverwaltung Haustür, 654,50.€ vom 23\.12\.2026, bezahlt [^;]*RE-3041[^;]*RE-3044/);
  assert.doesNotMatch(line, /Efeu|RE-3046/);
});

test('Laden: Wer nur „Rechnung 0830“ schreibt, hat auch bezahlt und bekommt keine Erinnerung', async (t) => {
  const { workbench, close } = await openPractice({ business: businesses.laden!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const bill = workbench.reports().invoices.find((i) => i.number === 'RE-0830')!;
  assert.equal(bill.receivedCents, bill.openCents);
  await assert.rejects(workbench.planReminder(bill.id, { kind: 'reminder', feeCents: 0 }), /schon 214,20.€ zur Rechnung RE-0830/);
});

test('Imbiss: Fehlt an der Auszahlung genau die ungebuchte Provision, sagt er, welche Rechnung zuerst dran ist', async (t) => {
  const { workbench, close } = await openPractice({ business: businesses.imbiss!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const found = workbench.planPayout({ numbers: ['RE-0151'], provider: 'Flinke Sohle', fits: () => true });
  assert.deepEqual(workbench.planPayout({ numbers: [], provider: 'Flinke Sohle', fits: () => true }), found, 'die einzige Rechnung an die Plattform findet er ohne Nummer');
  assert.match('no' in found ? found.no : JSON.stringify(found), /Genau die fehlenden 357,00.€ stehen auf der Rechnung (?:FS-124 )?von Flinke Sohle.*noch nicht gebucht/);
  assert.ok('first' in found && workbench.receipts().find((r) => r.id === found.first)?.supplier.startsWith('Flinke Sohle'), 'die Rechnung lässt sich gleich buchen');
});

test('wer schon überwiesen hat, gilt nicht als überfällig, auch wenn die Umsätze noch nicht gelesen waren', async (t) => {
  for (const command of ['status', 'openInvoices', 'remind'] as const) {
    const live = new Live(), { workbench, chat, close } = await openPractice({ business: businesses.praxis!, live, visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
    t.after(close);
    await workbench.start();
    assert.equal(workbench.overview().transactionsRead, false);
    await chat.order(command === 'remind' ? { command, said: '', name: 'Sandkorn', wish: { kind: 'reminder', feeCents: 0 } } : { command, said: '' });
    assert.ok(workbench.overview().transactionsRead, live.activity.steps.map((s) => `${s.state}: ${s.text}`).join(' | '));
    const { text, items = [], yes } = chat.page().messages.at(-1)!;
    if (command === 'remind') { assert.equal(yes, undefined, text); assert.match(text, /120,00.€|Sandkorn/); continue; }
    const late = items.filter((i) => /überfällig/i.test(i)).join(' | ');
    assert.match(late, /Bleistift/);
    if (command === 'status') assert.doesNotMatch(late, /Sandkorn/); else assert.match(late, /Sandkorn[^|]*Davon sind 120,00.€ schon auf dem/);
    const paid = workbench.transactions().find((l) => l.name === 'Berta Sandkorn')!, bill = workbench.documentsLike((e) => e.type === 'purchaseinvoice' && e.status !== 'unchecked')[0]!, plan = workbench.planLink(paid.id, [bill.id]);
    assert.match('no' in plan ? plan.no : '', /^Mit dieser Zahlung hast du 120,00.€ bekommen\. .*die du selbst bezahlst\. Welche Rechnung hat dein Kunde damit bezahlt\?/);
  }
});

test('eine Anzahlung nennt er beim Namen, auch in der Übersicht', async (t) => {
  const { workbench, chat, close } = await openPractice({ business: businesses.ferien!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const deposit = workbench.transactions().find((l) => l.name === 'Paul Windfang')!;
  assert.match(deposit.match!.message, /^Laut Verwendungszweck ist das eine Anzahlung: „Anzahlung Januar, kleine Wohnung“/);
  await chat.order({ command: 'status', said: '' });
  assert.match(chat.page().messages.at(-1)!.items!.join('\n'), /Eingang noch ungeklärt: .*Paul Windfang, 200,00.€ vom [\d.]+, „Anzahlung Januar, kleine Wohnung“/);
});

test('was der Nutzer nach der Liste bestätigt hat, steht im Logbuch als seine Bestätigung', async (t) => {
  const { workbench, chat, close } = await openPractice({ business: electrician, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  await workbench.begin({ job: 'readTransactions' });
  const sure = workbench.transactions().filter((l) => l.match?.sure && l.state !== 'assigned');
  assert.ok(sure.length > 0);
  await chat.order({ command: 'linkTransactions', said: '' });
  const asked = chat.page().waiting.at(-1)!;
  assert.ok(asked.items!.some((i) => i.includes(sure[0]!.name)));
  await chat.answer(asked.id, true);
  while (chat.page().messages.some((m) => m.state === 'running')) await new Promise((r) => setTimeout(r, 20));
  const links = workbench.log().filter((e) => sure.some((l) => e.subject.includes(l.name)));
  assert.ok(links.length > 0);
  assert.deepEqual([...new Set(links.map((e) => e.by))], ['user']);
});

test('eine Praxis mit steuerfreien Leistungen gilt nicht als Kleinunternehmer', async (t) => {
  const { workbench, chat, close } = await openPractice({ business: businesses.praxis!, live: new Live(), visible: false, models: 'ohne-modelle', today: () => today, pauseMs: 0 });
  t.after(close);
  await workbench.start();
  assert.deepEqual([workbench.taxFree, workbench.smallBusiness], [true, false]);
  assert.equal(workbench.companyFacts?.legalForm, 'Freiberufler');
  const none = { at19: 0, at7: 0, untaxed: 0, tips: 0 };
  await chat.order({ command: 'bookTakings', said: '', takings: { date: today, cash: { ...none, untaxed: 6415 }, card: none, provider: '' } });
  const asked = chat.page().waiting.at(-1)!;
  assert.match(asked.items!.join(' '), /Einnahmen 64,15.€/);
  assert.doesNotMatch([asked.text, ...asked.items!].join(' '), /Kleinunternehmer/);
  await chat.order({ command: 'bookTakings', said: '', takings: { date: '2026-12-23', cash: none, card: { ...none, untaxed: 428000 }, provider: 'Rezeptfix', pooled: true } });
  const pooled = chat.page().waiting.at(-1)!;
  assert.match([pooled.text, ...pooled.items!].join(' '), /Einnahmen aus der Abrechnung von Rezeptfix vom 23\.12\.2026 buchen\? Sie bleiben offen.*Laut Abrechnung 4\.280,00.€/);
  assert.doesNotMatch([pooled.text, ...pooled.items!].join(' '), /Karte|Kasse|Tageseinnahmen/);
  await chat.answer(pooled.id, true);
  await chat.settled();
  assert.match(chat.page().messages.at(-1)!.text, /^Die Einnahmen aus der Abrechnung von Rezeptfix vom 23\.12\.2026 sind gebucht\. Häng die Abrechnung/);
  assert.match(workbench.log().map((r) => JSON.stringify(r)).join(), /Einnahmen aus der Abrechnung von Rezeptfix/);
  await chat.order({ command: 'prepareVat', said: '' });
  assert.match(chat.page().messages.at(-1)!.text, /^Mit steuerfreien Leistungen gibst du in der Regel keine Voranmeldung ab\./);
  await chat.order({ command: 'invoiceFromQuote', said: '', name: 'Spanplatte', target: 'invoice', from: 'quotation', serviceDay: today });
  const last = chat.page().messages.at(-1)!;
  assert.match([last.text, ...last.items ?? []].join(' '), /Ohne Umsatzsteuer, denn deine Leistungen sind steuerfrei\./);
});
