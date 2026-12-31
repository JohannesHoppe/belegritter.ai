/** Im Testkonto: Belege für Vorauszahlungen anlegen, mit dem Bescheid daran. Die Abbuchung des Finanzamts findet den einen, der andere ist vom Privatkonto bezahlt. Dazu eine Umsatzsteuer-Voranmeldung. Legt je Lauf drei Belege und einen Umsatz an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { shiftDay } from '../../src/core/period.ts';
import { decide } from '../../src/core/decide.ts';
import { readText } from '../../src/core/readText.ts';
import type { Rate } from '../../src/core/taxPlan.ts';
import { textPdf } from '../../src/documents/textPdf.ts';
import { bookVoucher } from '../../src/lexware/bookVoucher.ts';
import { noon, type PublicApi } from '../../src/lexware/publicApi.ts';
import { importTransactions } from '../../src/lexware/transactions.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { OwnStore } from '../../src/storage/ownStore.ts';
import { PaperStore } from '../../src/storage/paperStore.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

// Die Nummer eines Belegs enthält den Termin. Verschiedene Tage halten die Läufe auseinander.
const run = Date.now(), day = shiftDay('2026-02-01', Math.floor(run / 1000) % 310), cents = 10_000 + (run % 90_000), office = `Finanzamt Musterstadt ${String(run).slice(-6)}`;
const rates: Rate[] = [{ tax: 'income', day, cents }, { tax: 'trade', day, cents: cents + 1, paid: true }];
const logbook = new Logbook(':memory:'), taxes = new OwnStore(':memory:', 'taxes'), papers = new PaperStore(':memory:');
let api: PublicApi, workbench: Workbench, close = async () => {};
const statusOf = async (id: string) => (await api.get<{ voucherStatus: string }>(`/vouchers/${id}`)).voucherStatus;

before(async () => {
  api = await openTestAccount();
  taxes.own = JSON.stringify({ rates });
  const bytes = textPdf(['Erfundener Bescheid zur Probe']);
  for (const tax of ['income', 'trade'] as const) papers.put(tax, '2026', { type: 'application/pdf', bytes });
  ({ workbench, close } = await openRealWorkbench(api, logbook, async (page) => {
    const { outcome, detail } = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', trigger: { kind: 'user', device: 'desktop' }, lines: [{ date: day, name: office, purpose: 'Steuernummer 12/345/67890', cents: -cents }] });
    assert.equal(outcome, 'done', detail);
  }, { taxes, papers }));
  await workbench.begin({ job: 'readTransactions' });
});
after(async () => { await close(); logbook.close(); papers.close(); });

test('Abbuchung: Der Beleg steht offen da, mit dem Bescheid, und wird mit der Zahlung bezahlt', async () => {
  const plan = (await workbench.planTaxReceipts()).find((p) => p.rate.tax === 'income')!; assert.equal(plan.debited, true);
  const id = await workbench.bookTaxReceipt(plan);
  const voucher = await api.get<{ voucherStatus: string; files: string[]; dueDate: string }>(`/vouchers/${id}`);
  assert.deepEqual([voucher.voucherStatus, voucher.files.length, voucher.dueDate.slice(0, 10)], ['open', 1, day]);
  assert.ok(!(await workbench.planTaxReceipts()).some((p) => p.rate.tax === 'income'), 'kein zweites Mal');
  const line = () => workbench.transactions().find((l) => l.name === office)!;
  console.log(`Vorschlag: ${JSON.stringify(line().match)}, Bestätigen: ${line().confirm}`);
  await workbench.linkPayment(line().id, [id], { leftCents: 0, discountCents: 0 });
  assert.equal(await statusOf(id), 'paid');
});

test('Voranmeldung: Es gelten Betrag, Tag und Fälligkeit vom Formular, nicht, was Lexware darauf erkannt hat', async () => {
  const text = 'Umsatzsteuer-Voranmeldung\nVoranmeldungszeitraum: November 2026\nVerbleibende Umsatzsteuer-Vorauszahlung 83 1.417,00', number = `PROBE-U${run}`;
  const { id } = await api.post<{ id: string }>('/vouchers', { type: 'purchaseinvoice', voucherStatus: 'unchecked', voucherNumber: number, voucherDate: noon('2026-12-08'), totalGrossAmount: 1900, totalTaxAmount: 0, taxType: 'gross', useCollectiveContact: true, contactName: 'Kanzlei', voucherItems: [] });
  const receipt = { id, ...readText(text) }, { due, shares } = decide(receipt, { rules: [], booked: [], today: '2026-12-09' });
  // Die Nummer ist je Lauf eine andere, sonst gäbe es sie im Testkonto schon.
  const booked = await bookVoucher(api, logbook, { voucherId: id, fresh: true, supplier: receipt.supplier!, number, form: { date: receipt.date!, due: due! }, shares, trigger: { kind: 'user', device: 'desktop' }, reason: 'Probe' });
  assert.equal(booked.outcome, 'done', booked.detail);
  const voucher = await api.get<{ voucherStatus: string; totalGrossAmount: number; voucherDate: string; dueDate: string; contactName: string }>(`/vouchers/${id}`);
  assert.deepEqual([voucher.voucherStatus, voucher.totalGrossAmount, voucher.voucherDate.slice(0, 10), voucher.dueDate.slice(0, 10), voucher.contactName], ['open', 1417, '2026-11-30', '2026-12-10', 'Finanzamt']);
});

test('Privatkonto: Der Beleg zur Gewerbesteuer ist als privat bezahlt erfasst', async () => {
  const plan = (await workbench.planTaxReceipts()).find((p) => p.rate.tax === 'trade')!, id = await workbench.bookTaxReceipt(plan);
  await workbench.payPrivately(id, plan.rate.cents, day);
  assert.equal(await statusOf(id), 'paid');
  assert.equal((await workbench.ownPayment(id))?.cents, cents + 1);
});
