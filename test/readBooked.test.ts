import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shiftDay } from '../src/core/period.ts';
import { readBooked } from '../src/flow/readBooked.ts';
import type { Rule } from '../src/core/rules.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';
import type { PublicApi } from '../src/lexware/publicApi.ts';
import { ShareStore } from '../src/storage/shareStore.ts';

const voucher = (id: string, contactName: string, voucherDate: string) => ({ id, contactName, voucherDate, voucherType: 'purchaseinvoice', voucherStatus: 'paid', voucherNumber: id, totalAmount: 10, currency: 'EUR', createdDate: voucherDate, updatedDate: voucherDate, archived: false });
const several = (count: number, supplier: string, from = '2026-06-01') => Array.from({ length: count }, (_, i) => voucher(`${supplier} ${i}`, supplier, shiftDay(from, i)));

async function run(content: ReturnType<typeof voucher>[], rules: Rule[] = [], declined: string[] = [], known?: ShareStore) {
  const read: string[] = [];
  const api = {
    get: async (path: string) => {
      if (path === '/posting-categories') return [{ id: 'k', name: 'Telekommunikation' }];
      if (path.startsWith('/voucherlist')) return { last: true, content };
      read.push(path.replace('/vouchers/', ''));
      return { voucherItems: [{ categoryId: 'k', amount: 10 }] };
    },
  } as unknown as PublicApi;
  const booked = await readBooked(api, '2026-12-24', rules, undefined, declined, known);
  if (!known) assert.deepEqual(booked.map((b) => b.id), read);
  assert.ok(booked.every((b) => b.categories[0] === 'Telekommunikation'));
  return read;
}

test('für Regelvorschläge liest er je Lieferant die jüngsten 30 Belege der letzten zwei Jahre, erst von allen einige', async () => {
  const phone = several(35, 'Turmfunk');
  const post = several(3, 'Rabenpost', '2024-12-24');
  const read = await run([...several(2, 'Kistenwerk'), voucher('zu alt', 'Rabenpost', '2024-12-23'), ...post, ...phone]);
  assert.deepEqual(read, [...phone.slice(25).reverse(), ...post.reverse(), ...phone.slice(5, 25).reverse()].map((v) => v.id), 'zwei Belege genügen für keinen Vorschlag');
});

test('auch bei sehr vielen Belegen dauert es nicht länger als rund 300 Anfragen', async () => {
  const read = await run(Array.from({ length: 60 }, (_, i) => several(10, `Lieferant ${i}`)).flat());
  assert.equal(read.length, 300);
});

test('Lieferanten mit einer Regel kommen zuletzt, damit für die übrigen etwas übrig bleibt', async () => {
  const known = Array.from({ length: 31 }, (_, i) => several(30, `Turmfunk ${i}`)).flat(), fresh = several(5, 'Rabenpost');
  const rule: Rule = { type: 'book', name: 'Turmfunk', text: 'Turmfunk ist Telekommunikation.', when: { suppliers: ['Turmfunk'] }, category: 'Telekommunikation', autonomous: false };
  assert.equal((await run([...known, ...fresh])).some((id) => id.startsWith('Rabenpost')), false);
  assert.equal((await run([...known, ...fresh], [rule])).filter((id) => id.startsWith('Rabenpost')).length, 5);
  const store = new RuleStore(':memory:');
  for (let i = 0; i < 31; i++) store.decline({ rule: { ...rule, when: { suppliers: [`Turmfunk ${i}`] } } });
  assert.equal((await run([...known, ...fresh], [], store.declinedSuppliers())).filter((id) => id.startsWith('Rabenpost')).length, 5, 'auch nach einem abgelehnten Vorschlag');
  store.close();
});

test('15 Lieferanten mit vielen Belegen nehmen dem 16. nicht den Platz, auch ohne Regel', async () => {
  const many = Array.from({ length: 15 }, (_, i) => several(30, `Marktstand ${i}`)).flat();
  assert.equal((await run([...many, ...several(5, 'Rabenpost')])).filter((id) => id.startsWith('Rabenpost')).length, 5);
});

test('was er schon gelesen hat, liest er für den nächsten Vorschlag nicht noch einmal, nur das Geänderte', async (t) => {
  const known = new ShareStore(':memory:'), phone = several(5, 'Turmfunk');
  t.after(() => known.close());
  assert.equal((await run(phone, [], [], known)).length, 5);
  assert.deepEqual(await run(phone, [], [], known), []);
  assert.deepEqual(await run(phone.map((v, i) => (i === 2 ? { ...v, updatedDate: '2026-12-01' } : v)), [], [], known), ['Turmfunk 2']);
});
