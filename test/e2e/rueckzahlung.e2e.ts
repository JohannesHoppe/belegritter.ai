/** Im Testkonto: eine zu hohe Zahlung, eine doppelte und eine Rücklastschrift mit Gebühr buchen, durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf zwei Rechnungen und sieben Umsätze an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import type { ReturnKind } from '../../src/core/returned.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { assignTransaction, importTransactions, readAssignments, readTransactions, type Transaction } from '../../src/lexware/transactions.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), trigger = { kind: 'user', device: 'desktop' } as const, logbook = new Logbook(':memory:');
const over = `Zollhaus ${run}`, twice = `Drahtwerk ${run}`, bounced = `Fallgitter ${run}`, cents = 10_000 + Number(run.slice(-4));
let api: PublicApi, page: Page, workbench: Workbench, close = async () => {}, customer = '';
const invoices: { id: string; number: string }[] = [];
const now = async (name: string) => (await readTransactions(page)).filter((t) => t.name === name || t.purpose.includes(name)).sort((a, b) => a.date.localeCompare(b.date));
const attached = async (t: Transaction) => (await readAssignments(page, t)).map((w) => w.replace(/ \(\d+\)/, '')).join(' | ');
const euro = (c: number) => `${(c / 100).toFixed(2).replace('.', ',').replace(/(\d)(?=(\d{3})+,)/g, '$1.')} €`;
const status = async (i: number) => (await api.get<{ voucherStatus: string }>(`/invoices/${invoices[i]!.id}`)).voucherStatus;
const settle = async (kind: ReturnKind, name: string) => {
  const found = await workbench.planReturn(kind, [], (l) => `${l.name} ${l.purpose}`.includes(name));
  assert.ok('plan' in found, JSON.stringify(found));
  await workbench.bookReturn(found);
  return found;
};

before(async () => {
  api = await openTestAccount();
  const contact = (await api.get<{ content: { id: string; company?: { name: string }; person?: { lastName: string } }[] }>('/contacts?customer=true&size=1')).content[0]!;
  customer = contact.company?.name ?? contact.person!.lastName;
  const at = '2026-12-10T12:00:00.000+01:00';
  for (let i = 0; i < 2; i++) {
    const { id } = await api.post<{ id: string }>('/invoices?finalize=true', { voucherDate: at, title: 'Rechnung', address: { contactId: contact.id }, totalPrice: { currency: 'EUR' }, taxConditions: { taxType: 'gross' }, shippingConditions: { shippingType: 'service', shippingDate: at }, lineItems: [{ type: 'custom', name: 'Beratung', quantity: 1, unitName: 'Stunde', unitPrice: { currency: 'EUR', grossAmount: cents / 100, taxRatePercentage: 19 } }] });
    invoices.push({ id, number: (await api.get<{ voucherNumber: string }>(`/invoices/${id}`)).voucherNumber });
  }
  ({ page, workbench, close } = await openRealWorkbench(api, logbook, async (page) => {
    const line = (day: number, name: string, purpose: string, amount: number) => ({ date: `2026-12-${day}`, name, purpose, cents: amount });
    const { outcome, detail } = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', trigger, lines: [
      line(11, over, `${invoices[0]!.number} aufgerundet`, cents + 2000), line(14, over, 'Zuviel zurück', -2000),
      line(11, twice, 'Ware', cents + 1), line(12, twice, 'Ware', cents + 1), line(15, twice, 'Doppelt', -cents - 1),
      line(11, bounced, invoices[1]!.number, cents), line(16, 'Burgbank', `Rücklastschrift ${bounced}`, -cents - 350),
    ] });
    assert.equal(outcome, 'done', detail);
  }));
  await workbench.begin({ job: 'readTransactions' });
});
after(async () => { await close(); logbook.close(); });

test('zu viel überwiesen: Rechnung bezahlt, Mehrbetrag und Rückzahlung heben sich auf', async () => {
  const { plan } = await settle('tooMuch', over);
  assert.equal(plan.voucher?.number, invoices[0]!.number);
  assert.equal(await status(0), 'paid');
  const [paid, back] = await now(over);
  assert.deepEqual([paid!.state, back!.state], ['assigned', 'assigned']);
  const both = await attached(paid!);
  assert.match(both, /Durchlaufende Posten, 20,00 €/);
  assert.ok(both.includes(invoices[0]!.number), both);
});

test('doppelt bezahlt: Die zweite Zahlung geht mit der Rückzahlung auf, die erste wartet weiter auf ihren Beleg', async () => {
  await settle('twice', twice);
  assert.deepEqual((await now(twice)).map((t) => t.state).sort(), ['assigned', 'assigned', 'open']);
});

test('Rücklastschrift: Zuordnung gelöst, Rechnung wieder offen, Gebühr eigens gebucht', async () => {
  const [paid] = await now(bounced);
  assert.equal((await assignTransaction(page, api, logbook, { transaction: paid!, voucherIds: [invoices[1]!.id], trigger, reason: 'Test' })).outcome, 'done');
  await workbench.begin({ job: 'readTransactions' });
  const { plan, was } = await settle('chargeback', bounced);
  assert.deepEqual([plan.feeCents, was.length], [350, 1]);
  assert.equal(await status(1), 'open');
  const [first, back] = await now(bounced);
  assert.match(await attached(first!), new RegExp(`^Durchlaufende Posten.*${euro(cents).replace('.', '\\.')}$`));
  const split = await attached(back!);
  assert.match(split, /Durchlaufende Posten/);
  assert.match(split, /Nebenkosten des Geldverkehrs.*3,50 €/);
  assert.ok(customer);
});
