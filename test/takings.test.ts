import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { difference, partCents, takingsItems, takingsNumber, type Takings } from '../src/core/takings.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { createTakings, planTakings, type TakingsPlan } from '../src/lexware/takings.ts';
import { PracticeLexware } from '../src/practice/practiceLexware.ts';
import { Logbook } from '../src/storage/logbook.ts';

const today = '2026-12-25', none = { at19: 0, at7: 0, untaxed: 0, tips: 0 };
const evening: Takings = { date: '2026-12-24', cash: { ...none, at19: 2380, at7: 10700, tips: 500 }, card: { ...none, at7: 21400 }, provider: 'Kartenritter' };
function setUp(t: TestContext) {
  const lexware = new PracticeLexware({ today, read: async () => '', pauseMs: 0 }), logbook = new Logbook(':memory:');
  t.after(() => logbook.close());
  const create = (plan: TakingsPlan, api: Pick<PracticeLexware, 'get' | 'post' | 'put'> = lexware) => createTakings(api, logbook, { plan, today, trigger: { kind: 'user', device: 'desktop' }, settleMs: 0 });
  return { lexware, logbook, create, plan: (takings = evening) => planTakings(lexware, takings, today) };
}

test('je Steuersatz eine Position, Trinkgeld für Mitarbeitende ohne Steuer', () => {
  assert.equal(partCents(evening.cash), 13580);
  assert.deepEqual(takingsItems(evening.cash).map((i) => [i.category, i.taxPercent, i.cents, i.taxCents]), [['Einnahmen', 19, 2380, 380], ['Einnahmen', 7, 10700, 700], ['Durchlaufende Posten', 0, 500, 0]]);
});

test('bar und Karte sind zwei Belege, und derselbe Tag wird kein zweites Mal gebucht', async (t) => {
  const { lexware, logbook, create, plan } = setUp(t), planned = await plan();
  assert.deepEqual(planned.vouchers.map((v) => [v.side, v.number, v.name, v.cents]), [['cash', 'KASSE-2026-12-24', 'Tageseinnahmen bar', 13580], ['card', 'KASSE-2026-12-24-KARTE', 'Kartenritter', 21400]]);
  const { outcome, vouchers } = await create(planned);
  assert.equal(outcome, 'done');
  const card = await lexware.get<{ type: string; voucherStatus: string; totalTaxAmount: number; dueDate: string }>(`/vouchers/${vouchers[1]!.id}`);
  assert.deepEqual([card.type, card.voucherStatus, card.totalTaxAmount, card.dueDate.slice(0, 10)], ['salesinvoice', 'open', 14, '2027-01-07']);
  assert.match(showEntry(logbook.list()[0]!), /Tageseinnahmen vom 24\.12\.2026, 349,80.€/);
  await assert.rejects(create(planned), /inzwischen etwas geändert/, 'dasselbe Ja zweimal');
  // Der bare steht noch nicht im Kassenbuch. Das holt derselbe Auftrag nach, neue Belege entstehen dabei nicht.
  const again = await plan();
  assert.ok(again.vouchers.every((v) => v.id));
  assert.equal((await create(again)).outcome, 'done');
  assert.equal(logbook.list().length, 1);
  lexware.enterCash({ date: evening.date, cents: 13580, number: 'KASSE-2026-12-24' });
  await assert.rejects(plan(), /schon gebucht/);
});

test('was fehlt oder nicht passt, sagt er vorher', async (t) => {
  const { plan, lexware } = setUp(t);
  await assert.rejects(plan({ ...evening, date: '2026-12-26' }), /Zukunft/);
  await assert.rejects(plan({ ...evening, provider: '' }), /Wer zahlt dir die Kartenzahlungen aus/);
  await assert.rejects(plan({ ...evening, cash: { ...none, untaxed: 100 } }), /Wie viel davon hat 7 %/);
  await assert.rejects(plan({ ...evening, cash: none, card: none }), /Wie viel hast du eingenommen/);
  const small = { get: async <T>(path: string) => (path === '/profile' ? { smallBusiness: true } as T : lexware.get<T>(path)) };
  await assert.rejects(planTakings(small, evening, today), /ohne Steuersatz/);
  assert.equal((await planTakings(small, { ...evening, cash: { ...none, untaxed: 4000 }, card: none }, today)).vouchers[0]!.items[0]!.category, 'Einnahmen als Kleinunternehmer');
});

