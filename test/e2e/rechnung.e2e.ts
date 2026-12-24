/** Versteht das lokale Modell Sätze für Rechnungen und Angebote, und nimmt das Testkonto die Entwürfe an? Braucht Ollama und den Schlüssel des Testkontos. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { localModel } from '../../src/agent/localModel.ts';
import { translateSales } from '../../src/agent/translateSales.ts';
import type { SalesWish } from '../../src/core/salesDraft.ts';
import { PublicApi } from '../../src/lexware/publicApi.ts';
import { readCustomers } from '../../src/lexware/readBooks.ts';
import { createInvoiceFromQuote, viewQuote } from '../../src/lexware/invoiceFromQuote.ts';
import { createSalesDraft, planSales } from '../../src/lexware/salesDraft.ts';
import { Logbook } from '../../src/storage/logbook.ts';

const model = localModel(process.env.BELEGRITTER_MODELL_URL ?? 'http://127.0.0.1:11434/v1', process.env.BELEGRITTER_MODELL ?? 'gemma3');
const facts = (w: SalesWish) => [w.kind, w.customer, ...w.items.map((i) => [i.name, i.quantity, i.unitCents])];
const cases: [string, unknown[]][] = [
  ['Schreib eine Rechnung an Zugbrücke Bau über drei Stunden Beratung zu je 95 €', ['invoice', 'Zugbrücke Bau', ['Beratung', 3, 9500]]],
  ['Mach ein Angebot für die Bäckerei Mühlrad: 5 Steckdosen à 18,90 € und Einbau pauschal 140 €', ['quotation', 'Bäckerei Mühlrad', ['Steckdosen', 5, 1890], ['Einbau', 1, 14000]]],
  ['Rechnung an Burgapotheke, Wartung der Alarmanlage 240 € brutto', ['invoice', 'Burgapotheke', ['Wartung der Alarmanlage', 1, 24000]]],
  ['Stell der Burgapotheke 2 Stunden Fehlersuche für insgesamt 170 € in Rechnung', ['invoice', 'Burgapotheke', ['Fehlersuche', 2, 8500]]],
];
for (const [sentence, expected] of cases) {
  test(sentence, async (t) => {
    const wish = await translateSales(sentence, model);
    t.diagnostic(JSON.stringify(wish));
    assert.deepEqual(facts(wish), expected);
  });
}

const keyFile = process.env.BELEGRITTER_TESTKONTO_KEY_FILE;
test('Rechnung und Angebot liegen als Entwurf im Testkonto', { skip: !keyFile && 'BELEGRITTER_TESTKONTO_KEY_FILE fehlt' }, async (t) => {
  const api = new PublicApi((await readFile(keyFile!, 'utf8')).trim());
  assert.equal((await api.get<{ companyName: string }>('/profile')).companyName, 'Elektro Ritterberg', 'nur im Testkonto');
  const customer = `Probekunde ${Date.now() % 1e7} GmbH`;
  await api.post('/contacts', { version: 0, roles: { customer: {} }, company: { name: customer }, addresses: { billing: [{ street: 'Burgweg 1', zip: '12345', city: 'Ritterberg', countryCode: 'DE' }] } });
  while (!(await readCustomers(api)).some((c) => c.name === customer)) await new Promise((r) => setTimeout(r, 3000));
  const logbook = new Logbook(':memory:');
  t.after(() => logbook.close());
  const items = [{ name: 'Beratung', quantity: 1.5, unit: 'Stunde', unitCents: 8333 }, { name: 'Anfahrt', quantity: 1, unit: 'pauschal', unitCents: 2599 }];
  for (const more of [{ kind: 'invoice' }, { kind: 'invoice', prices: 'gross', taxPercent: 7 }, { kind: 'quotation' }] as const) {
    const plan = await planSales(api, { customer, items, ...more }, new Date().toISOString().slice(0, 10));
    const { outcome, detail } = await createSalesDraft(api, logbook, plan, 'Probe', { kind: 'user', device: 'desktop' });
    assert.deepEqual([outcome, detail], ['done', '']);
  }

  // Fertige Angebote entstehen in Lexware. Hier stellt sie der Test selbst fertig.
  const today = new Date().toISOString().slice(0, 10), contactId = (await readCustomers(api)).find((c) => c.name === customer)!.id;
  const { id: quoteId } = await api.post<{ id: string }>('/quotations?finalize=true', {
    voucherDate: `${today}T12:00:00.000+01:00`, expirationDate: `${today}T12:00:00.000+01:00`, address: { contactId }, title: 'Angebot', totalPrice: { currency: 'EUR', totalDiscountPercentage: 5 }, taxConditions: { taxType: 'net' },
    lineItems: [{ type: 'custom', name: 'Zählerschrank prüfen', quantity: 2, unitName: 'Stunde', discountPercentage: 10, unitPrice: { currency: 'EUR', netAmount: 80, taxRatePercentage: 19 } }, { type: 'text', name: 'Hinweis', description: 'Termin nach Absprache' }],
  });
  const { grossCents } = await viewQuote(api, quoteId);
  // 160 € netto, 10 % auf die Position, 5 % auf alles, dazu 19 % Umsatzsteuer.
  assert.equal(grossCents, 16279);
  const invoiced = await createInvoiceFromQuote(api, logbook, { quoteId, grossCents, today, trigger: { kind: 'user', device: 'desktop' } });
  assert.deepEqual([invoiced.outcome, invoiced.detail], ['done', '']);
  await assert.rejects(viewQuote(api, quoteId), /schon die Rechnung/);
});
