import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coversDays, mealCents, mealDays, mealNumber, mealSums, type MealFacts } from '../src/core/mealAllowance.ts';
import { suggestRules } from '../src/core/learn.ts';
import { readDocument } from '../src/documents/readDocument.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { bookOwn, planOwn } from '../src/lexware/ownReceipt.ts';
import { PracticeLexware } from '../src/practice/practiceLexware.ts';
import { Logbook } from '../src/storage/logbook.ts';

const facts = (more: Partial<MealFacts>): MealFacts => ({ from: '2026-12-21', to: '2026-12-21', nights: false, place: 'Grabenstadt', why: 'Montage', ...more });
const daysOf = (more: Partial<MealFacts>) => { const found = mealDays(facts(more)); assert.ok('days' in found, JSON.stringify(found)); return found.days; };
const refusal = (more: Partial<MealFacts>) => { const found = mealDays(facts(more)); return 'days' in found ? 'gebucht' : 'no' in found ? `nein: ${found.no}` : `fehlt: ${found.lack}`; };

test('ein Tag zählt erst ab mehr als acht Stunden', () => {
  assert.deepEqual(daysOf({ left: '07:30', back: '15:31' }), [{ date: '2026-12-21', cents: 1400 }]);
  assert.match(refusal({ left: '07:30', back: '15:30' }), /^nein: .*mehr als 8 Stunden/);
  assert.match(refusal({ hours: 8 }), /^nein/);
  assert.equal(mealCents(daysOf({ hours: 8.5 })), 1400);
  assert.match(refusal({}), /^fehlt: Wie lange/);
  assert.match(refusal({ left: '18:00', back: '07:00' }), /^fehlt: Die Uhrzeiten/);
  assert.match(refusal({ left: '07:00' }), /^fehlt: Wie lange/, 'eine Uhrzeit allein sagt nichts');
});

test('mit Übernachtung zählen An- und Abreise halb und jeder Tag dazwischen ganz, auch über den Monat', () => {
  assert.deepEqual(daysOf({ from: '2026-11-29', to: '2026-12-02', nights: true }).map((d) => [d.date, d.cents]), [['2026-11-29', 1400], ['2026-11-30', 2800], ['2026-12-01', 2800], ['2026-12-02', 1400]]);
  assert.deepEqual(mealSums(daysOf({ from: '2026-11-29', to: '2026-12-02', nights: true })), ['2 Tage zu je 14,00 €', '2 Tage zu je 28,00 €']);
  assert.equal(mealCents(daysOf({ to: '2026-12-22', nights: true })), 2800);
  assert.match(refusal({ nights: true }), /^fehlt: Mit Übernachtung/);
  assert.match(refusal({ from: '2026-12-30', to: '2027-01-02', nights: true }), /^nein: .*Jahreswechsel/);
  assert.match(refusal({ from: '2026-01-05', to: '2026-06-05', nights: true }), /^nein: .*drei Monate/);
  assert.match(refusal({ to: '2026-12-20', nights: true }), /^fehlt: Der letzte Tag/);
});

test('über Mitternacht ohne Übernachtung zählt ein Tag, und zwar der mit mehr Stunden', () => {
  assert.deepEqual(daysOf({ to: '2026-12-22', left: '20:00', back: '05:30' }), [{ date: '2026-12-22', cents: 1400 }]);
  assert.deepEqual(daysOf({ to: '2026-12-22', left: '15:00', back: '01:00' }), [{ date: '2026-12-21', cents: 1400 }]);
  assert.match(refusal({ to: '2026-12-22', left: '20:00', back: '04:00' }), /^nein/);
  assert.match(refusal({ to: '2026-12-22', hours: 10 }), /^fehlt: Um wie viel Uhr/);
  assert.match(refusal({ to: '2026-12-23', hours: 10 }), /^fehlt: .*einzeln/);
});

test('an der Nummer erkennt er jeden Tag wieder, der schon gezählt hat', () => {
  const trip = mealNumber(daysOf({ to: '2026-12-23', nights: true })), day = daysOf({ from: '2026-12-22', to: '2026-12-22', hours: 9 });
  assert.equal(trip, 'VERPFLEGUNG-2026-12-21-BIS-2026-12-23');
  assert.equal(coversDays(trip, day), true);
  assert.equal(coversDays(mealNumber(day), day), true);
  assert.equal(coversDays(mealNumber(day), daysOf({ hours: 9 })), false);
  for (const other of [undefined, '', 'EIGEN-2026-12-22', 'RE-1']) assert.equal(coversDays(other, day), false);
});

test('bucht einen Beleg mit Eigenbeleg, und für dieselbe Zeit keinen zweiten', async () => {
  const today = '2026-12-25', lexware = new PracticeLexware({ today, read: async () => '', pauseMs: 0 }), logbook = new Logbook(':memory:');
  const days = daysOf({ to: '2026-12-23', nights: true }), own = { date: '2026-12-23', cents: mealCents(days), what: 'Grabenstadt', payee: 'Elektro Ritterberg', why: 'Montage', meals: { days, away: 'mit Übernachtung' } };
  const plan = (o = own, on = today) => planOwn(lexware, o, 'Verpflegungsmehraufwendungen', on);
  assert.equal((await bookOwn(lexware, logbook, { plan: await plan(), company: 'Elektro Ritterberg', today, trigger: { kind: 'user', device: 'desktop' } })).outcome, 'done');
  const { content: [v] } = await lexware.get<{ content: { files: string[]; totalGrossAmount: number; voucherItems: { taxRatePercent: number }[] }[] }>('/vouchers?voucherNumber=VERPFLEGUNG-2026-12-21-BIS-2026-12-23');
  assert.deepEqual([v!.totalGrossAmount, v!.voucherItems[0]!.taxRatePercent], [56, 0]);
  const text = (await readDocument(await lexware.download(v!.files[0]!), 'ohne-modelle')).replace(/\s+/g, ' ');
  for (const part of ['Verpflegungspauschale', 'Ort: Grabenstadt', 'Anlass: Montage', '21.12.2026: 14,00 €', '22.12.2026: 28,00 €', 'zusammen 56,00 €']) assert.ok(text.includes(part), `${part} fehlt in: ${text}`);
  assert.ok(!text.includes('keinen Beleg'), text);
  assert.match(showEntry(logbook.list()[0]!), /Verpflegungspauschale VERPFLEGUNG-2026-12-21-BIS-2026-12-23 gebucht/);
  await assert.rejects(plan(), /Diese Pauschale gibt es schon/);
  await assert.rejects(plan({ ...own, why: 'Messe' }), /Je Tag gibt es sie nur einmal/);
  await assert.rejects(plan(own, '2026-12-22'), /noch nicht vorbei/);
});

test('aus mehreren Pauschalen wird kein Regelvorschlag', () => {
  const booked = ['a', 'b', 'c', 'd'].map((id) => ({ id, supplier: 'Elektro Ritterberg', kind: 'invoice' as const, grossCents: 1400, categories: ['Verpflegungsmehraufwendungen'] }));
  assert.deepEqual(suggestRules(booked as Parameters<typeof suggestRules>[0], []), []);
});
