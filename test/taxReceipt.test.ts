import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Rate } from '../src/core/taxPlan.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { bookTaxReceipt, planTaxReceipt } from '../src/lexware/taxReceipt.ts';
import { PracticeLexware } from '../src/practice/practiceLexware.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { PaperStore } from '../src/storage/paperStore.ts';

const today = '2027-03-05', income: Rate = { tax: 'income', day: '2027-03-10', cents: 184000 }, trade: Rate = { tax: 'trade', day: '2027-05-17', cents: 41200 };
const paper = { bytes: new TextEncoder().encode('%PDF-1.4 Bescheid'), name: 'Bescheid.pdf', type: 'application/pdf' };
type Api = Pick<PracticeLexware, 'get' | 'post' | 'attach'>;
function setUp() {
  const lexware = new PracticeLexware({ today, read: async () => '', pauseMs: 0 }), logbook = new Logbook(':memory:');
  const again = { rate: income, number: 'Einkommensteuer-2027-03-10', name: 'Einkommensteuer', payee: 'Finanzamt', begun: false };
  const book = async (rate: Rate, { company = false, api = lexware as Api } = {}) => bookTaxReceipt(api, logbook, { plan: await planTaxReceipt(lexware, rate, company) ?? again, company, paper, trigger: { kind: 'user', device: 'desktop' } });
  const find = async (number: string) => (await lexware.get<{ content: { voucherStatus: string; files: string[]; totalGrossAmount: number; totalTaxAmount: number; dueDate: string; voucherItems: { categoryId: string }[] }[] }>(`/vouchers?voucherNumber=${encodeURIComponent(number)}`)).content;
  const nameOf = async (id: string) => (await lexware.get<{ id: string; name: string }[]>('/posting-categories')).find((c) => c.id === id)?.name;
  return { lexware, logbook, book, find, nameOf };
}

test('je Rate ein offener Beleg ohne Umsatzsteuer, in der Kategorie der Steuer und mit dem Bescheid daran', async () => {
  const { lexware, logbook, book, find, nameOf } = setUp();
  for (const [rate, number, name, company] of [[income, 'Einkommensteuer-2027-03-10', 'Einkommensteuer', false], [trade, 'Gewerbesteuer-2027-05-17', 'Gewerbesteuer', false], [income, 'Körperschaftsteuer-2027-03-10', 'Körperschaftsteuer', true]] as const) {
    assert.equal((await book(rate, { company })).outcome, 'done');
    const [v, ...more] = await find(number);
    assert.deepEqual([v!.voucherStatus, v!.files.length, v!.totalGrossAmount, v!.totalTaxAmount, v!.dueDate.slice(0, 10), more.length], ['open', 1, rate.cents / 100, 0, rate.day, 0]);
    assert.equal(await nameOf(v!.voucherItems[0]!.categoryId), name);
    assert.deepEqual(await lexware.download(v!.files[0]!), paper.bytes);
  }
  assert.ok(logbook.list().some((e) => /Einkommensteuer, Vorauszahlung mit Bescheid, Beleg Einkommensteuer-2027-03-10/.test(showEntry(e))));
});

test('denselben Beleg gibt es kein zweites Mal, und bei anderem Betrag sagt er, was da steht', async () => {
  const { lexware, book } = setUp();
  await book(income);
  assert.equal(await planTaxReceipt(lexware, income, false), undefined);
  await assert.rejects(book(income), /gibt es schon, unter der Nummer Einkommensteuer-2027-03-10/);
  await assert.rejects(book({ ...income, cents: 200000 }), /schon ein Beleg über 1\.840,00/);
});

test('fehlt nach einer Störung nur der Bescheid, hängt der nächste Versuch ihn an', async () => {
  const { lexware, book, find } = setUp();
  const api: Api = { get: lexware.get.bind(lexware), post: lexware.post.bind(lexware), attach: async () => { throw new LexwareError('weg', 503); } };
  assert.equal((await book(income, { api })).outcome, 'unclear');
  assert.equal((await book(income)).outcome, 'done');
  assert.deepEqual((await find('Einkommensteuer-2027-03-10')).map((v) => v.files.length), [1]);
});

test('der Bescheid bleibt je Steuer und Jahr liegen, ein neuer ersetzt ihn', () => {
  const papers = new PaperStore(':memory:'), bytes = (text: string) => new TextEncoder().encode(text);
  papers.put('income', '2027', { type: 'application/pdf', bytes: bytes('alt') });
  papers.put('income', '2027', { type: 'image/png', bytes: bytes('neu') });
  assert.deepEqual(papers.of('income', '2027'), { type: 'image/png', bytes: bytes('neu') });
  assert.deepEqual([papers.has('income', '2027'), papers.has('trade', '2027'), papers.of('income', '2028')], [true, false, undefined]);
  papers.remove('income', '2027');
  assert.equal(papers.has('income', '2027'), false);
  papers.close();
});
