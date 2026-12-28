import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Rule } from '../src/core/rules.ts';
import { acceptProposal, processReceipts, type Flow } from '../src/flow/processReceipts.ts';
import { readBooked } from '../src/flow/readBooked.ts';
import { reviewBookings } from '../src/flow/reviewBookings.ts';
import { Logbook, type LogEntry, type Trigger } from '../src/storage/logbook.ts';
import { QuestionStore } from '../src/storage/questionStore.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';
import { TextStore } from '../src/storage/textStore.ts';
import type { PlayedVoucher } from './fixtures/playedVoucher.ts';

const rule = (category: string): Rule => ({ type: 'book', name: 'Turmfunk', text: `Turmfunk ist immer ${category}.`, when: { suppliers: ['Turmfunk'], toCents: 100000 }, category, autonomous: true });
const text = (n: number) => `Turmfunk GmbH\nSignalstraße 7, 10001 Beispielstadt\nElektro Ritterberg\nBurgweg 1\n12345 Musterstadt\nRechnung\nRechnungsnummer: T-${n}\nDatum: 0${n}.12.2026\nAnschluss  19 %  33,53 €\nGesamtbetrag brutto  39,90 €`;
const categories = ['Porto', 'Telekommunikation', 'Bürobedarf'].map((name) => ({ id: name, name, type: 'outgo' }));

/** Zwei Belege, von einer falschen Regel schon als Porto gebucht. */
async function setUp() {
  const vouchers = new Map([1, 2].map((n) => [`b${n}`, {
    id: `b${n}`, type: 'purchaseinvoice', voucherStatus: 'unchecked', voucherNumber: `T-${n}`, voucherDate: `2026-12-0${n}`, contactName: 'Turmfunk GmbH', totalGrossAmount: 39.9, taxType: 'gross', files: [`${n}`], voucherItems: [],
  } as PlayedVoucher]));
  const flow: Flow = {
    api: {
      get: async <T>(path: string) => {
        if (path === '/profile') return { companyName: 'Elektro Ritterberg' } as T;
        if (path === '/posting-categories') return categories as T;
        if (path.startsWith('/voucherlist')) return { last: true, content: [...vouchers.values()].map((v) => ({ ...v, voucherType: v.type, totalAmount: v.totalGrossAmount, createdDate: v.voucherDate, archived: false })) } as T;
        return structuredClone(vouchers.get(path.split('/')[2]!)) as T;
      },
      put: async <T>(path: string, body: unknown) => { vouchers.set(path.split('/')[2]!, { ...body as PlayedVoucher, id: path.split('/')[2]! }); return {} as T; },
      download: async (file) => Buffer.from(text(Number(file))),
    },
    rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), logbook: new Logbook(':memory:'), texts: new TextStore(':memory:'), today: '2026-12-24', readFile: async (file) => Buffer.from(file).toString(),
  };
  const { id } = flow.rules.add(rule('Porto'));
  assert.deepEqual((await processReceipts(flow, { write: true })).map((r) => r.did), ['booked', 'booked']);
  const category = (voucher: string) => vouchers.get(voucher)!.voucherItems[0]!.categoryId;
  return { flow, vouchers, category, replace: (next: Rule) => flow.rules.change(id, flow.rules.list()[0]!.version, next) };
}

