import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createInvoiceFromQuote, quotesToInvoice, viewQuote } from '../src/lexware/invoiceFromQuote.ts';
import { LexwareError, type PublicApi } from '../src/lexware/publicApi.ts';
import { Logbook } from '../src/storage/logbook.ts';

const quote = {
  voucherStatus: 'open', voucherNumber: 'AG-7', language: 'de', address: { contactId: 'k1', name: 'Zugbrücke GmbH' }, taxConditions: { taxType: 'net' }, paymentConditions: { paymentTermLabel: '14 Tage', paymentTermDuration: 14 },
  lineItems: [{ type: 'custom', name: 'Beratung', quantity: 1.5, unitName: 'Stunde', lineItemAmount: 150 }, { type: 'text', name: 'Hinweis' }] as object[],
  totalPrice: { currency: 'EUR', totalGrossAmount: 169.58, totalDiscountPercentage: 5 }, relatedVouchers: [] as object[],
};
function setUp(t: TestContext, over: Partial<typeof quote> = {}, { answer = 'ok' as 'ok' | 'refused' | 'lost' | 'broken' | 'arrivedButLost', gross = 169.58, status = 'draft' } = {}) {
  const state = structuredClone({ ...quote, ...over });
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  const api = {
    get: async (path: string) => structuredClone(path.startsWith('/quotations/') ? state : { voucherStatus: status, totalPrice: { totalGrossAmount: gross } }),
    post: async (path: string, body: Record<string, unknown>) => {
      sent.push({ path, body });
      atSending.push(logbook.unresolvedSales().map((e) => [e.quoteId, e.outcome]));
      if (answer === 'refused') throw new LexwareError('Lexware antwortet mit 406.', 406);
      if (answer === 'lost') throw new Error('Zeitüberschreitung.');
      if (answer === 'broken') throw new LexwareError('Lexware antwortet mit 503.', 503);
      state.relatedVouchers.push({ id: 'r1', voucherNumber: 'RE-9', voucherType: 'invoice' });
      if (answer === 'arrivedButLost') throw new Error('Zeitüberschreitung.');
      return { id: 'r1' };
    },
  } as unknown as PublicApi;
  let clock = Date.now();
  const logbook = new Logbook(':memory:', () => new Date(clock));
  const atSending: unknown[] = [];
  t.after(() => logbook.close());
  return { api, sent, logbook, atSending, wait: (minutes: number) => { clock += minutes * 60_000; }, go: (grossCents = 16958) => createInvoiceFromQuote(api, logbook, { quoteId: 'a1', grossCents, today: '2026-12-24', trigger: { kind: 'user', device: 'desktop' } }, clock) };
}

test('die Rechnung übernimmt Positionen, Rabatt und Zahlungsbedingungen, und eine zweite gibt es nicht', async (t) => {
  const { api, sent, logbook, go, atSending } = setUp(t);
  assert.deepEqual((await viewQuote(api, 'a1')).lines.map((l) => l.replace(/\s/g, ' ')), ['1,5 Stunde Beratung: 150,00 €']);
  assert.equal((await go()).outcome, 'done');
  assert.deepEqual(atSending, [[['a1', undefined]]], 'die Absicht steht im Logbuch, bevor etwas hinausgeht');
  const { path, body } = sent[0]!;
  assert.equal(path, '/invoices?precedingSalesVoucherId=a1');
  assert.deepEqual(body, {
    voucherDate: '2026-12-24T12:00:00.000+01:00', title: 'Rechnung', language: 'de', address: quote.address, lineItems: quote.lineItems, taxConditions: quote.taxConditions, paymentConditions: quote.paymentConditions,
    shippingConditions: { shippingType: 'service', shippingDate: '2026-12-24T12:00:00.000+01:00' }, totalPrice: { currency: 'EUR', totalDiscountPercentage: 5 },
  });
  const fixed = setUp(t, { totalPrice: { currency: 'EUR', totalGrossAmount: 169.58, totalDiscountAbsolute: 10 } as unknown as typeof quote.totalPrice });
  await fixed.go();
  assert.deepEqual(fixed.sent[0]!.body['totalPrice'], { currency: 'EUR', totalDiscountAbsolute: 10 });
  await assert.rejects(go(), /schon die Rechnung RE-9/);
  assert.deepEqual([sent.length, logbook.list().map((e) => e.outcome)], [1, ['done']]);
});

test('was nicht passt, wird gar nicht erst angelegt', async (t) => {
  for (const [over, why] of [
    [{ voucherStatus: 'draft' }, /Entwurf/], [{ voucherStatus: 'rejected' }, /abgelehnt/], [{ totalPrice: { ...quote.totalPrice, currency: 'CHF' } }, /Euro/],
    [{ lineItems: [{ type: 'custom', name: 'A', optional: true }] }, /zur Wahl/], [{ lineItems: [{ type: 'custom', name: 'A', alternative: true }] }, /zur Wahl/], [{ totalPrice: { ...quote.totalPrice, totalGrossAmount: 200 } }, /geändert/],
  ] as [Partial<typeof quote>, RegExp][]) {
    const { sent, logbook, go } = setUp(t, over);
    await assert.rejects(go(), why);
    assert.deepEqual([sent.length, logbook.list().length], [0, 0]);
  }
});

test('nach einer Panne sagt das Angebot, ob die Rechnung angekommen ist', async (t) => {
  assert.equal((await setUp(t, {}, { answer: 'arrivedButLost' }).go()).outcome, 'done');
  const lost = await setUp(t, {}, { answer: 'lost' }).go();
  assert.ok(lost.outcome === 'unclear' && /bevor du es noch einmal versuchst/.test(lost.detail));
  const refused = await setUp(t, {}, { answer: 'refused' }).go();
  assert.deepEqual([refused.outcome, refused.detail], ['failed', 'Lexware antwortet mit 406.'], 'eine klare Absage ist nicht unklar');
  assert.match((await setUp(t, {}, { gross: 180 }).go()).detail, /180,00.€ statt 169,58/);
  assert.match((await setUp(t, {}, { status: 'open' }).go()).detail, /kein Entwurf/);
});

test('angenommene Angebote kommen erst dran, wenn kein offenes mehr da ist', () => {
  const entry = (id: string, status: string, type = 'quotation') => ({ id, type, status, name: 'x', created: '2026-12-01', grossCents: 1 });
  const entries = [entry('1', 'accepted'), entry('2', 'open'), entry('3', 'draft'), entry('4', 'open', 'invoice')];
  assert.deepEqual([quotesToInvoice(entries).map((e) => e.id), quotesToInvoice(entries.filter((e) => e.id !== '2')).map((e) => e.id)], [['2'], ['1']]);
});

test('solange offen ist, ob die erste Rechnung ankam, geht keine zweite hinaus', async (t) => {
  for (const answer of ['lost', 'broken'] as const) {
    const { go, sent, logbook, wait } = setUp(t, {}, { answer });
    assert.equal((await go()).outcome, 'unclear', answer);
    wait(9);
    await assert.rejects(go(), /blieb offen, ob es geklappt hat/);
    assert.equal(sent.length, 1);
    wait(2);
    await go();
    assert.deepEqual([sent.length, logbook.list()[0]!.outcome], [2, 'failed']);
  }
});
