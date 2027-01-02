import assert from 'node:assert/strict';
import { test } from 'node:test';
import { itemCents, paymentTerms, performed, salesTotals, taxShares, type SalesWish } from '../src/core/salesDraft.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { LexwareError, paymentConditions, type PublicApi } from '../src/lexware/publicApi.ts';
import { createSalesDraft, planSales, taxRateOf } from '../src/lexware/salesDraft.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { full, FullLogbook } from './fixtures/watchedLogbook.ts';

test('Summen mit Rabatt', () => {
  const items = [{ name: 'x', quantity: 3, unit: 'Stück', unitCents: 3333, discountPercent: 10 }, { name: 'y', quantity: 1, unit: 'Stück', unitCents: 1001 }];
  assert.deepEqual(salesTotals(items, { type: 'net', percent: 19 }, { percent: 5 }), { netCents: 9500, taxCents: 1805, grossCents: 11305 });
  assert.deepEqual(salesTotals(items, { type: 'gross', percent: 19 }, { cents: 1000 }), { netCents: 7563, taxCents: 1437, grossCents: 9000 });
});

test('zwei Steuersätze: Die Steuer steht je Satz da, ein Rabatt verteilt sich', () => {
  const items = [{ name: 'Buffet', quantity: 50, unit: 'Person', unitCents: 1490, taxPercent: 7 }, { name: 'Getränke', quantity: 1, unit: 'pauschal', unitCents: 20000 }];
  assert.deepEqual(taxShares(items, { type: 'net', percent: 19 }), [{ percent: 19, cents: 3800 }, { percent: 7, cents: 5215 }]);
  assert.deepEqual(salesTotals(items, { type: 'net', percent: 19 }), { netCents: 94500, taxCents: 9015, grossCents: 103515 });
  assert.deepEqual(taxShares(items, { type: 'net', percent: 19 }, { percent: 10 }), [{ percent: 19, cents: 3420 }, { percent: 7, cents: 4694 }]);
  assert.deepEqual(salesTotals(items, { type: 'gross', percent: 19 }), { netCents: 86433, taxCents: 8067, grossCents: 94500 });
});

test('Summen netto, brutto und ohne Umsatzsteuer', () => {
  const items = [{ name: 'x', quantity: 1.5, unit: 'Stunde', unitCents: 8333 }];
  assert.deepEqual(salesTotals(items, { type: 'net', percent: 19 }), { netCents: 12500, taxCents: 2375, grossCents: 14875 });
  assert.deepEqual(salesTotals(items, { type: 'gross', percent: 19 }), { netCents: 10504, taxCents: 1996, grossCents: 12500 });
  assert.deepEqual(salesTotals(items, { type: 'vatfree', percent: 0 }), { netCents: 12500, taxCents: 0, grossCents: 12500 });
});

const wish: SalesWish = { kind: 'invoice', customer: 'Mühle Grünwald', items: [{ name: 'Beratung', quantity: 3, unit: 'Stunde', unitCents: 9000 }] };
function lexware({ profile = { taxType: 'net', smallBusiness: false } as object, post = async (): Promise<unknown> => ({ id: 'neu' }), gross = 321.3, status = 'draft', late = undefined as string | undefined } = {}) {
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  const contact = (id: string, name: string, countryCode?: string) => ({ id, archived: false, company: { name }, ...(countryCode ? { addresses: { billing: [{ countryCode }] } } : {}) });
  const api = {
    get: async (path: string) => path === '/profile' ? profile
      : path.startsWith('/contacts?customer=true') ? { content: [contact('k1', 'Mühle Grünwald GmbH', 'DE'), contact('k2', 'Zugbrücke Nord'), contact('k3', 'Zugbrücke Süd', 'DE'), contact('k4', 'Alpenhof', 'AT'), { ...contact('k5', 'Mühle Grünwald', 'DE'), archived: true }], last: true }
      : path === '/contacts/k2' ? contact('k2', 'Zugbrücke Nord', late)
      : { voucherStatus: status, totalPrice: { totalGrossAmount: gross } },
    post: async (path: string, body: Record<string, unknown>) => { sent.push({ path, body }); return post(); },
  } as unknown as PublicApi;
  return { api, sent };
}
const plan = (api: PublicApi, over: Partial<SalesWish> = {}) => planSales(api, { ...wish, ...over }, '2026-12-24');

