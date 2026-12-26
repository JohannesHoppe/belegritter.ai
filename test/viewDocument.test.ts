import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { readDetails, readFileOf, readFiles } from '../src/flow/viewDocument.ts';
import type { PublicApi } from '../src/lexware/publicApi.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
const entry = (more: Partial<Entry> = {}): Entry => ({ id: 'b1', type: 'purchaseinvoice', status: 'open', name: 'Turmfunk', created: '2026-12-01', grossCents: 11900, ...more });

function lexware(file: (accept?: string) => Uint8Array, voucher: object = {}) {
  const asked: string[] = [];
  const api = {
    get: async (path: string) => { asked.push(path); return path === '/posting-categories' ? [{ id: 'k', name: 'Porto' }] : voucher; },
    download: async (id: string, resource?: string, accept?: string) => { asked.push(`${resource ?? 'files'}/${id} ${accept ?? '*'}`); return file(accept); },
  } as unknown as Pick<PublicApi, 'get' | 'download'>;
  return { api, asked };
}

test('ein erfasster Beleg nennt seine Dateien und die Aufteilung brutto', async () => {
  const { api } = lexware(() => bytes(''), { files: ['f1', 'f2'], taxType: 'net', voucherItems: [{ amount: 100, taxAmount: 19, taxRatePercent: 19, categoryId: 'k' }] });
  assert.deepEqual(await readDetails(api, entry()), { files: ['f1', 'f2'], shares: [{ category: 'Porto', grossCents: 11900, taxPercent: 19 }] });
});

test('ohne Datei und bei einem Entwurf sagt er, warum es nichts zu sehen gibt', async () => {
  const { api, asked } = lexware(() => bytes(''));
  assert.match((await readDetails(api, entry())).why ?? '', /keine Datei/);
  asked.length = 0;
  assert.match((await readDetails(api, entry({ type: 'orderconfirmation', status: 'draft' }))).why ?? '', /Entwurf/);
  assert.deepEqual(asked, [], 'zu einem Entwurf fragt er Lexware nicht nach einer Datei');
});

test('ein Entwurf zeigt Positionen, Steuer und Summe, so wie Lexware sie rechnet', async () => {
  const position = { type: 'custom', name: 'Yogastunde', quantity: 6, unitName: 'Stunde', unitPrice: { netAmount: 70, taxRatePercentage: 0 } };
  const draft = { voucherDate: '2026-12-26T00:00:00.000+01:00', address: { name: 'Kindergarten Zwergenburg' }, taxConditions: { taxType: 'vatfree' }, lineItems: [position, { type: 'text', name: 'Danke!' }], taxAmounts: [{ taxRatePercentage: 0, taxAmount: 0 }], totalPrice: { currency: 'EUR', totalNetAmount: 420, totalTaxAmount: 0, totalGrossAmount: 420 } };
  const view = (more: object) => readDetails(lexware(() => bytes(''), { ...draft, ...more }).api, entry({ type: 'invoice', status: 'draft' }));
  const { preview, why } = await view({});
  assert.deepEqual([why, preview?.prices, preview?.items, preview?.taxes, preview?.grossCents, preview?.date], [undefined, 'vatfree', [{ name: 'Yogastunde', quantity: 6, unit: 'Stunde', unitCents: 7000, cents: 42000 }], [], 42000, '2026-12-26']);
  const taxed = (await view({ taxConditions: { taxType: 'net' }, lineItems: [{ ...position, discountPercentage: 10, unitPrice: { netAmount: 70, taxRatePercentage: 19 } }], taxAmounts: [{ taxRatePercentage: 19, taxAmount: 71.82 }], totalPrice: { currency: 'EUR', totalNetAmount: 378, totalTaxAmount: 71.82, totalGrossAmount: 449.82 } })).preview;
  assert.deepEqual([taxed?.items[0]!.cents, taxed?.taxes, taxed?.grossCents], [37800, [{ percent: 19, cents: 7182 }], 44982]);
  assert.match((await view({ taxConditions: { taxType: 'constructionService13b' } })).why!, /Entwurf/, 'mit eigenen Steuerregeln zeigt er lieber nichts als etwas Falsches');
});

test('eigene Rechnungen und Angebote holt er an ihrer eigenen Stelle', async () => {
  for (const [type, place] of [['invoice', 'invoices'], ['quotation', 'quotations'], ['purchaseinvoice', 'files']] as const) {
    const { api, asked } = lexware(() => bytes('%PDF-1.7'));
    assert.equal((await readFileOf(api, entry({ type }), 'x')).type, 'application/pdf');
    assert.deepEqual(asked, [`${place}/x *`]);
  }
});

test('eine XRechnung zeigt er als PDF, das Lexware daraus macht', async () => {
  const { api, asked } = lexware((accept) => bytes(accept === 'application/pdf' ? '%PDF-1.7' : '<?xml version="1.0"?><Invoice/>'));
  assert.equal((await readFileOf(api, entry(), 'x')).type, 'application/pdf');
  assert.equal(asked.length, 2);
});

test('was kein PDF und kein Foto ist, zeigt er nicht', async () => {
  const { api } = lexware(() => bytes('GIF89a<script>'));
  await assert.rejects(readFileOf(api, entry(), 'x'), /nicht anzeigen/);
  const page = lexware(() => bytes('<html><script>'));
  await assert.rejects(readFileOf(page.api, entry(), 'x'), /nicht anzeigen/);
});

test('für ein Vorschaubild genügt ein Abruf, bei eigenen Rechnungen keiner', async () => {
  const { api, asked } = lexware(() => bytes(''), { files: ['f1'], voucherItems: [{ amount: 1, taxRatePercent: 19, categoryId: 'k' }] });
  assert.deepEqual(await readFiles(api, entry()), ['f1']);
  assert.deepEqual(await readFiles(api, entry({ type: 'invoice' })), ['b1']);
  assert.deepEqual(await readFiles(api, entry({ type: 'invoice', status: 'draft' })), []);
  assert.deepEqual(asked, ['/vouchers/b1']);
});
