import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { spentOn } from '../src/flow/spentOn.ts';
import { ShareStore } from '../src/storage/shareStore.ts';
import { testFolder } from './fixtures/testFolder.ts';

const entry = (id: string, more: Partial<Entry> = {}): Entry => ({ id, type: 'purchaseinvoice', status: 'paid', name: `Hof ${id}`, date: '2026-05-04', created: '2026-05-04', updated: '2026-05-05T10:00:00.000+02:00', grossCents: 11900, ...more });
const year = { from: '2026-01', to: '2026-12' };

test('liest jeden Beleg nur einmal, auch nach einem Neustart, und nach einer Änderung in Lexware noch einmal', async (t) => {
  const folder = await testFolder(t, () => { known.close(); }), path = join(folder, 'b.db'), asked: string[] = [], steps: string[] = [];
  let known = new ShareStore(path);
  const items: Record<string, { taxType: string; voucherItems: { amount: number; taxAmount: number; categoryId: string }[] }> = {
    a: { taxType: 'gross', voucherItems: [{ amount: 100, taxAmount: 15.97, categoryId: 'miete' }, { amount: 19, taxAmount: 3.03, categoryId: 'porto' }] },
    b: { taxType: 'net', voucherItems: [{ amount: 100, taxAmount: 19, categoryId: 'miete' }] },
    c: { taxType: 'gross', voucherItems: [{ amount: 30, taxAmount: 0, categoryId: 'miete' }] },
    d: { taxType: 'gross', voucherItems: [{ amount: 119, taxAmount: 19, categoryId: 'porto' }] },
  };
  const api = { get: async <T>(where: string): Promise<T> => {
    if (where === '/posting-categories') return [{ id: 'miete', name: 'Miete/Pacht' }, { id: 'porto', name: 'Porto' }] as T;
    asked.push(where.slice('/vouchers/'.length));
    return items[asked.at(-1)!] as T;
  } };
  const entries = [entry('a'), entry('b'), entry('c', { type: 'purchasecreditnote' }), entry('d'), entry('e', { status: 'unchecked' }), entry('f', { date: '2025-05-04' }), entry('g', { type: 'salesinvoice' })];
  const ask = (category: string, all = entries) => spentOn(api, known, all, { ...year, category }, (text, work) => { steps.push(text); return work(); });

  assert.deepEqual(await ask('Miete'), { count: 3, cents: 10000 + 11900 - 3000, categories: ['Miete/Pacht'], names: ['Hof a', 'Hof b', 'Hof c'] });
  assert.deepEqual(asked.splice(0), ['a', 'b', 'c', 'd']);
  known.close();
  known = new ShareStore(path);
  assert.equal((await ask('Porto')).cents, 1900 + 11900);
  assert.deepEqual([asked, steps.length], [[], 1], 'eine andere Kategorie kostet keine neue Abfrage');
  await ask('Porto', entries.map((e) => (e.id === 'd' ? { ...e, updated: '2026-06-01T10:00:00.000+02:00' } : e)));
  assert.deepEqual(asked.splice(0), ['d']);
  known.forget('a');
  await ask('Miete', entries.slice(0, 3));
  assert.deepEqual(asked.splice(0), ['a'], 'nach dem eigenen Umbuchen');
  await ask('Miete', [entry('a', { status: 'open' }), entry('b')]);
  assert.deepEqual(asked.splice(0), ['a'], 'ein offener kann eben erst in Lexware berichtigt worden sein');
  await assert.rejects(ask('Drachenfutter', [entry('z')]), /gibt es in Lexware nicht/);
  assert.deepEqual(asked, [], 'eine unbekannte Kategorie fällt auf, bevor er liest');
});

test('dauert das Lesen länger, sieht der Nutzer, wie weit er ist', async (t) => {
  const known = new ShareStore(':memory:'), steps: string[] = [];
  t.after(() => known.close());
  const api = { get: async <T>(where: string): Promise<T> => (where === '/posting-categories' ? [{ id: 'm', name: 'Miete' }] : { taxType: 'gross', voucherItems: [{ amount: 1, taxAmount: 0, categoryId: 'm' }] }) as T };
  const sum = await spentOn(api, known, Array.from({ length: 120 }, (_, i) => entry(`x${i}`)), { ...year, category: 'Miete' }, (text, work) => { steps.push(text); return work(); });
  assert.equal(sum.cents, 12000);
  assert.deepEqual(steps.map((s) => s.replace(/^.*stehen/, '')), [': 0 von 120 fertig, noch etwa 2 Minuten.', ': 50 von 120 fertig, noch etwa eine Minute.', ': 100 von 120 fertig, noch etwa eine Minute.']);
});
