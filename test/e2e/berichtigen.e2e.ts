/** Szenario F3 aus docs/testszenarien.md im Testkonto, dazu die Vorschläge aus dem Bestand. Legt je Lauf zwei Belege an. */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { suggestRules } from '../../src/core/learn.ts';
import type { Rule } from '../../src/core/rules.ts';
import { acceptProposal } from '../../src/flow/processReceipts.ts';
import { readBooked } from '../../src/flow/readBooked.ts';
import { planRebook, rebook } from '../../src/flow/rebook.ts';
import { reviewBookings } from '../../src/flow/reviewBookings.ts';
import { bookVoucher } from '../../src/lexware/bookVoucher.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { readEntries } from '../../src/lexware/readBooks.ts';
import { Logbook, type LogEntry } from '../../src/storage/logbook.ts';
import { QuestionStore } from '../../src/storage/questionStore.ts';
import { RuleStore } from '../../src/storage/ruleStore.ts';
import { TextStore } from '../../src/storage/textStore.ts';
import { textPdf } from '../../src/documents/textPdf.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

const run = String(Date.now()).slice(-7);
const supplier = `Turmfunk ${run} GmbH`;
let api: PublicApi;
before(async () => { api = await openTestAccount(); });

const rule = (category: string): Rule => ({ type: 'book', name: 'Turmfunk', text: `Turmfunk ist immer ${category}.`, when: { suppliers: [supplier] }, category, autonomous: true });
const text = `${supplier}\nSignalstraße 7, 10001 Beispielstadt\nElektro Ritterberg\nBurgweg 1\n12345 Musterstadt\nRechnung\nRechnungsnummer: F3-${run}\nDatum: 01.12.2026\nAnschluss  19 %  33,53 €\nGesamtbetrag brutto  39,90 €`;

test('F3: eine falsche Regel wird geändert, ihre Buchung wird zur Rückfrage und nach dem Ja berichtigt', async () => {
  const { id: file, voucherId: id } = await api.upload(new Uint8Array(textPdf(text.split('\n'))), `F3-${run}.pdf`, 'application/pdf');
  // Lexware liest die Datei erst noch und füllt dabei den Beleg.
  const read = () => api.get<{ voucherStatus: string; files: string[] }>(`/vouchers/${id}`);
  for (let i = 0; i < 30 && (await read()).voucherStatus !== 'unchecked'; i++) await sleep(3000);
  assert.deepEqual((await read()).files, [file]);
  const flow = { api, rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), logbook: new Logbook(':memory:'), texts: new TextStore(':memory:'), today: '2026-12-24', readFile: () => Promise.reject(new Error('Hier wird keine Datei gelesen.')) };
  flow.texts.put(id, file, text);
  const wrong = flow.rules.add(rule('Bürobedarf'));
  const first = await bookVoucher(api, flow.logbook, { voucherId: id, supplier, shares: [{ category: 'Bürobedarf', taxPercent: 19, grossCents: 3990, rule: 'Turmfunk' }], trigger: { kind: 'rule', rules: [{ id: wrong.id, version: wrong.version, text: wrong.rule.text }] }, reason: 'Test' });
  assert.equal(first.outcome, 'done', first.detail);
  // Die Belegliste von Lexware kennt einen neuen Beleg erst nach bis zu einer Minute.
  for (let i = 0; i < 20 && !(await readEntries(api)).some((e) => e.id === id); i++) await sleep(4000);

  assert.equal((await reviewBookings(flow)).asked, 0);
  flow.rules.change(wrong.id, wrong.version, rule('Telekommunikation'));
  assert.deepEqual(await reviewBookings(flow), { asked: 1, locked: [], payments: [], unread: 0 });
  const [question] = flow.questions.open();
  assert.match(question!.decision.questions[0]!.message, /als Bürobedarf.*wäre es Telekommunikation/);
  const corrected = await acceptProposal(flow, question!, 'desktop');
  assert.equal(corrected?.outcome, 'done', corrected?.detail);
  const categories = await api.get<{ id: string; name: string }[]>('/posting-categories');
  const { voucherItems } = await api.get<{ voucherItems: { categoryId: string }[] }>(`/vouchers/${id}`);
  assert.deepEqual(voucherItems.map((i) => categories.find((c) => c.id === i.categoryId)?.name), ['Telekommunikation']);
  const log = flow.logbook.list() as LogEntry[];
  assert.equal(log.at(-1)!.corrects, log[0]!.id);
  assert.equal((await reviewBookings(flow)).asked, 0);
});

test('ein gebuchter Beleg wird auf Zuruf umgebucht, Betrag und Steuer bleiben', async () => {
  const { id } = await api.post<{ id: string }>('/vouchers', {
    type: 'purchaseinvoice', voucherStatus: 'unchecked', voucherNumber: `UB-${run}`, voucherDate: '2026-12-02T00:00:00.000+01:00', dueDate: '2026-12-16T00:00:00.000+01:00',
    totalGrossAmount: 39.9, totalTaxAmount: 0, taxType: 'gross', useCollectiveContact: true, contactName: supplier, voucherItems: [],
  });
  const logbook = new Logbook(':memory:'), entry = { id, type: 'purchaseinvoice', status: 'open', name: supplier, number: `UB-${run}`, created: '', grossCents: 3990 };
  await assert.rejects(planRebook(api, entry, 'auf Porto'), /noch gar nicht gebucht/);
  const first = await bookVoucher(api, logbook, { voucherId: id, supplier, shares: [{ category: 'Bürobedarf', taxPercent: 19, grossCents: 3990, rule: '' }], trigger: { kind: 'user', device: 'desktop' }, reason: 'Test' });
  assert.equal(first.outcome, 'done', first.detail);
  const plan = await planRebook(api, entry, 'Buch den Beleg von Bürobedarf auf Porto um');
  assert.deepEqual([plan.from, plan.to], ['Bürobedarf', 'Porto']);
  const done = await rebook(api, logbook, plan, 'Buch ihn um');
  assert.equal(done.outcome, 'done', done.detail);
  const last = logbook.list().at(-1) as LogEntry;
  assert.deepEqual([last.corrects, last.after.items.map((i) => [i.category, i.taxPercent, i.grossCents, i.taxCents])], [first.entry, [['Porto', 19, 3990, 637]]]);
  const categories = await api.get<{ id: string; name: string }[]>('/posting-categories');
  const saved = await api.get<{ totalGrossAmount: number; totalTaxAmount: number; voucherItems: { categoryId: string; amount: number; taxAmount: number; taxRatePercent: number }[] }>(`/vouchers/${id}`);
  assert.deepEqual([saved.totalGrossAmount, saved.totalTaxAmount, saved.voucherItems.map((i) => [categories.find((c) => c.id === i.categoryId)?.name, i.amount, i.taxAmount, i.taxRatePercent])], [39.9, 6.37, [['Porto', 39.9, 6.37, 19]]]);
  await assert.rejects(rebook(api, logbook, plan, 'Noch einmal'), /inzwischen anders gebucht/);
});

test('aus den gebuchten Belegen entstehen Vorschläge, die auf mindestens drei Belegen beruhen', async () => {
  const booked = await readBooked(api, '2026-12-24');
  const suggestions = suggestRules(booked, []);
  console.log(`${booked.length} gebuchte Belege, ${suggestions.length} Vorschläge`);
  assert.ok(suggestions.length > 0, 'Aus so vielen Belegen muss mindestens ein Vorschlag entstehen.');
  for (const s of suggestions) assert.ok(s.evidence.length >= 3, s.rule.text);
});