test('der Kunde muss eindeutig sein und im Inland sitzen, die Steuer folgt den Einstellungen', async () => {
  const { api } = lexware();
  const { contact, tax, totals } = await plan(api);
  // Ein archivierter Kunde heißt genau wie gesucht. Er zählt nicht.
  assert.deepEqual([contact.id, tax, totals.grossCents], ['k1', { type: 'net', percent: 19 }, 32130]);
  assert.equal((await plan(api, { kind: 'quotation' })).validUntil, '2027-01-23');
  await assert.rejects(plan(api, { customer: 'Zugbrücke' }), /Welchen Kunden meinst du\? .*Zugbrücke Nord, Zugbrücke Süd/);
  await assert.rejects(plan(api, { customer: 'Turm' }), /finde ich in Lexware nicht/);
  await assert.rejects(plan(api, { customer: 'Alpenhof' }), /im Ausland/);
  await assert.rejects(plan(api, { customer: 'Zugbrücke Nord' }), /fehlt in Lexware noch die Anschrift.*Die neue Anschrift von Zugbrücke Nord ist/);
  assert.equal((await plan(lexware({ late: 'DE' }).api, { customer: 'Zugbrücke Nord' })).contact.id, 'k2', 'die Liste kennt die neue Anschrift noch nicht');
  const small = lexware({ profile: { taxType: 'net', smallBusiness: true } });
  assert.deepEqual((await plan(small.api)).tax, { type: 'vatfree', percent: 0 });
  await assert.rejects(plan(small.api, { taxPercent: 19 }), /keine Umsatzsteuer/);
  await assert.rejects(plan(small.api, { items: [{ ...wish.items[0]!, taxPercent: 7 }] }), /keine Umsatzsteuer/);
});

test('der übliche Steuersatz: Was ohne Umsatzsteuer dasteht, zählt nicht mit', async () => {
  for (const [rates, expected] of [[[19, 19], 19], [[7, 0], 7], [[0, 0], 'none'], [[], 'none'], [[7, 19], 'several'], [[16], 'several']] as const) {
    const api = { get: async <T>() => ({ lineItems: [{ type: 'text', name: 'Hinweis' }, ...rates.map((taxRatePercentage) => ({ type: 'custom', name: 'x', unitPrice: { currency: 'EUR', taxRatePercentage } }))] }) as T };
    assert.equal(await taxRateOf(api, 'r1'), expected, String(rates));
  }
});

test('angelegt wird nur ein Entwurf, einmal, mit Logbuch und Nachsehen', async (t) => {
  const run = async (options: Parameters<typeof lexware>[0] = {}, over: Partial<SalesWish> = {}) => {
    const { api, sent } = lexware(options);
    const logbook = new Logbook(':memory:');
    t.after(() => logbook.close());
    const result = await createSalesDraft(api, logbook, await plan(api, over), 'Rechnung …', { kind: 'user', device: 'desktop' });
    assert.equal(sent.length, 1);
    return { ...result, ...sent[0]!, entry: logbook.list()[0]! };
  };
  const done = await run();
  assert.deepEqual([done.outcome, done.path, done.body['address'], done.body['taxConditions']], ['done', '/invoices', { contactId: 'k1' }, { taxType: 'net' }]);
  assert.deepEqual((done.body['lineItems'] as { unitPrice: object }[])[0]!.unitPrice, { currency: 'EUR', netAmount: 90, taxRatePercentage: 19 });
  const catering = await run({ gross: 96.3 + 23.8 }, { serviceDay: '2026-12-20', taxPercent: 7, items: [{ name: 'Buffet', quantity: 1, unit: 'pauschal', unitCents: 9000 }, { name: 'Getränke', quantity: 1, unit: 'pauschal', unitCents: 2000, taxPercent: 19 }] });
  assert.equal(catering.outcome, 'done', 'jede Position behält ihren Satz');
  assert.deepEqual((catering.body['lineItems'] as { unitPrice: { taxRatePercentage: number } }[]).map((i) => i.unitPrice.taxRatePercentage), [7, 19]);
  assert.match(JSON.stringify(catering.body['shippingConditions']), /2026-12-20/);
  const course = await run({}, { serviceDay: '2026-12-01', serviceUntil: '2026-12-18' });
  const later = await run({}, { terms: { days: 14 } });
  assert.deepEqual([(later.body['paymentConditions'] as { paymentTermDuration: number }).paymentTermDuration, later.outcome], [14, 'unclear']);
  assert.match(later.detail, /Zahlungsziel steht in Lexware anders da/);
  assert.equal(course.body['paymentConditions'], undefined, 'ohne Wunsch gilt die Einstellung in Lexware');
  assert.deepEqual(course.body['shippingConditions'], { shippingType: 'serviceperiod', shippingDate: '2026-12-01T12:00:00.000+01:00', shippingEndDate: '2026-12-18T12:00:00.000+01:00' });
  assert.match(showEntry(done.entry), /Mühle Grünwald GmbH, 321,30.€\n {2}Rechnung als Entwurf\n {2}angelegt, von dir bestätigt/);
  const offer = await run({}, { kind: 'quotation' });
  assert.deepEqual([offer.path, offer.body['shippingConditions'], String(offer.body['expirationDate']).slice(0, 10)], ['/quotations', undefined, '2027-01-23']);
  assert.equal((await run({ post: () => Promise.reject(new LexwareError('Abgelehnt.', 406)) })).outcome, 'failed');
  const lost = await run({ post: () => Promise.reject(new Error('Zeitüberschreitung.')) });
  assert.ok(lost.outcome === 'unclear' && /bevor du es noch einmal versuchst/.test(lost.detail));
  const other = await run({ gross: 300 });
  assert.ok(other.outcome === 'unclear' && /300,00.€ statt 321,30/.test(other.detail));
  const final = await run({ status: 'open' });
  assert.ok(final.outcome === 'unclear' && /kein Entwurf/.test(final.detail));
  const gross = await run({ profile: { taxType: 'gross', smallBusiness: false }, gross: 270 });
  assert.deepEqual([gross.outcome, gross.body['taxConditions'], (gross.body['lineItems'] as { unitPrice: object }[])[0]!.unitPrice], ['done', { taxType: 'gross' }, { currency: 'EUR', grossAmount: 90, taxRatePercentage: 19 }]);
});

