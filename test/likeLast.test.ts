import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PublicApi } from '../src/lexware/publicApi.ts';
import { copySales, viewTemplate } from '../src/lexware/salesDraft.ts';
import { Logbook } from '../src/storage/logbook.ts';

const user = { kind: 'user', device: 'desktop' } as const, zinne = { id: 'k2', name: 'Burg Zinne' };
const quote = () => ({
  voucherStatus: 'open', voucherNumber: 'AG-7', voucherDate: '2026-11-20T00:00:00.000+01:00', address: { contactId: 'k1', name: 'Schmiede Amboss GmbH' }, taxConditions: { taxType: 'net' }, introduction: 'Hallo Schmiede', remark: 'Gruß', paymentConditions: { paymentTermDuration: 14 },
  lineItems: [{ type: 'custom', name: 'Beratung', quantity: 2, unitName: 'Stunde', lineItemAmount: 100 }, { type: 'text', name: 'Hinweis' }] as object[], totalPrice: { currency: 'EUR', totalGrossAmount: 107.1, totalDiscountPercentage: 10 } as object,
});
function lexware(template: object = quote(), country: string | undefined = 'DE') {
  const sent: [string, Record<string, unknown>][] = [];
  const api = {
    get: async (path: string) => (path.startsWith('/contacts/') ? { addresses: country ? { billing: [{ countryCode: country }] } : {} } : path.endsWith('/neu') ? { voucherStatus: 'draft', paymentConditions: { paymentTermDuration: 14 }, totalPrice: { totalGrossAmount: 107.1 } } : structuredClone(template)),
    post: async (path: string, body: Record<string, unknown>) => { sent.push([path, body]); return { id: 'neu' }; },
  } as unknown as Pick<PublicApi, 'get' | 'post'>;
  return { api, sent, logbook: new Logbook(':memory:') };
}
const order = { id: 'q7', kind: 'quotation' } as const;

test('der neue Entwurf hat dieselben Positionen und Bedingungen, aber weder den alten Kunden noch dessen Texte', async () => {
  const { api, sent, logbook } = lexware(), shown = await viewTemplate(api, order);
  assert.deepEqual([shown.number, shown.customer, shown.date, shown.grossCents, shown.lines[1], shown.texts], ['AG-7', 'Schmiede Amboss GmbH', '2026-11-20', 10710, 'Rabatt auf alles: 10 %', { introduction: 'Hallo Schmiede', remark: 'Gruß', items: [{ name: 'Beratung' }, { name: 'Hinweis' }] }]);
  const { outcome, id } = await copySales(api, logbook, shown, zinne, {}, '2026-12-26', user);
  assert.deepEqual([outcome, id, sent.length, sent[0]![0]], ['done', 'neu', 1, '/quotations']);
  const body = sent[0]![1];
  assert.deepEqual([body.address, body.lineItems, body.paymentConditions, body.totalPrice], [{ contactId: 'k2' }, quote().lineItems, { paymentTermDuration: 14 }, { currency: 'EUR', totalDiscountPercentage: 10 }]);
  assert.match(String(body.expirationDate), /^2027-01-25/);
  assert.doesNotMatch(JSON.stringify(body), /Schmiede|Gruß/);
});