test('F3: Nach einer geänderten Regel wird jede betroffene Buchung zur Rückfrage, und das Ja berichtigt sie', async () => {
  const { flow, category, replace } = await setUp();
  assert.equal((await reviewBookings(flow)).asked, 0, 'solange die Regel gilt, ist nichts zu tun');
  replace(rule('Telekommunikation'));
  assert.deepEqual(await reviewBookings(flow), { asked: 2, locked: [], payments: [], unread: 0 });
  assert.equal(category('b1'), 'Porto', 'ohne Ja ändert sich nichts');
  const [first] = flow.questions.open();
  assert.match(first!.decision.questions[0]!.message, /als Porto, nach deiner damaligen Regel „Turmfunk ist immer Porto\.“\. Nach deinen heutigen Regeln wäre es Telekommunikation\./);

  // Ein gewöhnlicher Lauf räumt die Fragen nicht weg, obwohl die Belege längst gebucht sind.
  await processReceipts(flow, { write: true });
  assert.equal(flow.questions.open().length, 2);
  assert.equal((await acceptProposal(flow, first!, 'desktop'))!.outcome, 'done');
  assert.equal(category('b1'), 'Telekommunikation');
  assert.equal((flow.logbook.list().at(-1) as LogEntry).corrects, 1);
  assert.equal((await reviewBookings(flow)).asked, 1, 'das Berichtigte ist erledigt');
  replace(rule('Porto'));
  await reviewBookings(flow);
  assert.deepEqual(flow.questions.open().map((q) => q.receipt.id), ['b1'], 'was wieder stimmt, wird nicht mehr gefragt');
});

test('F3: einem Kleinunternehmer schlägt er keine Kategorie nach § 13b vor, ohne zu sagen, dass sie nicht passt', async () => {
  const { flow, replace } = await setUp(), { get } = flow.api;
  flow.api.get = async <T>(path: string) => (path === '/profile' ? { companyName: 'Elektro Ritterberg', smallBusiness: true } as T : get<T>(path));
  for (const n of [1, 2]) flow.texts.putReading(`b${n}`, [`${n}`], { kind: 'invoice', supplier: 'Turmfunk GmbH', number: `T-${n}`, date: `2026-12-0${n}`, grossCents: 3990, ibans: [], positions: [{ text: 'Montage', taxPercent: 0, netCents: 3990 }] });
  replace(rule('Fremdleistungen §13b'));
  await reviewBookings(flow);
  assert.equal(flow.questions.open().length, 2);
  for (const { decision } of flow.questions.open()) assert.deepEqual(decision.shares, []);
});

test('F3: Zahlungen, die nur eine frühere Regel als privat gebucht hat, nennt er, solange sie nicht gelöst sind', async () => {
  const { flow } = await setUp();
  const line = { id: 'u1', date: '2026-12-03', name: 'Turmfunk GmbH', purpose: 'Kino', cents: -1850 };
  const trigger = { kind: 'rule', rules: [{ id: 1, version: 1, text: 'Turmfunk ist privat.' }] } satisfies Trigger;
  flow.logbook.conclude(flow.logbook.intend({ transaction: line, category: 'Privatentnahmen allgemein', subject: 'Turmfunk GmbH, -18,50 €', trigger, reason: 'Regel' }), 'done');
  assert.deepEqual((await reviewBookings(flow)).payments, ['Turmfunk GmbH, -18,50 €']);
  flow.logbook.conclude(flow.logbook.intend({ released: line, was: [], subject: 'Turmfunk GmbH', trigger: { kind: 'user', device: 'desktop' }, reason: 'Gelöst' }), 'done');
  assert.deepEqual((await reviewBookings(flow)).payments, []);
});

test('F3: selbst Umgebuchtes und Bezahltes bleibt unberührt, Abgelehntes wird nicht wieder gefragt', async () => {
  const { flow, vouchers, category, replace } = await setUp();
  replace(rule('Telekommunikation'));
  await reviewBookings(flow);
  const [first] = flow.questions.open();
  vouchers.get('b1')!.voucherItems[0]!.categoryId = 'Bürobedarf';
  await assert.rejects(acceptProposal(flow, first!, 'desktop'), /inzwischen anders gebucht/);
  assert.equal(category('b1'), 'Bürobedarf');
  assert.deepEqual(flow.questions.open().map((q) => q.receipt.id), ['b2']);

  flow.questions.answer(flow.questions.open()[0]!.id, { kind: 'leave', device: 'desktop' });
  assert.equal((await reviewBookings(flow)).asked, 0);
  vouchers.get('b2')!.voucherStatus = 'paid';
  const { asked, locked } = await reviewBookings(flow);
  assert.deepEqual([asked, locked.length], [0, 1]);
});

