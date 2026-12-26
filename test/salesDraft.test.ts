import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { translateSales } from '../src/agent/translateSales.ts';
import { salesTotals, type SalesWish } from '../src/core/salesDraft.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { LexwareError, type PublicApi } from '../src/lexware/publicApi.ts';
import { createSalesDraft, planSales } from '../src/lexware/salesDraft.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { playedModel } from './fixtures/playedModel.ts';
import { full, FullLogbook } from './fixtures/watchedLogbook.ts';

const item = (name: string, quantity: number, unit: string, priceEuro: number, priceIs = 'jeEinheit') => ({ name, quantity, unit, priceEuro, priceIs });
async function understand(t: TestContext, sentence: string, answer: object) {
  const { model, requests } = await playedModel(t, () => ({ kind: 'rechnung', customer: 'Mühle Grünwald', items: [item('Beratung', 3, 'Stunde', 90)], ...answer }));
  return { wish: await translateSales(sentence, model), requests };
}

test('aus einem Satz wird eine Rechnung oder ein Angebot, ans Modell geht nur der Satz', async (t) => {
  const sentence = 'Schreib eine Rechnung an die Mühle Grünwald über drei Stunden Beratung zu 90 € netto';
  const { wish, requests } = await understand(t, sentence, {});
  assert.deepEqual(wish, { kind: 'invoice', customer: 'Mühle Grünwald', items: [{ name: 'Beratung', quantity: 3, unit: 'Stunde', unitCents: 9000 }], prices: 'net' });
  assert.equal(JSON.parse(requests[0]!).messages.at(-1).content, sentence);

  const offer = await understand(t, 'Angebot für Mühle Grünwald: 12 Lampen à 24,50 € und Montage pauschal 1.180 €, inkl. 7 % MwSt.', { kind: 'angebot', items: [item('Lampen', 12, 'Stück', 24.5), item('Montage', 1, 'pauschal', 1180, 'gesamt')] });
  assert.deepEqual([offer.wish.kind, offer.wish.prices, offer.wish.taxPercent, offer.wish.items.map((i) => i.unitCents)], ['quotation', 'gross', 7, [2450, 118000]]);
});

test('ein Gesamtpreis bleibt auf den Cent erhalten', async (t) => {
  const twice = await understand(t, 'Rechnung an Mühle Grünwald über 2 Stunden Beratung für insgesamt 170 €', { items: [item('Beratung', 2, 'Stunde', 85), item('Beratung', 1, 'pauschal', 85, 'gesamt')] });
  assert.deepEqual(twice.wish.items, [{ name: 'Beratung', quantity: 2, unit: 'Stunde', unitCents: 8500 }]);
  const total = async (price: string, euro: number) => (await understand(t, `Rechnung an Mühle Grünwald, 3 Stunden Beratung für zusammen ${price} €`, { items: [item('Beratung', 3, 'Stunde', euro, 'gesamt')] })).wish.items[0];
  assert.deepEqual(await total('300', 300), { name: 'Beratung', quantity: 3, unit: 'Stunde', unitCents: 10000 });
  assert.equal((await total('300', 100))?.unitCents, 10000, 'vom Modell schon geteilt');
  const { wish } = await understand(t, 'Rechnung an Mühle Grünwald, 3 Stunden Beratung für zusammen 300 €', { items: [item('Beratung', 3, 'Stunde', 300)] });
  assert.equal(wish.items[0]?.unitCents, 10000, 'der Satz sagt „zusammen“, das Modell nicht');
  assert.deepEqual(await total('100', 100), { name: 'Beratung (3 Stunden)', quantity: 1, unit: 'pauschal', unitCents: 10000 });
});

test('Erfundenes, Fehlendes und Übriges wird nicht zum Entwurf', async (t) => {
  const base = 'Rechnung an Mühle Grünwald über drei Stunden Beratung zu 90 €';
  const cases: [string, object, RegExp][] = [
    [base, { customer: 'Zugbrücke' }, /„Zugbrücke“ steht nicht/], [base, { items: [item('Schulung', 3, 'Stunde', 90)] }, /„Schulung“ steht nicht/],
    [base, { items: [item('Beratung', 3, 'Stunde', 95)] }, /Preis für „Beratung“ steht nicht/], [base, { items: [item('Beratung', 4, 'Stunde', 90)] }, /Menge für „Beratung“/],
    ['Rechnung an Mühle Grünwald zu Auftrag Dach/Hof, 4 Stunden Beratung, 260 €', { items: [item('Beratung', 4, 'Stunde', 260)] }, /je Stunde oder für alles zusammen/],
    ['Rechnung an Mühle Grünwald, 4 Stunden Beratung, 260 €', { items: [item('Beratung', 4, 'Stunde', 260)] }, /je Stunde oder für alles zusammen/],
    ['Rechnung an Mühle Grünwald, 5 Lampen je 20 € und 3 Lampen je 30 €', { items: [item('Lampen', 5, 'Stück', 20), item('Lampen', 3, 'Stück', 30)] }, /Zahl 3 kann ich keiner Position/],
    [base, { customer: '' }, /Kunde fehlt/], [base, { items: [] }, /wofür/], [base, { kind: 'unklar' }, /Rechnung oder ein Angebot/], [base, { kind: 'angebot' }, /Rechnung oder ein Angebot/],
    ['Rechnung an Mühle Grünwald über drei Stunden Beratung', { items: [item('Beratung', 3, 'Stunde', 0)] }, /fehlt der Preis/],
    [`${base} und Anfahrt 25 €`, {}, /Zahl 25 kann ich keiner Position/], [`${base} mit 16 % Steuer`, {}, /19 % oder 7 %/], [`${base} mit Rabatt`, {}, /Rabatt/], [`${base} netto, also brutto mehr`, {}, /entweder netto oder brutto/],
  ];
  for (const [sentence, answer, why] of cases) await assert.rejects(understand(t, sentence, answer), why);
});

