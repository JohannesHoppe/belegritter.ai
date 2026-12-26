/** Im Testkonto: einen doppelt eingelesenen Umsatz ausblenden und wieder einblenden, durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf zwei Umsätze an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { importTransactions, readTransactions } from '../../src/lexware/transactions.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const name = `Doppelhof ${String(Date.now()).slice(-7)}`, logbook = new Logbook(':memory:');
let page: Page, workbench: Workbench, close = async () => {};
const mine = (line: { name: string }) => line.name === name;
const now = async () => (await readTransactions(page)).filter(mine).map((t) => t.id);

before(async () => {
  ({ page, workbench, close } = await openRealWorkbench(await openTestAccount(), logbook, async (page) => {
    const line = (purpose: string) => ({ date: '2026-12-22', name, purpose, cents: -4711 });
    const { outcome, detail } = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', trigger: { kind: 'user', device: 'desktop' }, lines: [line('Miete Halle'), line('Miete Halle Dezember')] });
    assert.equal(outcome, 'done', detail);
  }));
  await workbench.begin({ job: 'readTransactions' });
});
after(async () => { await close(); logbook.close(); });

test('von zwei gleichen Umsätzen blendet er einen aus und holt ihn auf Wunsch zurück', async () => {
  assert.deepEqual(workbench.doubles(mine, false).doubles, []);
  const { doubles } = workbench.doubles(mine, true);
  assert.equal(doubles.length, 1);
  const { hide, keep } = doubles[0]!;
  assert.deepEqual(await workbench.hideTransactions(doubles), { done: 1 });
  assert.deepEqual(await now(), [keep.id]);
  assert.deepEqual(workbench.doubles(mine, true).doubles, []);
  const [hidden, ...more] = (await workbench.hiddenTransactions()).filter(mine);
  assert.deepEqual([hidden!.id, more], [hide.id, []]);
  await workbench.showAgain(hidden!);
  assert.deepEqual((await now()).sort(), [hide.id, keep.id].sort());
  assert.equal(workbench.doubles(mine, true).doubles.length, 1);
});