test('F3: auch wer nur den Steuersatz oder die Beträge selbst geändert hat, wird nicht gefragt', async () => {
  const { flow, vouchers, replace } = await setUp();
  replace(rule('Telekommunikation'));
  vouchers.get('b1')!.voucherItems[0]!.taxRatePercent = 7;
  const [item] = vouchers.get('b2')!.voucherItems;
  vouchers.get('b2')!.voucherItems = [{ ...item!, amount: 30 }, { ...item!, amount: 9.9 }];
  assert.deepEqual([(await reviewBookings(flow)).asked, flow.questions.open()], [0, []]);
});

test('F3: nach einem Tausch der Datei schlägt er nichts mehr aus dem alten Text vor', async () => {
  const { flow, vouchers, replace } = await setUp();
  replace(rule('Telekommunikation'));
  vouchers.get('b1')!.files = ['9'];
  assert.deepEqual(await reviewBookings(flow), { asked: 1, locked: [], payments: [], unread: 1 });
  assert.deepEqual(flow.questions.open().map((q) => q.receipt.id), ['b2']);
});

test('F3: eine gelöschte Regel ohne Nachfolger fragt ohne Vorschlag', async () => {
  const { flow } = await setUp();
  flow.rules.remove(1, 1);
  await reviewBookings(flow);
  const [question] = flow.questions.open();
  assert.deepEqual(question!.decision.shares, []);
  assert.match(question!.decision.questions[0]!.message, /keine Kategorie/);
});

test('Bestand lesen: nur gebuchte Eingangsrechnungen mit echtem Lieferanten aus den letzten zwei Jahren', async () => {
  const { flow, vouchers } = await setUp();
  vouchers.set('alt', { ...vouchers.get('b1')!, id: 'alt', voucherDate: '2023-01-01' });
  vouchers.set('b3', { ...vouchers.get('b1')!, id: 'b3', voucherDate: '2026-12-03' });
  for (const id of ['s1', 's2', 's3']) vouchers.set(id, { ...vouchers.get('b1')!, id, contactName: 'Sammellieferant' });
  vouchers.set('neu', { ...vouchers.get('b1')!, id: 'neu', voucherStatus: 'unchecked' });
  assert.deepEqual((await readBooked(flow.api, '2026-12-24')).map((b) => [b.id, b.categories]), [['b3', ['Porto']], ['b2', ['Porto']], ['b1', ['Porto']]]);
});

test('wird aus einer Buchung ein Geschäftsessen, fragt er auch nach Anlass und Teilnehmern', async () => {
  const { flow, replace } = await setUp();
  replace(rule('Bewirtungskosten (mit Geschäftspartnern)'));
  await reviewBookings(flow);
  const [first] = flow.questions.open();
  assert.deepEqual(first!.decision.questions.map((q) => q.reason), ['correction', 'meal']);
  await assert.rejects(acceptProposal(flow, first!, 'desktop'), /Anlass und Teilnehmer/);
});

test('F3: Was der Nutzer ohne Regel bestätigt hat, fragt er nicht wieder', async () => {
  const { flow } = await setUp();
  for (const { id, version } of flow.rules.list()) flow.rules.remove(id, version);
  const list = flow.logbook.list.bind(flow.logbook);
  flow.logbook.list = () => list().map((e) => ({ ...e, trigger: { kind: 'user', device: 'desktop' } as const }));
  assert.equal((await reviewBookings(flow)).asked, 0);
});

test('F3: Hat ein Modell den Beleg abgelesen, vergleicht er mit dessen Angaben', async () => {
  const { flow, replace } = await setUp();
  replace({ ...rule('Porto'), when: { suppliers: ['Zahnrad'] } } as Rule);
  for (const n of [1, 2]) flow.texts.putReading(`b${n}`, [`${n}`], { kind: 'invoice', supplier: 'Zahnrad GmbH', number: `T-${n}`, date: `2026-12-0${n}`, grossCents: 3990, ibans: [], positions: [{ text: 'Anschluss', netCents: 3353, taxPercent: 19 }] });
  assert.equal((await reviewBookings(flow)).asked, 0);
});
