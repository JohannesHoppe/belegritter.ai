/** Im Testkonto: eine Ausgabe ohne Beleg mit einem Eigenbeleg buchen. Legt je Lauf einen Beleg an. Braucht ein angemeldetes Fenster. */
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

test('der Beleg steht ohne Umsatzsteuer und offen da, trägt die Datei, und denselben gibt es kein zweites Mal', async () => {
  const own = { date: '2026-12-22', cents: 1800, what: '60 Eier', payee: `Hof Zinnfeld ${run}`, why: 'Der Hof gibt keine Belege' };
  const plan = await workbench.planOwn(own, 'Bürobedarf');
  await workbench.bookOwn(plan);
  const { content: [found, ...more] } = await api.get<{ content: { type: string; voucherStatus: string; files: string[]; totalGrossAmount: number; totalTaxAmount: number }[] }>(`/vouchers?voucherNumber=${plan.number}`);
  assert.deepEqual([found!.type, found!.voucherStatus, found!.files.length, found!.totalGrossAmount, found!.totalTaxAmount, more.length], ['purchaseinvoice', 'open', 1, 18, 0, 0]);
  assert.equal(Buffer.from((await api.download(found!.files[0]!)).subarray(0, 5)).toString(), '%PDF-');
  await assert.rejects(workbench.planOwn(own, 'Bürobedarf'), /gibt es schon/);
});
