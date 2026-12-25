import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shiftDay } from '../src/core/period.ts';
import { readBooked } from '../src/flow/readBooked.ts';
import type { PublicApi } from '../src/lexware/publicApi.ts';

const voucher = (id: string, contactName: string, voucherDate: string) => ({ id, contactName, voucherDate, voucherType: 'purchaseinvoice', voucherStatus: 'paid', voucherNumber: id, totalAmount: 10, currency: 'EUR', createdDate: voucherDate, archived: false });
const several = (count: number, supplier: string, from = '2026-06-01') => Array.from({ length: count }, (_, i) => voucher(`${supplier} ${i}`, supplier, shiftDay(from, i)));

async function run(content: ReturnType<typeof voucher>[]) {
  const read: string[] = [];
  const api = {
    get: async (path: string) => {
      if (path === '/posting-categories') return [{ id: 'k', name: 'Telekommunikation' }];
      if (path.startsWith('/voucherlist')) return { last: true, content };
      read.push(path.replace('/vouchers/', ''));
      return { voucherItems: [{ categoryId: 'k' }] };
    },
  } as unknown as PublicApi;
  const booked = await readBooked(api, '2026-12-24');
  assert.deepEqual(booked.map((b) => b.id), read);
  return read;
}

test('für Regelvorschläge liest er je Lieferant die jüngsten 30 Belege der letzten zwei Jahre, die häufigsten Lieferanten zuerst', async () => {
  const phone = several(35, 'Turmfunk');
  const post = several(3, 'Rabenpost', '2024-12-24');
  const read = await run([...several(2, 'Kistenwerk'), voucher('zu alt', 'Rabenpost', '2024-12-23'), ...post, ...phone]);
  assert.deepEqual(read, [...phone.slice(5).reverse(), ...post.reverse()].map((v) => v.id), 'zwei Belege genügen für keinen Vorschlag');
});

test('auch bei sehr vielen Belegen dauert es nicht länger als rund 300 Anfragen', async () => {
  const read = await run(Array.from({ length: 60 }, (_, i) => several(10, `Lieferant ${i}`)).flat());
  assert.equal(read.length, 300);
});
