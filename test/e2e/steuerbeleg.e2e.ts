/** Im Testkonto: Belege für Vorauszahlungen anlegen, mit dem Bescheid daran. Die Abbuchung des Finanzamts findet den einen, der andere ist vom Privatkonto bezahlt. Legt je Lauf zwei Belege und einen Umsatz an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { shiftDay } from '../../src/core/period.ts';
import type { Rate } from '../../src/core/taxPlan.ts';
import { textPdf } from '../../src/documents/textPdf.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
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

test('Privatkonto: Der Beleg zur Gewerbesteuer ist als privat bezahlt erfasst', async () => {
  const plan = (await workbench.planTaxReceipts()).find((p) => p.rate.tax === 'trade')!, id = await workbench.bookTaxReceipt(plan);
  await workbench.payPrivately(id, plan.rate.cents, day);
  assert.equal(await statusOf(id), 'paid');
  assert.equal((await workbench.ownPayment(id))?.cents, cents + 1);
});