test('ein Rabatt gilt für alles oder für eine Position, und das Modell bekommt ihn nicht zu sehen', async (t) => {
  const base = 'Rechnung an Mühle Grünwald über drei Stunden Beratung zu 90 €';
  for (const [sentence, sent, discount] of [
    [`${base} mit 10 % Rabatt`, base, { percent: 10 }], [`${base}, abzüglich 50 € Nachlass`, base, { cents: 5000 }], [`${base}, Rabatt 2,5 Prozent auf alles`, base, { percent: 2.5 }],
    ['Schreib mit 10 % Rabatt auf die Rechnung an Mühle Grünwald drei Stunden Beratung zu 90 €', 'Schreib rechnung an Mühle Grünwald drei Stunden Beratung zu 90 €', { percent: 10 }],
  ] as const) {
    const { wish, requests } = await understand(t, sentence, {});
    assert.deepEqual([wish.discount, wish.items[0]!.discountPercent], [discount, undefined], sentence);
    assert.equal(JSON.parse(requests[0]!).messages.at(-1).content.toLowerCase(), sent.toLowerCase());
  }
  const two = 'Rechnung an Mühle Grünwald, 5 Lampen je 20 € und Montage 100 €', items = { items: [item('Lampen', 5, 'Stück', 20), item('Montage', 1, 'pauschal', 100, 'gesamt')] };
  const { wish } = await understand(t, `${two}, 10 % Rabatt auf die Lampen`, items);
  assert.deepEqual([wish.discount, wish.items.map((i) => i.discountPercent)], [undefined, [10, undefined]]);
  for (const [sentence, why] of [
    [`${two}, 10 % Rabatt`, /für alles oder nur für eine Position/], [`${two}, 10 € Rabatt auf die Lampen`, /nur ein Rabatt in Prozent/], [`${two}, 10 % Rabatt auf Kabel`, /„Kabel“ ist keine/],
    [`${two}, 10 % Rabatt auf 5 Lampen`, /Worauf der Rabatt gilt/], [`${two}, 10 % Rabatt auf Lampen und 5 % Rabatt auf Montage`, /nicht mehrere/], [`${two}, 100 % Rabatt auf alles`, /kleiner als 100/], [`${two}, Rabatt auf alles`, /ohne Zahl/],
  ] as const) await assert.rejects(understand(t, sentence, items), why, sentence);
});

test('Summen mit Rabatt', () => {
  const items = [{ name: 'x', quantity: 3, unit: 'Stück', unitCents: 3333, discountPercent: 10 }, { name: 'y', quantity: 1, unit: 'Stück', unitCents: 1001 }];
  assert.deepEqual(salesTotals(items, { type: 'net', percent: 19 }, { percent: 5 }), { netCents: 9500, taxCents: 1805, grossCents: 11305 });
  assert.deepEqual(salesTotals(items, { type: 'gross', percent: 19 }, { cents: 1000 }), { netCents: 7563, taxCents: 1437, grossCents: 9000 });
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

test('Wörter im Namen des Kunden sind weder Währung noch Menge', async (t) => {
  for (const customer of ['Autohaus Mittelfranken', 'Bäckerei Altes Viertel']) {
    const { wish } = await understand(t, `Rechnung an ${customer} über drei Stunden Beratung zu je 90 €`, { customer });
    assert.equal(wish.customer, customer);
  }
  for (const [part, why] of [['zu je 90 Franken', /Währungen/], ['zu je 90 US-Dollar', /Währungen/], ['und eine Viertelstunde Anfahrt zu je 90 €', /Mengen/]] as const) {
    await assert.rejects(understand(t, `Rechnung an Mühle Grünwald über drei Stunden Beratung ${part}`, {}), why);
  }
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

test('bei mehreren Positionen gehören Menge und Preis zu ihrem Satzteil', async (t) => {
  const two = { items: [item('Lampen', 2, 'Stück', 50), item('Schrauben', 50, 'Stück', 2)] };
  const sentence = 'Rechnung an Mühle Grünwald, 2 Lampen zu je 50 € und 50 Schrauben zu je 2 €';
  assert.deepEqual((await understand(t, sentence, two)).wish.items.map((i) => i.unitCents), [5000, 200]);
  await assert.rejects(understand(t, sentence, { items: [item('Lampen', 50, 'Stück', 2), item('Schrauben', 2, 'Stück', 50)] }), /Lampen/);
  await assert.rejects(understand(t, 'Rechnung an Mühle Grünwald, 5 Stunden Montage 350 € und 2 Lampen zu je 20 €', { items: [item('Montage', 5, 'Stunde', 350), item('Lampen', 2, 'Stück', 20)] }), /Gilt der Preis für „Montage“/);
  await assert.rejects(understand(t, 'Rechnung an Mühle Grünwald, drei Stunden Beratung zu je 90 €', { items: [item('Beratung', 1, 'Stunde', 90)] }), /Die Menge 3/);
  await assert.rejects(understand(t, 'Rechnung an Mühle Grünwald, Beratung 1 200 €', { items: [item('Beratung', 1, 'Pauschale', 200)] }), /ohne Leerzeichen/);
});