test('Änderungen landen im neuen Beleg, die Summe rechnet er vorher aus', async () => {
  const priced = { ...quote(), lineItems: [{ type: 'service', id: 'a1', name: 'Beratung', quantity: 2, unitName: 'Stunde', unitPrice: { currency: 'EUR', netAmount: 50, grossAmount: 59.5, taxRatePercentage: 19 }, lineItemAmount: 100 }, { type: 'text', name: 'Hinweis' }] };
  const { api, sent, logbook } = lexware(priced), shown = await viewTemplate(api, order, { change: [{ item: 'Beratung', quantity: 5, unitCents: 4000 }], remove: [], add: [] });
  assert.deepEqual([shown.grossCents, shown.changes?.said.length], [21420, 2]);
  const answering = { ...api, get: (async (path: string) => (path.endsWith('/neu') ? { voucherStatus: 'draft', paymentConditions: { paymentTermDuration: 14 }, totalPrice: { totalGrossAmount: 214.2 } } : api.get(path))) as typeof api.get };
  assert.equal((await copySales(answering, logbook, shown, zinne, {}, '2026-12-26', user)).outcome, 'done');
  assert.deepEqual(sent[0]![1].lineItems, [{ type: 'service', id: 'a1', name: 'Beratung', quantity: 5, unitName: 'Stunde', unitPrice: { currency: 'EUR', netAmount: 40, taxRatePercentage: 19 }, lineItemAmount: 200, discountPercentage: 0 }, { type: 'text', name: 'Hinweis' }]);
  const longer = await viewTemplate(api, order, { change: [], remove: [], add: [{ name: 'Schulung', quantity: 1, unit: 'pauschal', unitCents: 10000 }] });
  assert.deepEqual([longer.grossCents, longer.lines.length], [21420, 3]);
  await copySales(answering, new Logbook(':memory:'), longer, zinne, {}, '2026-12-26', user);
  assert.deepEqual((sent[1]![1].lineItems as { name: string }[]).map((i) => i.name), ['Beratung', 'Schulung', 'Hinweis']);
  await assert.rejects(viewTemplate(lexware({ ...priced, totalPrice: { currency: 'EUR', totalGrossAmount: 1 } }).api, order, { change: [{ item: 'Beratung', quantity: 5 }], remove: [], add: [] }), /nicht nachrechnen/);
});

test('angepasste Texte stehen im neuen Beleg und werden zurückgelesen', async () => {
  const { api, sent, logbook } = lexware(), shown = await viewTemplate(api, order), texts = { introduction: 'Guten Tag', items: [{ name: 'Beratung in Zinnstadt' }, { name: 'Hinweis' }] };
  const { outcome, detail } = await copySales(api, logbook, shown, zinne, texts, '2026-12-26', user);
  assert.deepEqual([outcome, detail], ['unclear', 'Die Einleitung steht in Lexware anders da. Sieh ihn dir dort bitte an.']);
  assert.deepEqual(sent[0]![1].lineItems, [{ ...quote().lineItems[0], name: 'Beratung in Zinnstadt' }, quote().lineItems[1]]);
  await assert.rejects(copySales(api, new Logbook(':memory:'), shown, zinne, { items: [{ name: 'x' }] }, '2026-12-26', user), /passen nicht zu den Positionen/);
  assert.equal(sent.length, 1);
});

test('ohne Anschrift, bei Kunden im Ausland und bei geänderter Vorlage entsteht nichts', async () => {
  for (const [country, why] of [[undefined, /fehlt in Lexware noch die Anschrift/], ['AT', /sitzt im Ausland/]] as const) {
    const { api, sent, logbook } = lexware();
    const contacts = { ...api, get: (async (path: string) => (path.startsWith('/contacts/') ? { addresses: country ? { billing: [{ countryCode: country }] } : {} } : api.get(path))) as typeof api.get };
    await assert.rejects(copySales(contacts, logbook, await viewTemplate(api, order), zinne, {}, '2026-12-26', user), why);
    assert.deepEqual([sent, logbook.list()], [[], []]);
  }
  const { api, logbook } = lexware();
  await assert.rejects(copySales(api, logbook, { ...await viewTemplate(api, order), grossCents: 1 }, zinne, {}, '2026-12-26', user), /inzwischen geändert/);
});

test('was sich nicht wiederholen lässt, ist keine Vorlage', async () => {
  for (const [change, why] of [[{ closingInvoice: true }, /Schlussrechnung/], [{ taxConditions: { taxType: 'constructionService13b' } }, /Steuerregeln/], [{ totalPrice: { currency: 'USD', totalGrossAmount: 1 } }, /Euro/], [{ lineItems: [{ name: 'x', optional: true }] }, /zur Wahl/]] as const) {
    await assert.rejects(viewTemplate(lexware({ ...quote(), ...change }).api, order), why);
  }
});
