/** Nimmt Lexware die Rechnungen und Angebote so an, wie Belegritter sie gerechnet hat, und was daraus folgt? Braucht den Schlüssel des Testkontos. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCustomers } from '../../src/lexware/readBooks.ts';
import { carryForward, viewSource, type Source } from '../../src/lexware/carryForward.ts';
import { createSalesDraft, planSales } from '../../src/lexware/salesDraft.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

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
  const offered = () => api.post<{ id: string }>('/quotations?finalize=true', {
    voucherDate: `${today}T12:00:00.000+01:00`, expirationDate: `${today}T12:00:00.000+01:00`, address: { contactId }, title: 'Angebot', totalPrice: { currency: 'EUR', totalDiscountPercentage: 5 }, taxConditions: { taxType: 'net' },
    lineItems: [{ type: 'custom', name: 'Zählerschrank prüfen', quantity: 2, unitName: 'Stunde', discountPercentage: 10, unitPrice: { currency: 'EUR', netAmount: 80, taxRatePercentage: 19 } }, { type: 'text', name: 'Hinweis', description: 'Termin nach Absprache' }],
  });
  const { id: quoteId } = await offered();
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

  // Will der Kunde drei statt zwei Stunden, steht es gleich so in der Rechnung.
  const second: Source = { id: (await offered()).id, type: 'quotation' }, differs = { changes: { change: [{ item: 'Zählerschrank', quantity: 3 }], remove: [], add: [] }, serviceDay: today };
  const changed = await viewSource(api, second, 'invoice', differs), larger = await carryForward(api, logbook, { source: second, target: 'invoice', grossCents: changed.grossCents, differs, today, trigger });
  assert.deepEqual([changed.grossCents, larger.outcome, larger.detail], [24419, 'done', '']);
  await assert.rejects(viewSource(api, second, 'invoice'), /schon/, 'auch die geänderte Rechnung hängt am Angebot');
});
