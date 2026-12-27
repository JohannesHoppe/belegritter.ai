import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { partCents, takingsItems, type Takings } from '../src/core/takings.ts';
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
  const create = (plan: TakingsPlan, api: Pick<PracticeLexware, 'get' | 'post'> = lexware) => createTakings(api, logbook, { plan, today, trigger: { kind: 'user', device: 'desktop' } });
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
  await assert.rejects(plan({ ...evening, cash: { ...none, at7: 100 } }), /schon 135,80.€/);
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
  const flaky = { get: lexware.get.bind(lexware), post: async <T>(path: string, body?: unknown): Promise<T> => { if (++posts === 2) throw new LexwareError('Abgelehnt.', 406); return lexware.post<T>(path, body); } } as Pick<PracticeLexware, 'get' | 'post'>;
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
