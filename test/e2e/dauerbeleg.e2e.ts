/** Eine regelmäßige Ausgabe als Dauerbeleg im Testkonto. Legt je Lauf einen Entwurf an und aktiviert ihn nie, gebucht wird also nichts. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openBrowser } from '../../src/browser.ts';
import { firstAfter } from '../../src/core/standing.ts';
import { draftStanding, planStanding } from '../../src/lexware/standingDraft.ts';
import { checkAccount } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

test('Dauerbeleg: Lexware füllt aus, der Entwurf steht danach in der Liste, ein zweiter wird abgelehnt', async (t) => {
  const api = await openTestAccount(), name = 'Hausverwaltung Zinne GmbH';
  const { content } = await api.get<{ content: unknown[] }>(`/contacts?name=${encodeURIComponent(name)}`);
  if (content.length === 0) await api.post('/contacts', { version: 0, roles: { vendor: {} }, company: { name } });
  const window = await openBrowser(parseSettings(['--testkonto', '--unsichtbar'])), logbook = new Logbook(':memory:');
  t.after(async () => { await window.close(); logbook.close(); });
  const page = window.context.pages()[0]!;
  await checkAccount(page, await testAccount(api));
  const today = new Date().toISOString().slice(0, 10);
  const wish = { supplier: 'Hausverwaltung Zinne', label: 'Büromiete', cents: 125050, interval: 'vierteljährlich', first: firstAfter(`${today.slice(0, 7)}-15`, today, 'vierteljährlich') } as const;
  const plan = await planStanding(page, wish);
  t.diagnostic(JSON.stringify(plan));
  assert.deepEqual([plan.supplier, plan.account], [name, 'Miete (unbewegliche Wirtschaftsgüter) (6310)']);
  // Ein eigener Name je Lauf, denn gleiche Dauerbelege lehnt Belegritter ab.
  const own = { ...plan, label: `Büromiete ${String(Date.now()).slice(-7)}` };
  const trigger = { kind: 'user', device: 'desktop' } as const;
  const { outcome, detail } = await draftStanding(page, logbook, own, trigger, today);
  assert.equal(outcome, 'done', detail);
  await assert.rejects(draftStanding(page, logbook, own, trigger, today), /gibt es schon/);
});
