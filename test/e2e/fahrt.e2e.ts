/** Im Testkonto: eine Fahrt mit dem privaten Auto buchen, als Ausgabe und Privateinlage, beide mit Eigenbeleg und privat bezahlt. Durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf zwei Belege an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), logbook = new Logbook(':memory:');
let api: PublicApi, workbench: Workbench, close = async () => {};

before(async () => {
  api = await openTestAccount();
  ({ workbench, close } = await openRealWorkbench(api, logbook));
});
after(async () => { await close(); logbook.close(); });

test('Ausgabe und Einlage sind bezahlt, tragen den Eigenbeleg, und dieselbe Fahrt gibt es kein zweites Mal', async () => {
  const trip = { km: 80, date: '2026-12-22', route: 'vom Büro zur Schmiede Amboss und zurück', hours: '8:00 bis 10:30 Uhr', why: `Aufmaß „${run}“`, deposit: true };
  const plan = await workbench.planTrip(trip);
  assert.equal(plan.begun, false);
  await workbench.bookTrip(plan);
  for (const [number, type] of [[plan.number, 'purchaseinvoice'], [`${plan.number}-E`, 'salesinvoice']] as const) {
    const { content: [found, ...more] } = await api.get<{ content: { id: string; type: string; voucherStatus: string; files: string[]; totalGrossAmount: number }[] }>(`/vouchers?voucherNumber=${number}`);
    assert.deepEqual([found!.type, found!.voucherStatus, found!.files.length, found!.totalGrossAmount, more.length], [type, 'paid', 1, 24, 0]);
    assert.equal((await api.get<{ paidDate: string }>(`/payments/${found!.id}`)).paidDate.slice(0, 10), trip.date);
    assert.equal(Buffer.from((await api.download(found!.files[0]!)).subarray(0, 5)).toString(), '%PDF-');
  }
  assert.equal(logbook.trips()[0]!.outcome, 'done');
  await assert.rejects(workbench.planTrip(trip), /schon gebucht/);
});
