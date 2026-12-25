import { readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { german } from '../src/core/day.ts';
import { feeAccount, isFee } from '../src/core/withoutReceipt.ts';
import { readText } from '../src/core/readText.ts';
import { readDocument } from '../src/documents/readDocument.ts';
import { company, gross, lines, toPdf } from '../src/practice/paper.ts';
import { PracticeLexware } from '../src/practice/practiceLexware.ts';
import { booked, inFolder, invoices, unpaid, waiting } from '../src/practice/story.ts';
import { Live } from '../src/server/live.ts';
import { openPractice } from '../src/server/practice.ts';
import type { Job, TransactionRow } from '../src/server/protocol.ts';

const today = '2026-12-24';

test('jeder Übungsbeleg lässt sich lesen wie ein echter', async () => {
  const lexware = new PracticeLexware({ today, read: async () => '' });
  for (const told of [...booked.map((b) => b.paper), unpaid.paper, ...waiting, inFolder]) {
    const paper = lexware.paper(told);
    const read = readText(await readDocument(toPdf(lines(paper)), 'ohne-modelle'), company);
    assert.deepEqual([read.supplier, read.number, read.date, read.grossCents, read.ibans, read.positions], [paper.supplier, paper.number, paper.date, gross(paper), [paper.iban], paper.positions]);
  }
});

const translateSales = async () => ({ kind: 'invoice' as const, customer: invoices[0]!.customer, items: [{ name: 'Montage', quantity: 2, unit: 'Stunde', unitCents: 8000 }] });

test('ein Rundgang durch den Übungsbetrieb: hochladen, buchen, fragen, verknüpfen, erinnern', async (t) => {
  const live = new Live();
  const { workbench, close } = await openPractice({ live, visible: false, models: 'ohne-modelle', today: () => today, translate: () => Promise.reject(new Error('Ohne KI.')), translateSales, choose: async () => ({ command: 'unclear' }), pauseMs: 0 });
  t.after(close);
  await workbench.start();
  const run = async (job: Job) => { workbench.begin({ job }); while (live.busy) await new Promise((r) => setTimeout(r, 20)); };
  const failed = () => live.activity.steps.filter((s) => s.state === 'failed').map((s) => s.text);
  assert.deepEqual([workbench.overview().stage, workbench.overview().open], ['practice', { receipts: 6, questions: 0, transactions: 0 }]);

  await run('uploadReceipts');
  assert.deepEqual([(await workbench.inbox()).waiting, workbench.overview().open.receipts], [[], 7]);
  await run('bookReceipts');
  assert.deepEqual(workbench.receipts().filter((r) => r.state === 'booked').map((r) => r.number).sort(), ['FK-705', 'TT-4105']);
  const doubts = workbench.questions().map((q) => `${q.number}: ${q.doubts.join(' ')}`).join('\n');
  for (const expected of [/TT-4106: .*ungewöhnlich/, /DE-55080: .*möglicher Betrug/, /DE-55072: .*Zu wenig Vergleich/, /RW-1301: .*noch keine Regel/, /RP-884: .*noch keine Regel/]) assert.match(doubts, expected);
  const book = workbench.questions().find((q) => q.number === 'DE-55072')!;
  assert.deepEqual(book.proposal?.map((s) => s.category), ['Materialeinkauf', 'Zeitschriften/Bücher']);
  await workbench.answer(book.id, { answer: 'book' });

  await run('suggestRules');
  assert.ok(workbench.suggestions().some((s) => s.source === 'books' && /Rabenpost/.test(s.text)));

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
  const [advisor, ...more] = workbench.bookRules('Federkiel');
  assert.deepEqual(more, []);
  const open = workbench.questions().length;
  const fix = await workbench.planRuleFix(advisor!.id, 'Die Regel für Federkiel war falsch, richtig ist Porto', 'Federkiel');
  assert.deepEqual([fix.booked.length, fix.fixed?.type === 'book' && fix.fixed.category, workbench.bookRules('Federkiel')[0]!.text], [1, 'Porto', advisor!.text]);
  assert.match(fix.booked[0]!, /FK-705/);
  workbench.fixRule(fix);
  assert.throws(() => workbench.fixRule(fix), /inzwischen geändert/);
  await run('reviewBookings');
  assert.deepEqual([workbench.questions().length, workbench.questions().find((q) => q.number === 'FK-705')!.proposal![0]!.category], [open + 1, 'Porto']);
  // Doch richtig gewesen: Zurückgeändert, erledigt sich die Rückfrage von selbst.
  workbench.fixRule(await workbench.planRuleFix(advisor!.id, 'Richtig sind Buchführungskosten', 'Federkiel'));
  await run('reviewBookings');
  assert.equal(workbench.questions().length, open);

  await run('linkTransactions');
  const rows = (): Record<string, TransactionRow> => Object.fromEntries(workbench.transactions().map((r) => [r.name.split(' ')[0], r]));
  assert.deepEqual(Object.values(rows()).map((r) => [r.state, r.confirm, r.missing]), [
    ['assigned', undefined, undefined], ['assigned', undefined, undefined], ['assigned', undefined, undefined], ['open', 'discount', undefined], ['open', 'private', undefined], ['open', undefined, true], ['open', undefined, true],
  ]);
  for (const name of ['Drachenfels', 'Kino']) await workbench.confirmTransaction(rows()[name]!.id, rows()[name]!.match!.message);
  assert.equal(workbench.transactions().filter((r) => r.state === 'assigned').length, 5);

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

  // Beides war falsch: Der Umsatz ist danach wieder ganz offen. Ein gelöster Beleg wartet wieder auf seine Zahlung.
  const parts = await workbench.viewAssigned(part!.id);
  assert.equal(parts.length, 2);
  await workbench.release(part!.id, parts);
  assert.deepEqual([split().state, split().openCents], ['open', undefined]);
  const [paid] = workbench.assignedTo((l) => l.name.startsWith('Turmfunk'));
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
  assert.deepEqual([rows()['Turmfunk']!.state, rows()['Kino']!.state], ['open', 'open']);
  for (const name of ['Turmfunk', 'Kino']) await workbench.confirmTransaction(rows()[name]!.id, rows()[name]!.match!.message);
  assert.deepEqual([rows()['Turmfunk']!.state, rows()['Kino']!.state], ['assigned', 'assigned']);

  // Kontogebühren kommen ohne Beleg, alle auf einmal und die älteste zuerst.
  const fees = workbench.withoutReceipt(isFee);
  assert.deepEqual(fees.map((l) => l.cents), [-890, -890]);
  assert.ok(fees[0]!.date < fees[1]!.date);
  assert.deepEqual(await workbench.bookTogether(fees.map((l) => l.id), feeAccount), { done: 2 });
  assert.deepEqual([workbench.withoutReceipt(isFee), (await workbench.viewAssigned(fees[0]!.id))[0]], [[], 'Nebenkosten des Geldverkehrs (6855), 8,90 €']);
  const again = await workbench.bookTogether([fees[0]!.id], feeAccount);
  assert.deepEqual([again.done, typeof again.problem], [0, 'string']);

  const sales = await workbench.draftSales('Rechnung über 2 Stunden Montage zu 80 €');
  assert.deepEqual([sales.netCents, sales.grossCents], [16000, 19040]);
  await workbench.createSales(sales.draft);
  await assert.rejects(workbench.createSales(sales.draft), /nicht mehr/);

  const offer = workbench.quotes()[0]!;
  const seen = await workbench.viewQuote(offer.id);
  assert.deepEqual([seen.number, seen.grossCents, seen.lines.length], ['AG-1007', 116620, 2]);
  await workbench.invoiceQuote(offer.id, seen.grossCents);
  await assert.rejects(workbench.viewQuote(offer.id), /schon eine Rechnung/);

  await workbench.remind('rechnung-1');
  await run('checkBooks');
  assert.deepEqual(workbench.reports().invoices.map((i) => [i.number, i.reminder]), [['RE-1029', 'done'], ['RE-1034', undefined]]);
  workbench.begin({ job: 'collectBinder', binder: { from: '2020-01', to: today.slice(0, 7), supplier: 'Drachenfels' } });
  while (live.busy) await new Promise((r) => setTimeout(r, 20));
  const { binder } = workbench.reports();
  assert.ok(binder && binder.count > 0);
  assert.deepEqual(binder.withoutFile, []);
  assert.equal((await readdir(binder.folder)).length, binder.count + 1);
  assert.deepEqual((await workbench.inbox()).waiting, [], 'die Mappe wird nicht wieder hochgeladen');
  assert.ok(workbench.log().every((e) => e.outcome === 'done'));
  assert.deepEqual(failed(), [`Ich buche Burgbank vom ${german(fees[0]!.date)} als ${feeAccount}.`]);
});