test('bricht es nach dem ersten Beleg ab, bleibt es unklar und nichts geht doppelt hinaus', async (t) => {
  const { lexware, logbook, create, plan } = setUp(t);
  let posts = 0;
  const flaky = { get: lexware.get.bind(lexware), put: lexware.put.bind(lexware), post: async <T>(path: string, body?: unknown): Promise<T> => { if (++posts === 2) throw new LexwareError('Abgelehnt.', 406); return lexware.post<T>(path, body); } } as Pick<PracticeLexware, 'get' | 'post' | 'put'>;
  assert.equal((await create(await plan(), flaky)).outcome, 'unclear');
  assert.deepEqual((await plan()).vouchers.map((v) => !!v.id), [true, false]);
  await assert.rejects(create(await plan()), /in zehn Minuten/);
  assert.equal(logbook.list().length, 1);
});

test('wofür das Geld war, steht in den Worten des Nutzers am Beleg und im Logbuch', async (t) => {
  const { lexware, logbook, create, plan } = setUp(t), { vouchers } = await create(await plan({ ...evening, card: none, note: 'Zehnerkarte' }));
  assert.equal((await lexware.get<{ remark: string }>(`/vouchers/${vouchers[0]!.id}`)).remark, 'Tageseinnahmen bar: Zehnerkarte');
  assert.match(showEntry(logbook.list()[0]!), /Zehnerkarte/);
});

test('ein bar bezahlter Tag wird mit eigenen Belegen über den Unterschied berichtigt, auch mehrmals', async (t) => {
  const { lexware, logbook, create, plan } = setUp(t), number = 'KASSE-2026-12-24', read = (id: string) => lexware.get<{ type: string; totalGrossAmount: number; totalTaxAmount: number; remark: string }>(`/vouchers/${id}`);
  await create(await plan());
  lexware.enterCash({ date: evening.date, cents: 13580, number });
  // Weniger mit 7 %, dafür mehr mit 19 %, und das Trinkgeld fällt weg.
  const right = await plan({ ...evening, cash: { ...none, at19: 4760, at7: 5350 }, card: none });
  assert.deepEqual([right.cashBefore, right.kept], [13580, [{ side: 'card', cents: 21400 }]]);
  assert.deepEqual(right.vouchers.map((v) => [v.number, v.cents, v.paid]), [[number, 13580, true], [`${number}-K1`, 2380, undefined], [`${number}-K2`, -5850, undefined]]);
  const { outcome, vouchers } = await create(right), minus = await read(vouchers[2]!.id!);
  assert.equal(outcome, 'done');
  assert.deepEqual([minus.type, minus.totalGrossAmount, minus.totalTaxAmount, minus.remark], ['salescreditnote', 58.5, 3.5, 'Korrektur der Tageseinnahmen bar']);
  assert.match(showEntry(logbook.list()[0]!) + showEntry(logbook.list().at(-1)!), /K1 über 23,80.€ angelegt/);
  // Bleibt es davor stehen, holt derselbe Auftrag nur die Kasseneinträge nach.
  const again = await plan(right.takings);
  assert.deepEqual([again.cashBefore, again.vouchers.map((v) => [v.cents, !!v.id])], [undefined, [[13580, true], [2380, true], [-5850, true]]]);
  lexware.enterCash({ date: evening.date, cents: 2380, number: `${number}-K1` });
  lexware.enterCash({ date: evening.date, cents: -5850, number: `${number}-K2` });
  await assert.rejects(plan(right.takings), /schon gebucht/);
  assert.deepEqual((await plan({ ...right.takings, cash: { ...none, at19: 4760, at7: 6000 } })).vouchers.slice(1).map((v) => [v.number, v.cents]), [[`${number}-K3`, 650]]);
});

