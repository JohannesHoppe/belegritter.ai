import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OwnReceipt } from '../src/core/ownReceipt.ts';
import { readDocument } from '../src/documents/readDocument.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { bookOwn, planOwn } from '../src/lexware/ownReceipt.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { PracticeLexware } from '../src/practice/practiceLexware.ts';
import { Logbook } from '../src/storage/logbook.ts';

const today = '2026-12-25', own: OwnReceipt = { date: '2026-12-24', cents: 1800, what: '60 Eier', payee: 'Hof Zinnfeld', why: 'Der Hof gibt keine Belege' };
type Api = Pick<PracticeLexware, 'get' | 'post' | 'attach'>;
function setUp() {
  const lexware = new PracticeLexware({ today, read: async () => '', pauseMs: 0 }), logbook = new Logbook(':memory:');
  const plan = (o = own, category = 'Porto') => planOwn(lexware, o, category, today);
  const book = async (p = plan(), api: Api = lexware) => bookOwn(api, logbook, { plan: await p, company: 'Elektro Ritterberg', today, trigger: { kind: 'user', device: 'desktop' } });
  const find = async (number: string) => (await lexware.get<{ content: { voucherStatus: string; files: string[]; totalGrossAmount: number; voucherItems: { categoryId: string; taxRatePercent: number }[] }[] }>(`/vouchers?voucherNumber=${number}`)).content;
  return { lexware, logbook, plan, book, find };
}

test('bucht ohne Umsatzsteuer, hängt den Eigenbeleg an und nimmt denselben kein zweites Mal', async () => {
  const { lexware, logbook, plan, book, find } = setUp();
  assert.equal((await book()).outcome, 'done');
  const [v, ...more] = await find('EIGEN-2026-12-24');
  assert.deepEqual([v!.voucherStatus, v!.files.length, v!.totalGrossAmount, v!.voucherItems[0]!.taxRatePercent, more.length], ['open', 1, 18, 0, 0]);
  const text = (await readDocument(await lexware.download(v!.files[0]!), 'ohne-modelle')).replace(/\s+/g, ' ');
  for (const part of ['Elektro Ritterberg', 'Belegnummer: EIGEN-2026-12-24', 'Empfänger: Hof Zinnfeld', 'Wofür: 60 Eier', '18,00 €', 'Der Hof gibt keine Belege', 'Ausgestellt am 25.12.2026']) assert.ok(text.includes(part), `${part} fehlt in: ${text}`);
  assert.match(showEntry(logbook.list()[0]!), /Eigenbeleg EIGEN-2026-12-24 gebucht: 60 Eier/);
  await assert.rejects(plan(), /gibt es schon, unter der Nummer EIGEN-2026-12-24\./);
  assert.equal((await plan({ ...own, cents: 900 })).number, 'EIGEN-2026-12-24-2');
});

test('bricht es vor der Datei ab, hängt der nächste Versuch nur sie an', async () => {
  const { lexware, plan, book, find } = setUp();
  const broken: Api = { get: lexware.get.bind(lexware), post: lexware.post.bind(lexware), attach: async () => { throw new LexwareError('weg', 503); } };
  assert.equal((await book(undefined, broken)).outcome, 'unclear');
  const again = await plan();
  assert.equal(again.begun, true);
  assert.equal((await book(Promise.resolve(again))).outcome, 'done');
  assert.deepEqual((await find('EIGEN-2026-12-24')).map((v) => v.files.length), [1]);
});

test('blieb derselbe Betrag vom selben Tag eben unklar, bucht er ihn unter anderer Beschreibung nicht noch einmal', async () => {
  const { lexware, plan, book, find } = setUp();
  const lost: Api = { get: lexware.get.bind(lexware), attach: lexware.attach.bind(lexware), post: async <T>(...all: Parameters<typeof lexware.post>) => { await lexware.post<T>(...all); throw new LexwareError('weg', 503); } };
  assert.equal((await book(undefined, lost)).outcome, 'unclear');
  await assert.rejects(book(plan({ ...own, what: 'Eier' })), /offen, ob es geklappt hat/);
  assert.equal((await find('EIGEN-2026-12-24-2')).length, 0);
  assert.equal((await book(plan({ ...own, cents: 900 }))).outcome, 'done', 'ein anderer Betrag ist etwas anderes');
});

test('lehnt Zukünftiges, Privates und Geschäftsessen ab', async () => {
  const { plan, lexware } = setUp();
  await assert.rejects(plan({ ...own, date: '2026-12-26' }), /in der Zukunft/);
  await assert.rejects(plan(own, 'Privatentnahmen'), /Für Privates/);
  const meals = { get: async <T>(path: string) => (path === '/posting-categories' ? [{ id: 'b', name: 'Bewirtung Geschäftspartner', type: 'outgo' }] as T : lexware.get<T>(path)) };
  await assert.rejects(planOwn(meals as Parameters<typeof planOwn>[0], own, 'Bewirtung', today), /Geschäftsessen/);
});
