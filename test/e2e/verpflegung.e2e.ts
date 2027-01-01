/** Im Testkonto: eine Verpflegungspauschale als Eigenbeleg buchen und als privat bezahlt erfassen. Legt je Lauf einen Beleg an, jedes Mal für einen anderen Tag. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mealCategory, mealDays, mealNumber } from '../../src/core/mealAllowance.ts';
import { shiftDay } from '../../src/core/period.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { voucherByNumber } from '../../src/lexware/trip.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const logbook = new Logbook(':memory:');
let api: PublicApi, workbench: Workbench, close = async () => {};
before(async () => {
  api = await openTestAccount();
  ({ workbench, close } = await openRealWorkbench(api, logbook));
});
after(async () => { await close(); logbook.close(); });

test('der Beleg ist privat bezahlt, trägt den Eigenbeleg, und für denselben Tag gibt es keinen zweiten', async () => {
  let date = '2026-12-22';
  const daysAt = (day: string) => { const found = mealDays({ from: day, to: day, nights: false, hours: 10, place: '', why: '' }); assert.ok('days' in found); return found.days; };
  while (await voucherByNumber(api, mealNumber(daysAt(date)))) date = shiftDay(date, -1);
  const own = { date, cents: 1400, what: 'Burg Zinne', payee: 'Elektro Ritterberg', why: 'Montage', meals: { days: daysAt(date), away: '10 Stunden' } };
  const plan = await workbench.planOwn(own, mealCategory);
  await workbench.payPrivately(await workbench.bookOwn(plan), own.cents, own.date);
  const { content: [found, ...more] } = await api.get<{ content: { id: string; type: string; voucherStatus: string; files: string[]; totalGrossAmount: number; totalTaxAmount: number; voucherItems: { categoryId: string }[] }[] }>(`/vouchers?voucherNumber=${plan.number}`);
  assert.deepEqual([found!.type, found!.voucherStatus, found!.files.length, found!.totalGrossAmount, found!.totalTaxAmount, more.length], ['purchaseinvoice', 'paid', 1, 14, 0, 0]);
  const categories = await api.get<{ id: string; name: string }[]>('/posting-categories');
  assert.equal(categories.find((c) => c.id === found!.voucherItems[0]!.categoryId)?.name, mealCategory);
  await assert.rejects(workbench.planOwn(own, mealCategory), /gibt es schon/);
});