test('ein noch offener Kartenbeleg wird selbst geändert', async (t) => {
  const { lexware, logbook, create, plan } = setUp(t), { vouchers: [card] } = await create(await plan({ ...evening, cash: none }));
  const right = await plan({ ...evening, cash: none, card: { ...none, at7: 10700 } });
  assert.deepEqual(right.vouchers.map((v) => [v.id, v.cents, v.was]), [[card!.id, 10700, { cents: 21400 }]]);
  assert.equal((await create(right)).outcome, 'done');
  assert.equal((await lexware.get<{ totalGrossAmount: number }>(`/vouchers/${card!.id}`)).totalGrossAmount, 107);
  assert.match(showEntry(logbook.list()[0]!) + showEntry(logbook.list().at(-1)!), /von 214,00.€ auf 107,00.€ berichtigt/);
});

test('gleiche Summe, anderer Steuersatz: Das eine kommt dazu, das andere geht ab', () => {
  const { more, less } = difference([{ category: 'Einnahmen', taxPercent: 7, cents: 10700 }], takingsItems({ ...none, at19: 11900 }));
  assert.deepEqual([more.map((i) => [i.taxPercent, i.cents, i.taxCents]), less.map((i) => [i.taxPercent, i.cents, i.taxCents])], [[[19, 11900, 1900]], [[7, 10700, 700]]]);
});

test('ein festgeschriebener Tag bleibt, wie er ist, und das gilt nicht als unklar', async (t) => {
  const { lexware, create, plan } = setUp(t);
  await create(await plan());
  const locked = { get: lexware.get.bind(lexware), post: lexware.post.bind(lexware), put: async () => { throw new LexwareError('Fehler 500', 500); } } as Pick<PracticeLexware, 'get' | 'post' | 'put'>;
  const { outcome, detail } = await create(await plan({ ...evening, cash: none, card: { ...none, at7: 100 } }), locked);
  assert.equal(outcome, 'failed');
  assert.match(detail, /festgeschriebenen/);
});

test('hat jemand den Kasseneintrag schon storniert, kommt der alte Beleg mit der Korrektur wieder hinein', async (t) => {
  const { create, plan, lexware } = setUp(t);
  await create(await plan({ ...evening, card: none }));
  // So antwortet eine Liste, in der die Positionen fehlen.
  const bare = { get: async <T>(path: string) => { const found = await lexware.get<T & { content?: object[] }>(path); return path.startsWith('/vouchers?') ? { content: found.content!.map((v) => ({ ...v, voucherItems: undefined })) } as T : found; } };
  const right = await planTakings(bare, { ...evening, card: none, cash: { ...none, at19: 2380, at7: 10000 } }, today);
  assert.deepEqual(right.vouchers.map((v) => [v.cents, !!v.id, v.paid]), [[13580, true, undefined], [-1200, false, undefined]]);
});

test('ist ein ausgezahlter Kartenbeleg mit dem falschen Steuersatz gebucht, sagt er es', async () => {
  const voucher = { id: 'k', type: 'salesinvoice', voucherStatus: 'paid', voucherNumber: 'x', totalGrossAmount: 214, voucherItems: [{ categoryId: 'e', amount: 214, taxRatePercent: 7 }] };
  const api = { get: async <T>(path: string) => (path === '/profile' ? { smallBusiness: false, taxType: 'net' } : path.startsWith('/vouchers?') ? { content: path.includes(takingsNumber(evening.date, 'card')) ? [voucher] : [] } : path === '/posting-categories' ? [{ id: 'e', name: 'Einnahmen', type: 'income' }] : voucher) as T };
  const day = (at7: number, at19: number) => planTakings(api, { ...evening, cash: none, card: { ...none, at7, at19 } }, today);
  await assert.rejects(day(0, 21400), /mit 214,00.€ zu 7 % Umsatzsteuer gebucht/);
  await assert.rejects(day(21400, 0), /sind schon gebucht/);
});
