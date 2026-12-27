import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { type Origin, type Target } from '../src/core/carryForward.ts';
import { carryForward, openFirst, sourcesFor, viewSource } from '../src/lexware/carryForward.ts';
import { LexwareError, type PublicApi } from '../src/lexware/publicApi.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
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
  return { api, sent, logbook, atSending, wait: (minutes: number) => { clock += minutes * 60_000; }, go: (grossCents = 16958) => carryForward(api, logbook, { source: { id: 'a1', type: 'quotation' }, target: 'invoice', grossCents, today: '2026-12-24', trigger: { kind: 'user', device: 'desktop' } }, clock) };
}

test('die Rechnung übernimmt Positionen, Rabatt und Zahlungsbedingungen, und eine zweite gibt es nicht', async (t) => {
  const { api, sent, logbook, go, atSending } = setUp(t);
  assert.deepEqual((await viewSource(api, { id: 'a1', type: 'quotation' }, 'invoice')).lines.map((l) => l.replace(/\s/g, ' ')), ['1,5 Stunden Beratung: 150,00 €']);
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

test('will der Kunde es anders, steht es gleich so in der Rechnung, mit dem Tag der Leistung', async (t) => {
  const buffet = { lineItems: [{ type: 'custom', name: 'Buffet je Person', quantity: 45, unitName: 'Person', lineItemAmount: 670.5, unitPrice: { currency: 'EUR', netAmount: 14.9, taxRatePercentage: 7 } }], totalPrice: { currency: 'EUR', totalGrossAmount: 717.44 } as unknown as typeof quote.totalPrice };
  const { api, sent, logbook } = setUp(t, buffet, { gross: 797.15 }), source = { id: 'a1', type: 'quotation' } as const;
  const differs = { changes: { change: [{ item: 'Buffet', quantity: 50 }], remove: [], add: [] }, serviceDay: '2026-12-20' };
  const seen = await viewSource(api, source, 'invoice', differs);
  assert.deepEqual([seen.grossCents, seen.lines.map((l) => l.replace(/\s/g, ' ')), seen.said.length], [79715, ['50 Person Buffet je Person: 745,00 €'], 1]);
  const go = (grossCents: number) => carryForward(api, logbook, { source, target: 'invoice', grossCents, differs, today: '2026-12-24', trigger: { kind: 'user', device: 'desktop' } });
  await assert.rejects(go(71744), /geändert/);
  assert.equal((await go(79715)).outcome, 'done');
  const body = sent[0]!.body as { lineItems: { quantity: number }[]; shippingConditions: { shippingDate: string } };
  assert.deepEqual([body.lineItems[0]!.quantity, body.shippingConditions.shippingDate.slice(0, 10)], [50, '2026-12-20']);
  assert.match(logbook.list()[0]!.reason, /Aus dem Angebot AG-7\. Anders als dort: .*50/);
  await assert.rejects(viewSource(setUp(t, buffet).api, source, 'invoice', { changes: { change: [{ item: 'Torte', quantity: 1 }], remove: [], add: [] } }), /Buffet je Person/, 'er nennt, was dort steht');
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

test('angenommene Angebote kommen erst dran, wenn nichts anderes passt', () => {
  const entry = (id: string, status: string, type = 'quotation') => ({ id, type, status, name: 'x', created: '2026-12-01', grossCents: 1 });
  const entries = [entry('1', 'accepted'), entry('2', 'open'), entry('3', 'draft'), entry('4', 'paid', 'invoice'), entry('5', 'open', 'orderconfirmation'), entry('6', 'voided', 'invoice'), entry('7', 'rejected')];
  const ids = (target: Target) => sourcesFor(entries, target).map((e) => e.id).join('');
  assert.deepEqual([ids('invoice'), ids('orderconfirmation'), ids('deliverynote')], ['125', '12', '1245']);
  assert.deepEqual([openFirst(sourcesFor(entries, 'orderconfirmation')).map((e) => e.id), openFirst([entries[0]!]).map((e) => e.id)], [['2'], ['1']]);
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

/** Ein Vorgang, wie Lexware ihn führt: Jeder Beleg nennt nur seine Nachbarn. */
function chain(t: TestContext) {
  const logbook = new Logbook(':memory:'), sent: { path: string; body: Record<string, unknown> }[] = [];
  t.after(() => logbook.close());
  const items = [{ type: 'service', id: 'art-1', name: 'Gerüst', description: 'Stahl', quantity: 2, unitName: 'Tag', unitPrice: { currency: 'EUR', netAmount: 70 }, discountPercentage: 10, lineItemAmount: 126 }, { type: 'text', name: 'Hinweis' }];
  type Doc = Omit<typeof quote, 'relatedVouchers' | 'totalPrice'> & { relatedVouchers: { id: string; voucherType: string; voucherNumber: string }[]; totalPrice?: object };
  const docs = new Map<string, Doc>([['/quotations/a1', { ...structuredClone(quote), lineItems: items, relatedVouchers: [] }]]);
  const types: Record<string, string> = { quotations: 'quotation', 'order-confirmations': 'orderconfirmation', 'delivery-notes': 'deliverynote', invoices: 'invoice' };
  const api = {
    get: async (path: string) => structuredClone(docs.get(path)),
    post: async (path: string, body: Record<string, unknown>) => {
      sent.push({ path, body });
      const [, kind, before, final] = /^\/([a-z-]+)\?precedingSalesVoucherId=(\w+)(&finalize=true)?$/.exec(path)!, id = `n${docs.size}`, [at, from] = [...docs].find(([k]) => k.endsWith(`/${before}`))!;
      docs.set(`/${kind}/${id}`, { ...(body as unknown as Doc), voucherStatus: final ? 'open' : 'draft', voucherNumber: `NR-${id}`, ...(kind === 'delivery-notes' ? {} : { totalPrice: quote.totalPrice }), relatedVouchers: [{ id: before!, voucherType: types[at.split('/')[1]!]!, voucherNumber: from.voucherNumber }] });
      from.relatedVouchers.push({ id, voucherType: types[kind!]!, voucherNumber: `NR-${id}` });
      return { id };
    },
  } as unknown as PublicApi;
  const go = (id: string, type: Origin, target: Target) => carryForward(api, logbook, { source: { id, type }, target, grossCents: 16958, today: '2026-12-24', trigger: { kind: 'user', device: 'desktop' } });
  return { api, go, sent, logbook, docs };
}

test('vom Angebot über Auftrag und Lieferschein zur Rechnung, jeden Beleg nur einmal', async (t) => {
  const { api, go, sent, logbook } = chain(t);
  assert.deepEqual(await go('a1', 'quotation', 'orderconfirmation').then((r) => [r.outcome, r.id, r.number]), ['done', 'n1', 'NR-n1']);
  assert.deepEqual((await viewSource(api, { id: 'n1', type: 'orderconfirmation' }, 'deliverynote')).lines, ['2 Tage Gerüst']);
  assert.equal((await go('n1', 'orderconfirmation', 'deliverynote')).outcome, 'done');
  const [order, note] = sent;
  assert.deepEqual([order!.path, order!.body['introduction'], order!.body['totalPrice']], ['/order-confirmations?precedingSalesVoucherId=a1&finalize=true', 'Zum Angebot AG-7', { currency: 'EUR', totalDiscountPercentage: 5 }]);
  assert.deepEqual([note!.path, note!.body['totalPrice'], note!.body['paymentConditions'], note!.body['lineItems']], ['/delivery-notes?precedingSalesVoucherId=n1&finalize=true', undefined, undefined, [{ type: 'service', id: 'art-1', name: 'Gerüst', description: 'Stahl', quantity: 2, unitName: 'Tag' }, { type: 'text', name: 'Hinweis' }]]);
  await assert.rejects(go('a1', 'quotation', 'deliverynote'), /Aus dem Angebot mache ich keinen Lieferschein: .* schon den Lieferschein NR-n2/);
  assert.equal((await go('a1', 'quotation', 'invoice')).outcome, 'done');
  await assert.rejects(go('n1', 'orderconfirmation', 'invoice'), /schon die Rechnung NR-n3/, 'die Rechnung hängt am Angebot, nicht am Auftrag');
  await assert.rejects(go('n3', 'invoice', 'deliverynote'), /schon|noch ein Entwurf/);
  assert.equal(sent.length, 3);
  assert.deepEqual(logbook.list().map((e) => showEntry(e).split('\n')[1]!.trim()).sort(), ['Auftragsbestätigung', 'Lieferschein', 'Rechnung als Entwurf']);
});
