/** Versteht das lokale Modell Sätze für Rechnungen und Angebote, und nimmt das Testkonto die Entwürfe an? Braucht Ollama und den Schlüssel des Testkontos. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localModel } from '../../src/agent/localModel.ts';
import { translateSales } from '../../src/agent/translateSales.ts';
import type { SalesWish } from '../../src/core/salesDraft.ts';
import { readCustomers } from '../../src/lexware/readBooks.ts';
import { carryForward, viewSource, type Source } from '../../src/lexware/carryForward.ts';
import { createSalesDraft, planSales } from '../../src/lexware/salesDraft.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

const model = localModel(process.env.BELEGRITTER_MODELL_URL ?? 'http://127.0.0.1:11434/v1', process.env.BELEGRITTER_MODELL ?? 'gemma3');
const facts = (w: SalesWish) => [w.kind, w.customer, ...w.items.map((i) => [i.name, i.quantity, i.unitCents, ...(i.discountPercent ? [i.discountPercent] : [])]), ...(w.discount ? [w.discount] : [])];
const cases: [string, unknown[]][] = [
  ['Schreib eine Rechnung an Zugbrücke Bau über drei Stunden Beratung zu je 95 €', ['invoice', 'Zugbrücke Bau', ['Beratung', 3, 9500]]],
  ['Mach ein Angebot für die Bäckerei Mühlrad: 5 Steckdosen à 18,90 € und Einbau pauschal 140 €', ['quotation', 'Bäckerei Mühlrad', ['Steckdosen', 5, 1890], ['Einbau', 1, 14000]]],
  ['Rechnung an Burgapotheke, Wartung der Alarmanlage 240 € brutto', ['invoice', 'Burgapotheke', ['Wartung der Alarmanlage', 1, 24000]]],
  ['Stell der Burgapotheke 2 Stunden Fehlersuche für insgesamt 170 € in Rechnung', ['invoice', 'Burgapotheke', ['Fehlersuche', 2, 8500]]],
  ['Schreib eine Rechnung an die Burgapotheke über 4 Stunden Montage zu je 60 € mit 10 % Rabatt', ['invoice', 'Burgapotheke', ['Montage', 4, 6000], { percent: 10 }]],
  ['Angebot für Zugbrücke Bau: 5 Steckdosen à 18,90 € und Einbau pauschal 140 €, 5 % Rabatt auf die Steckdosen', ['quotation', 'Zugbrücke Bau', ['Steckdosen', 5, 1890, 5], ['Einbau', 1, 14000]]],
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
  const api = await openTestAccount();
  // Ohne Anschrift am Kunden nimmt Lexware weder Rechnung noch Angebot an. Belegritter fragt deshalb vorher danach.
  const { id: homeless } = await api.post<{ id: string }>('/contacts', { version: 0, roles: { customer: {} }, company: { name: `Ohneweg ${Date.now() % 1e7}` } }), at = `${new Date().toISOString().slice(0, 10)}T12:00:00.000+01:00`;
  for (const path of ['/invoices', '/quotations']) await assert.rejects(api.post(path, {
    voucherDate: at, expirationDate: at, address: { contactId: homeless }, totalPrice: { currency: 'EUR' }, taxConditions: { taxType: 'net' }, shippingConditions: { shippingType: 'service', shippingDate: at },
    lineItems: [{ type: 'custom', name: 'Probe', quantity: 1, unitName: 'Stück', unitPrice: { currency: 'EUR', netAmount: 10, taxRatePercentage: 19 } }],
  }), /genau eine Rechnungsadresse/, path);
  const customer = `Probekunde ${Date.now() % 1e7} GmbH`;
  await api.post('/contacts', { version: 0, roles: { customer: {} }, company: { name: customer }, addresses: { billing: [{ street: 'Burgweg 1', zip: '12345', city: 'Ritterberg', countryCode: 'DE' }] } });
  for (const deadline = Date.now() + 120_000; !(await readCustomers(api)).some((c) => c.name === customer);) {
    assert.ok(Date.now() < deadline, 'Der neue Kontakt steht nach zwei Minuten noch nicht in der Kundenliste.');
    await new Promise((r) => setTimeout(r, 3000));
  }
  const logbook = new Logbook(':memory:'), seen = new Set<string>();
  t.after(() => logbook.close());
  const items = [{ name: 'Beratung', quantity: 1.5, unit: 'Stunde', unitCents: 8333 }, { name: 'Anfahrt', quantity: 1, unit: 'pauschal', unitCents: 2599 }];
  for (const more of [{ kind: 'invoice' }, { kind: 'invoice', prices: 'gross', taxPercent: 7 }, { kind: 'quotation' }] as const) {
    const plan = await planSales(api, { customer, items, ...more }, new Date().toISOString().slice(0, 10));
    const { outcome, detail } = await createSalesDraft(api, logbook, plan, 'Probe', { kind: 'user', device: 'desktop' });
    assert.deepEqual([outcome, detail], ['done', '']);
    // Unabhängig vom geprüften Code nachgesehen.
    const type = more.kind === 'invoice' ? 'invoice' : 'quotation';
    const listed = async () => (await api.get<{ content: { id: string; contactName: string; createdDate: string }[] }>(`/voucherlist?voucherType=${type}&voucherStatus=draft&size=20&sort=createdDate,DESC`)).content.find((v) => v.contactName === customer && !seen.has(v.id));
    let row = await listed();
    for (const deadline = Date.now() + 120_000; !row; row = await listed()) {
      assert.ok(Date.now() < deadline, 'Der Entwurf steht nach zwei Minuten noch nicht in der Belegliste.');
      await new Promise((r) => setTimeout(r, 3000));
    }
    seen.add(row.id);
    const saved = await api.get<{ voucherStatus: string; lineItems: { name: string; quantity: number; unitPrice: { netAmount: number; grossAmount: number; taxRatePercentage: number } }[]; totalPrice: { totalGrossAmount: number } }>(`/${type}s/${row.id}`);
    const gross = 'prices' in more, rate = 'taxPercent' in more ? more.taxPercent : 19;
    assert.equal(saved.voucherStatus, 'draft');
    assert.deepEqual(saved.lineItems.map((i) => [i.name, i.quantity, gross ? i.unitPrice.grossAmount : i.unitPrice.netAmount, i.unitPrice.taxRatePercentage]), [['Beratung', 1.5, 83.33, rate], ['Anfahrt', 1, 25.99, rate]]);
    // 1,5 × 83,33 € + 25,99 € = 150,99 €, bei Nettopreisen dazu 19 %.
    assert.equal(saved.totalPrice.totalGrossAmount, gross ? 150.99 : 179.68);
  }

  // Rabatte rechnet Lexware genauso wie die Vorschau, auch bei ungeraden Beträgen. Der geprüfte Code vergleicht die Summen selbst.
  const odd = [{ name: 'Lampen', quantity: 3, unit: 'Stück', unitCents: 3333, discountPercent: 12.5 }, { name: 'Montage', quantity: 1, unit: 'pauschal', unitCents: 1007 }];
  for (const [discount, prices] of [[{ percent: 7.5 }, 'net'], [{ percent: 3 }, 'gross'], [{ cents: 1111 }, 'net'], [{ cents: 1111 }, 'gross']] as const) {
    const plan = await planSales(api, { kind: 'invoice', customer, items: odd, prices, discount }, new Date().toISOString().slice(0, 10));
    assert.deepEqual(await createSalesDraft(api, logbook, plan, 'Probe', { kind: 'user', device: 'desktop' }).then(({ outcome, detail }) => [outcome, detail]), ['done', ''], JSON.stringify([discount, prices, plan.totals]));
  }

  // Fertige Angebote entstehen in Lexware. Hier stellt sie der Test selbst fertig.
  const today = new Date().toISOString().slice(0, 10), contactId = (await readCustomers(api)).find((c) => c.name === customer)!.id;
  const { id: quoteId } = await api.post<{ id: string }>('/quotations?finalize=true', {
    voucherDate: `${today}T12:00:00.000+01:00`, expirationDate: `${today}T12:00:00.000+01:00`, address: { contactId }, title: 'Angebot', totalPrice: { currency: 'EUR', totalDiscountPercentage: 5 }, taxConditions: { taxType: 'net' },
    lineItems: [{ type: 'custom', name: 'Zählerschrank prüfen', quantity: 2, unitName: 'Stunde', discountPercentage: 10, unitPrice: { currency: 'EUR', netAmount: 80, taxRatePercentage: 19 } }, { type: 'text', name: 'Hinweis', description: 'Termin nach Absprache' }],
  });
  const quote: Source = { id: quoteId, type: 'quotation' }, trigger = { kind: 'user', device: 'desktop' } as const, { grossCents } = await viewSource(api, quote, 'invoice');
  // 160 € netto, 10 % auf die Position, 5 % auf alles, dazu 19 % Umsatzsteuer.
  assert.equal(grossCents, 16279);
  const invoiced = await carryForward(api, logbook, { source: quote, target: 'invoice', grossCents, today, trigger });
  assert.deepEqual([invoiced.outcome, invoiced.detail], ['done', '']);
  await assert.rejects(viewSource(api, quote, 'invoice'), /schon die Rechnung/);

  // Auftragsbestätigung und Lieferschein entstehen gleich fertig, denn nur so lassen sie sich herunterladen und verschicken.
  const order = await carryForward(api, logbook, { source: quote, target: 'orderconfirmation', grossCents, today, trigger });
  assert.deepEqual([order.outcome, order.detail], ['done', '']);
  await assert.rejects(viewSource(api, { id: order.id!, type: 'orderconfirmation' }, 'invoice'), /schon die Rechnung/, 'die Rechnung hängt am Angebot');
  const note = await carryForward(api, logbook, { source: { id: order.id!, type: 'orderconfirmation' }, target: 'deliverynote', grossCents, today, trigger });
  assert.deepEqual([note.outcome, note.detail], ['done', '']);
  await assert.rejects(viewSource(api, quote, 'deliverynote'), /schon den Lieferschein/);
  for (const [id, path] of [[order.id!, 'order-confirmations'], [note.id!, 'delivery-notes']] as const) assert.ok((await api.download(id, path)).length > 1000, path);
});
