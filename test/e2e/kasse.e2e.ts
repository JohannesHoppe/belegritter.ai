/** Im Testkonto: Barzahlungen und privates Geld ins Kassenbuch eintragen, durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf vier Belege und sechs Kasseneinträge an. Braucht ein angemeldetes Fenster und ein eröffnetes Kassenbuch. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { privateCash } from '../../src/core/cash.ts';
import { tipsCategory } from '../../src/core/takings.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), date = '2026-12-22', at = `${date}T12:00:00.000+01:00`, logbook = new Logbook(':memory:');
const note = `Bargeld ${run}`;
let api: PublicApi, workbench: Workbench, close = async () => {}, start = 0, bought = '', sold = '';
const status = async (id: string) => (await api.get<{ voucherStatus: string }>(`/payments/${id}`)).voucherStatus;

before(async () => {
  api = await openTestAccount();
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const add = async (type: string, number: string, category: string) => (await api.post<{ id: string }>('/vouchers', {
    type, voucherStatus: 'open', voucherNumber: number, voucherDate: at, dueDate: at, totalGrossAmount: 11.9, totalTaxAmount: 1.9, taxType: 'gross', useCollectiveContact: true,
    voucherItems: [{ amount: 11.9, taxAmount: 1.9, taxRatePercent: 19, categoryId: categories.find((c) => c.name === category)!.id }],
  })).id;
  bought = await add('purchaseinvoice', `BAR-A-${run}`, 'Telekommunikation');
  sold = await add('salesinvoice', `BAR-E-${run}`, 'Einnahmen');
  ({ workbench, close } = await openRealWorkbench(api, logbook));
  start = (await workbench.cashBook()).balance;
});
after(async () => { await close(); logbook.close(); });

test('privates Geld hinein und heraus: Der Bestand stimmt danach wieder', async () => {
  await workbench.enterCash({ date, cents: 2500, for: { category: privateCash.in, note } });
  assert.equal((await workbench.cashBook()).balance, start + 2500);
  await workbench.enterCash({ date, cents: -2500, for: { category: privateCash.out, note } });
  const { balance, entries } = await workbench.cashBook();
  assert.equal(balance, start);
  assert.deepEqual(entries.filter((e) => e.purpose.includes(note)).map((e) => [e.date, e.cents, e.name.replace(/ \(\d+\)$/, '')]).sort(), [[date, -2500, privateCash.out], [date, 2500, privateCash.in]]);
});

test('Tageseinnahmen: Der bare Beleg ist bezahlt und steht im Kassenbuch, der Kartenbeleg bleibt offen', async (t) => {
  // Je Tag gibt es nur einen Kassenbericht. Ein schon gebuchter Tag taugt nicht mehr für einen neuen Lauf.
  const none = { at19: 0, at7: 0, untaxed: 0, tips: 0 }, takings = (day: string) => ({ date: day, cash: { ...none, at19: 2380, at7: 10700, tips: 500 }, card: { ...none, at7: 21400 }, provider: 'Kartenritter' });
  let plan;
  for (let n = 1; n <= 28 && !plan; n++) plan = await workbench.planTakings(takings(`2026-11-${String(n).padStart(2, '0')}`)).then((p) => (p.vouchers.some((v) => v.id) ? undefined : p), (error: unknown) => { if (!/schon/.test(String(error))) throw error; return undefined; });
  if (!plan) return t.skip('Alle Tage im November sind schon gebucht.');
  const before = (await workbench.cashBook()).balance;
  await workbench.bookTakings(plan);
  const find = async (n: number) => (await api.get<{ content: { voucherStatus: string; totalTaxAmount: number }[] }>(`/vouchers?voucherNumber=${plan.vouchers[n]!.number}`)).content[0]!;
  assert.deepEqual([(await find(0)).voucherStatus, (await find(0)).totalTaxAmount, (await find(1)).voucherStatus], ['paid', 10.8, 'open']);
  start = (await workbench.cashBook()).balance;
  assert.equal(start, before + 13580);
  // Verzählt: Der bisherige Eintrag bleibt, der Unterschied kommt als eigener Beleg dazu und geht bar ab.
  const right = await workbench.planTakings({ ...takings(plan.takings.date), cash: { ...none, at19: 2380, at7: 5350 }, card: none });
  assert.deepEqual([right.cashBefore, right.kept], [13580, [{ side: 'card', cents: 21400 }]]);
  await workbench.bookTakings(right);
  const fix = right.vouchers.find((v) => v.correction)!, { entries, balance } = await workbench.cashBook();
  assert.deepEqual([fix.cents, entries.filter((e) => e.purpose.includes(fix.number)).map((e) => e.cents), balance], [-5850, [-5850], before + 7730]);
  await assert.rejects(workbench.planTakings(right.takings), /schon gebucht/);
  // Das Trinkgeld der Angestellten geht am selben Abend bar hinaus.
  await workbench.enterCash({ date: plan.takings.date, cents: -500, for: { category: tipsCategory, note: `Trinkgeld ausgezahlt ${run}` } });
  start = (await workbench.cashBook()).balance;
  assert.equal(start, before + 7230);
});

test('ein Einkauf und eine Einnahme sind danach bar bezahlt', async () => {
  await workbench.enterCash({ date, cents: 1190, for: { voucherId: sold } });
  await workbench.enterCash({ date, cents: -1190, for: { voucherId: bought } });
  assert.deepEqual([await status(sold), await status(bought), (await workbench.cashBook()).balance], ['paid', 'paid', start]);
});

test('ein stornierter Eintrag ist weg, und der Beleg dazu ist wieder offen', async () => {
  const { entries } = await workbench.cashBook(), line = entries.find((e) => e.purpose.includes(`BAR-A-${run}`))!;
  await workbench.cancelCash(line, 'Probe');
  const now = await workbench.cashBook();
  assert.deepEqual([now.balance, now.entries.some((e) => e.id === line.id), await status(bought)], [start + 1190, false, 'open']);
});
