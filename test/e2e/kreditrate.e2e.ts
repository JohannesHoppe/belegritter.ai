/** Im Testkonto: eine Kreditrate auf Zinsen und Tilgung aufteilen. Legt je Lauf einen Umsatz an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { importTransactions } from '../../src/lexware/transactions.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const bank = `Kreditbank ${String(Date.now()).slice(-7)}`, trigger = { kind: 'user', device: 'desktop' } as const, logbook = new Logbook(':memory:');
let workbench: Workbench, close = async () => {};

before(async () => {
  ({ workbench, close } = await openRealWorkbench(await openTestAccount(), logbook, async (page) => {
    const { outcome, detail } = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', trigger, lines: [{ date: '2026-12-15', name: bank, purpose: 'Rate Dezember', cents: -25000 }] });
    assert.equal(outcome, 'done', detail);
  }));
  await workbench.begin({ job: 'readTransactions' });
});
after(async () => { await close(); logbook.close(); });

test('eine Rate wird Zinsen und Tilgung', async () => {
  const [part] = workbench.splittable([4520], (l) => l.name === bank), row = () => workbench.transactions().find((t) => t.id === part!.id)!;
  await workbench.splitLoan(part!.id, 4520, part!.wholeCents);
  assert.equal(row().state, 'assigned');
  const parts = (await workbench.viewAssigned(part!.id)).join('\n');
  assert.match(parts, /langfristige Verbindlichkeiten/);
  assert.match(parts, /Kreditinstituten/);
  assert.match(parts, /45,20/);
  assert.match(parts, /204,80/);
});
