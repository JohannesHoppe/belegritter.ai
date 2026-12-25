/** Im Testkonto: eine Fahrt mit dem privaten Auto buchen, als Ausgabe und Privateinlage, beide mit Eigenbeleg und privat bezahlt. Durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf zwei Belege an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { checkAccount } from '../../src/lexware/transactions.ts';
import { Live } from '../../src/server/live.ts';
import { Workbench } from '../../src/server/workbench.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { PermissionStore } from '../../src/storage/permissionStore.ts';
import { QuestionStore } from '../../src/storage/questionStore.ts';
import { RuleStore } from '../../src/storage/ruleStore.ts';
import { TextStore } from '../../src/storage/textStore.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

const run = String(Date.now()).slice(-7), logbook = new Logbook(':memory:'), permissions = new PermissionStore(':memory:');
let api: PublicApi, page: Page, workbench: Workbench, close = async () => {};

before(async () => {
  api = await openTestAccount();
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  await checkAccount(page, 'Elektro Ritterberg');
  permissions.set((await api.get<{ organizationId: string }>('/profile')).organizationId, true);
  workbench = new Workbench({
    live: new Live(), api, inbox: '', rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook, permissions, today: () => '2026-12-25', page: async () => page,
    readFile: () => Promise.reject(new Error('Hier wird nichts gelesen.')), translate: () => Promise.reject(new Error('Ohne KI.')), translateSales: () => Promise.reject(new Error('Ohne KI.')), checkReading: () => {}, loadReading: async () => {},
  });
  await workbench.start();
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
