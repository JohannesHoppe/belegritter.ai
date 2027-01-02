import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { collectBinder, type BinderWish } from '../src/flow/binder.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { testFolder } from './fixtures/testFolder.ts';
import { ShareStore } from '../src/storage/shareStore.ts';

const pdf = new TextEncoder().encode('%PDF-1.4 erfunden');
const listed = (id: string, day: string, more: object = {}) => ({ id, voucherType: 'purchaseinvoice', voucherStatus: 'paid', voucherNumber: `N/${id}`, voucherDate: day, createdDate: day, contactName: 'Gasthof Fallgitter', totalAmount: 119, archived: false, ...more });
const item = (categoryId: string, amount: number, taxAmount: number) => ({ categoryId, amount, taxAmount });

async function setUp(t: TestContext, download: (id: string, resource?: string) => Promise<Uint8Array> = async () => pdf) {
  const root = await testFolder(t);
  const list = [
    listed('b', '2026-03-09'), listed('a', '2026-01-31', { contactName: '=HYPERLINK("x")' }), listed('c', '2026-03-10', { voucherType: 'purchasecreditnote' }), listed('d', '2026-03-11', { contactName: 'Turmfunk' }),
    listed('alt', '2025-12-31'), listed('tank', '2025-11-30', { contactName: `Tankstelle ${'Zur Zugbrücke '.repeat(12)}` }), listed('offen', '2026-02-01', { voucherStatus: 'unchecked' }), listed('weg', '2026-02-01', { voucherStatus: 'voided' }), listed('eigene', '2026-02-01', { voucherType: 'invoice', contactName: 'Mühle Grünwald' }), listed('zurück', '2026-02-20', { voucherType: 'creditnote', contactName: 'Mühle Grünwald', totalAmount: 19 }), listed('erfasst', '2026-02-03', { voucherType: 'salesinvoice', contactName: 'Zugbrücke Bau' }),
  ];
  const vouchers: Record<string, object> = {
    a: { taxType: 'gross', totalTaxAmount: 19, files: ['a1'], voucherItems: [item('bew', 119, 19)] },
    b: { taxType: 'net', totalTaxAmount: 19, files: ['b1', 'b2'], voucherItems: [item('bew', 40, 7.6), item('buero', 60, 11.4)] },
    c: { taxType: 'gross', totalTaxAmount: 19, files: [], voucherItems: [item('bew', 119, 19)] },
    tank: { taxType: 'gross', totalTaxAmount: 19, files: ['t1', 't2'], voucherItems: [item('kraft', 119, 19)] },
    d: { taxType: 'gross', totalTaxAmount: 19, files: ['d1'], voucherItems: [item('tel', 119, 19)] },
  };
  const sales: Record<string, object> = { eigene: { totalPrice: { totalTaxAmount: 19 } }, zurück: { totalPrice: { totalTaxAmount: 3 } } };
  vouchers['erfasst'] = { taxType: 'gross', totalTaxAmount: 19, files: ['e1'], voucherItems: [item('ein', 119, 19)] };
  const read: string[] = [];
  const get = async <T>(path: string) => (path.startsWith('/vouchers/') && read.push(path.split('/')[2]!), path === '/posting-categories' ? [{ id: 'kraft', name: 'Kraftstoff/Ladestrom' }, { id: 'bew', name: 'Bewirtung' }, { id: 'buero', name: 'Bürobedarf' }, { id: 'tel', name: 'Telekommunikation' }]
    : path.startsWith('/voucherlist') ? { content: list, last: true } : /^\/(invoices|credit-notes)\//.test(path) ? sales[path.split('/')[2]!] : vouchers[path.split('/')[2]!]) as T;
  const collect = (wish: Partial<BinderWish> = {}, mayContinue?: () => void, known?: ShareStore) => collectBinder({ get, download }, root, { from: '2026-01', to: '2026-03', ...wish }, mayContinue, known);
  return { root, collect, list, read };
}

test('Belegmappe: Bewirtung eines Quartals mit Dateien und Übersicht', async (t) => {
  const { root, collect } = await setUp(t);
  const binder = await collect({ category: 'bewirtung' });
  assert.deepEqual({ ...binder, folder: basename(binder.folder) }, { folder: 'Belege 2026-01 bis 2026-03 bewirtung', count: 3, expenseCents: 11900 + 4760 - 11900, withoutFile: ['Gasthof Fallgitter, N/c, 10.03.2026'], unchecked: 1 });
  const files = await readdir(binder.folder);
  assert.equal(files.length, 4);
  assert.ok(files.includes('002 2026-03-09 Gasthof Fallgitter N-b 1.pdf') && files.includes('002 2026-03-09 Gasthof Fallgitter N-b 2.pdf'), files.join('\n'));
  assert.ok(files.every((f) => !/[<>:"|?*/\\]/.test(f)));
  const table = (await readFile(join(binder.folder, 'Übersicht.csv'), 'utf8')).split('\r\n');
  assert.match(table[0]!, /^\ufeff"Nr\."/);
  assert.match(table[1]!, /"'=HYPERLINK\(""x""\)"/, 'keine Formel');
  assert.match(table[2]!, /^"002";"Ausgabe";"09\.03\.2026";"Gasthof Fallgitter";"N\/b";119,00;19,00;47,60;"Bewirtung, Bürobedarf"/);
  assert.match(table[3]!, /;-119,00;-19,00;-119,00;"Bewirtung";"keine Datei"$/);
  assert.equal(basename((await collect({ category: 'bewirtung' })).folder), 'Belege 2026-01 bis 2026-03 bewirtung (2)', 'die erste bleibt');
  assert.equal((await readdir(root)).length, 2);
});

test('nach Lieferant, und was es nicht gibt, wird gesagt', async (t) => {
  const { root, collect } = await setUp(t);
  assert.equal((await collect({ supplier: 'Turmfunk' })).count, 1);
  await assert.rejects(collect({ category: 'Reisen' }), /Kategorie „Reisen“ gibt es in Lexware nicht/);
  await assert.rejects(collect({ from: '2026-02', to: '2026-02' }), /keine gebuchten Belege\. 1 aus dieser Zeit ist noch nicht gebucht/);
  assert.equal((await readdir(root)).length, 1);
});

test('eine fehlende Datei steht dabei, ein Abbruch lässt keine halbe Mappe zurück', async (t) => {
  const { root, collect } = await setUp(t, async (id) => { if (id === 'a1') throw new LexwareError('weg', 404); if (id === 'd1') throw new LexwareError('Dieses Recht fehlt', 403); return pdf; });
  assert.equal((await collect({ category: 'Bewirtung' })).withoutFile.length, 2);
  await assert.rejects(collect({ category: 'Telekommunikation' }), /Dieses Recht fehlt/);
  let asked = 0;
  await assert.rejects(collect({}, () => { if (++asked === 6) throw new Error('Angehalten'); }), /Angehalten/);
  assert.equal((await readdir(root)).length, 1);
});

test('„Tankbelege“ findet die Kategorie, und ein langer Name verschluckt keine zweite Datei', async (t) => {
  const { collect } = await setUp(t);
  const binder = await collect({ from: '2025-11', to: '2025-11', category: 'Tankbelege' });
  assert.deepEqual([binder.count, binder.withoutFile, (await readdir(binder.folder)).length], [1, [], 3]);
});

test('Einnahmen: eigene Rechnungen mit ihrer Datei aus Lexware, Gutschriften abgezogen', async (t) => {
  const asked: string[] = [];
  const { collect } = await setUp(t, async (id, resource) => { asked.push(`${resource ?? 'files'} ${id}`); return pdf; });
  const income = await collect({ kind: 'income' });
  assert.deepEqual([basename(income.folder), income.count, income.incomeCents, income.expenseCents], ['Einnahmen 2026-01 bis 2026-03', 3, 11900 + 11900 - 1900, undefined]);
  assert.deepEqual(asked, ['invoices eigene', 'files e1', 'credit-notes zurück']);
  assert.match((await readFile(join(income.folder, 'Übersicht.csv'), 'utf8')).split('\r\n')[3]!, /^"003";"Einnahme";"20\.02\.2026";"Mühle Grünwald";"N\/zurück";-19,00;-3,00;-19,00;"";/);
  const all = await collect({ kind: 'all' });
  assert.deepEqual([all.count, all.incomeCents, all.expenseCents], [7, 21900, 23800]);
  assert.equal((await collect({ kind: 'income', supplier: 'Zugbrücke' })).count, 1);
  await assert.rejects(collect({ kind: 'all', category: 'Bewirtung' }), /nur bei Ausgaben/);
});

test('Belegmappe einer Kategorie: Was sicher nicht dazugehört, liest er nicht, alles andere schon', async (t) => {
  const { collect, list, read } = await setUp(t), known = new ShareStore(':memory:'), updated = '2026-03-20T10:00:00.000+01:00';
  t.after(() => known.close());
  for (const v of list) if (v.id !== 'b') Object.assign(v, { updatedDate: updated });
  const phone = [{ categoryId: 'tel', cents: 11900 }], meal = [{ categoryId: 'bew', cents: 11900 }];
  known.put('a', updated, meal);
  for (const id of ['b', 'd']) known.put(id, updated, phone);
  known.put('c', '2026-03-01T10:00:00.000+01:00', phone);
  const { count, expenseCents } = await collect({ category: 'bewirtung' }, undefined, known);
  assert.deepEqual([count, expenseCents, read], [3, 11900 + 4760 - 11900, ['a', 'b', 'c']], 'b nennt kein Änderungsdatum, c hat sich geändert');
  read.length = 0;
  await collect({}, undefined, known);
  assert.ok(read.includes('d'), 'ohne Kategorie gehört jeder dazu');
});