test('nimmt das Logbuch die Absicht nicht an, geht kein Entwurf hinaus', async () => {
  const { api, sent } = lexware(), logbook = new FullLogbook();
  await assert.rejects(createSalesDraft(api, logbook, await plan(api), 'Rechnung …', { kind: 'user', device: 'desktop' }), full);
  assert.deepEqual(sent, []);
  logbook.close();
});

test('derselbe Entwurf geht nicht noch einmal hinaus, solange der erste ungeklärt ist', async (t) => {
  for (const lost of [new Error('Zeitüberschreitung.'), new LexwareError('Lexware antwortet mit 503.', 503)]) {
    let clock = Date.now();
    const logbook = new Logbook(':memory:', () => new Date(clock));
    t.after(() => logbook.close());
    const atSending: unknown[] = [];
    const { api, sent } = lexware({ post: () => { atSending.push(logbook.unresolvedSales().at(-1)?.outcome ?? 'offen'); return Promise.reject(lost); } });
    const go = async (over: Partial<SalesWish> = {}) => createSalesDraft(api, logbook, await plan(api, over), 'Rechnung …', { kind: 'user', device: 'desktop' }, clock);
    assert.equal((await go()).outcome, 'unclear');
    assert.deepEqual([logbook.list().length, atSending], [1, ['offen']], 'die Absicht steht im Logbuch, bevor etwas hinausgeht');
    clock += 9 * 60_000;
    await assert.rejects(go(), /eben schon versucht/);
    assert.equal(sent.length, 1);
    await go({ kind: 'quotation' });
    await go({ customer: 'Zugbrücke Süd' });
    assert.equal(sent.length, 3, 'etwas anderes sperrt es nicht');
    clock += 2 * 60_000;
    await go();
    assert.equal(sent.length, 4);
  }
});

test('ein Leistungszeitraum braucht einen Anfang und endet nicht davor, ein einziger Tag ist keiner', () => {
  assert.deepEqual([performed(undefined, undefined), performed('2026-12-01', '2026-12-01'), performed('2026-12-01', '2026-12-18')], [{}, { serviceDay: '2026-12-01' }, { serviceDay: '2026-12-01', serviceUntil: '2026-12-18' }]);
  assert.throws(() => performed(undefined, '2026-12-18'), /fehlt der erste/);
  assert.throws(() => performed('2026-12-18', '2026-12-01'), /vor dem ersten/);
});

test('das Zahlungsziel kommt mit eigenem Text an Lexware, und steht es dort anders, meldet er es', () => {
  assert.deepEqual([paymentTerms(undefined), paymentTerms(0), paymentTerms(30, { percent: 2.5, days: 10 })].map(({ terms }) => terms && paymentConditions(terms)), [
    undefined,
    { paymentTermLabel: 'Zahlbar sofort ohne Abzug', paymentTermDuration: 0 },
    { paymentTermLabel: 'Bei Zahlung in 10 Tagen 2,5 % Skonto, sonst zahlbar in 30 Tagen ohne Abzug', paymentTermDuration: 30, paymentDiscountConditions: { discountPercentage: 2.5, discountRange: 10 } },
  ]);
  assert.throws(() => paymentTerms(undefined, { percent: 2, days: 10 }), /fehlt das Zahlungsziel/);
  assert.throws(() => paymentTerms(10, { percent: 2, days: 10 }), /kürzer/);
  assert.throws(() => paymentTerms(10, { percent: 0, days: 5 }), /Skontosatz/);
});

test('gebrochene Mengen rundet er wie Lexware', () => { assert.equal(itemCents({ name: 'Beratung', quantity: 0.7, unit: 'Stunde', unitCents: 5495 }), 3847); });
