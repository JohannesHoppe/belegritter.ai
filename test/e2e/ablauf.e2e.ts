/** Der ganze Ablauf im Testkonto: hochladen, herunterladen, lesen, fragen, bestätigen, danach selbstständig buchen. Legt je Lauf fünf Belege an. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { readDocument } from '../../src/documents/readDocument.ts';
import { acceptProposal, processReceipts, type Flow } from '../../src/flow/processReceipts.ts';
import { readEntries } from '../../src/lexware/readBooks.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { QuestionStore } from '../../src/storage/questionStore.ts';
import { RuleStore } from '../../src/storage/ruleStore.ts';
import { TextStore } from '../../src/storage/textStore.ts';
import { receipts, type Receipt } from '../../testdaten/belege.ts';
import { html } from '../../testdaten/erzeugen.ts';
import { createScans } from '../../testdaten/scans.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

const models = process.env.BELEGRITTER_MODELLE ?? new URL('../../data/modelle', import.meta.url).pathname;

test('drei Rechnungen bestätigt, die vierte läuft allein, der Ausreißer als Scan nicht', async () => {
  const api = await openTestAccount();
  // Ein eigener Lieferant je Lauf, damit frühere Läufe nicht als Vergleich zählen.
  const run = String(Date.now()).slice(-7);
  const base = receipts.find((r) => r.scenario === 'A1')!;
  const supplier = { ...base.supplier, name: `Turmfunk ${run} GmbH` };
  const monthly = [8, 9, 10, 11].map((month): Receipt => ({ ...base, supplier, number: `T${run}-${month}`, date: `2026-${String(month).padStart(2, '0')}-05` }));
  const outlier: Receipt = { ...receipts.find((r) => r.scenario === 'B1')!, supplier, number: `T${run}-12` };

  const browser = await chromium.launch({ channel: 'chrome' });
  const ids: string[] = [];
  try {
    const page = await browser.newPage();
    for (const r of monthly) {
      await page.setContent(html(r));
      ids.push((await api.upload(new Uint8Array(await page.pdf({ format: 'A4' })), `${r.number}.pdf`, 'application/pdf')).voucherId);
    }
  } finally { await browser.close(); }
  const [scan] = await createScans([{ receipt: outlier, level: 'schief' }]);
  ids.push((await api.upload(scan!.jpeg, `${outlier.number}.jpg`, 'image/jpeg')).voucherId);

  const waiting = async () => (await readEntries(api)).filter((e) => ids.includes(e.id) && e.status === 'unchecked').length;
  for (const deadline = Date.now() + 240_000; await waiting() < 5;) {
    assert.ok(Date.now() < deadline, 'Lexware hat nach vier Minuten nicht alle Belege erkannt.');
    await sleep(3000);
  }

  const rules = new RuleStore(':memory:');
  rules.add({ type: 'book', name: 'Telefon', text: 'Turmfunk ist immer Telekommunikation.', when: { suppliers: ['Turmfunk'] }, category: 'Telekommunikation', autonomous: true });
  const flow: Flow = { api, rules, questions: new QuestionStore(':memory:'), logbook: new Logbook(':memory:'), texts: new TextStore(':memory:'), readFile: (file) => readDocument(file, models), today: '2026-12-24' };

  const first = await processReceipts(flow, { write: true, only: new Set(ids.slice(0, 3)) });
  assert.deepEqual(first.map((r) => [r.did, r.decision.questions.map((q) => q.reason)]), Array(3).fill(['asked', ['fewComparisons']]));
  for (const question of flow.questions.open()) assert.equal((await acceptProposal(flow, question, 'desktop'))?.outcome, 'done');

  // Ohne Pause: Die Belegliste führt die drei noch als ungeprüft.
  const second = await processReceipts(flow, { write: true, only: new Set(ids) });
  assert.deepEqual(second.map((r) => [r.receipt.number, r.did, r.decision.questions.map((q) => q.reason)]), [[`T${run}-11`, 'booked', []], [`T${run}-12`, 'asked', ['amount']]]);
  assert.deepEqual(flow.logbook.list().map((e) => [e.trigger.kind, e.outcome]), [...Array(3).fill(['user', 'done']), ['rule', 'done']]);
  const names = await Promise.all(ids.slice(0, 4).map(async (id) => (await api.get<{ contactName: string }>(`/vouchers/${id}`)).contactName));
  assert.deepEqual(names, Array(4).fill(supplier.name), 'der Lieferant steht am Beleg');
});
