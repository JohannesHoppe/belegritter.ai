/** Beide deutschen E-Rechnungsformate vom Ordner bis zum gebuchten Beleg. Legt je Lauf drei Belege im Testkonto an. */
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { readDocument } from '../../src/documents/readDocument.ts';
import { bringIn } from '../../src/flow/inbox.ts';
import { acceptProposal, processReceipts, type Flow } from '../../src/flow/processReceipts.ts';
import { readEntries } from '../../src/lexware/readBooks.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { QuestionStore } from '../../src/storage/questionStore.ts';
import { RuleStore } from '../../src/storage/ruleStore.ts';
import { TextStore } from '../../src/storage/textStore.ts';
import { createEInvoice, type EInvoiceKind } from '../../testdaten/eRechnung.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

test('A5: ZUGFeRD und XRechnung werden hochgeladen, aus ihren Daten gelesen und gebucht', async (t) => {
  const api = await openTestAccount();
  const folder = await mkdtemp(join(tmpdir(), 'belegritter-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const run = String(Date.now()).slice(-7);
  const supplier = `Zinnenbau ${run} GmbH`;
  const kinds: EInvoiceKind[] = ['XRechnung UBL', 'XRechnung CII', 'ZUGFeRD'];
  const numbers = kinds.map((_, i) => `E${run}-${i + 1}`);
  for (const [i, kind] of kinds.entries()) {
    const { name, content } = await createEInvoice(kind, { supplier, number: numbers[i]!, date: `2026-12-0${i + 1}` });
    await writeFile(join(folder, name), content);
  }
  const logbook = new Logbook(':memory:');
  const brought = await bringIn({ folder, api, logbook });
  const ids = brought.flatMap((b) => (b.did === 'uploaded' ? [b.voucherId] : []));
  assert.equal(ids.length, 3, JSON.stringify(brought));
  const waiting = async () => (await readEntries(api)).filter((e) => ids.includes(e.id) && e.status === 'unchecked').length;
  for (const deadline = Date.now() + 120_000; await waiting() < 3; await sleep(3000)) assert.ok(Date.now() < deadline, 'Lexware hat nach zwei Minuten nicht alle Belege erkannt.');

  const rules = new RuleStore(':memory:');
  rules.add({ type: 'book', name: 'Zinnenbau', text: 'Zinnenbau ist immer Material.', when: { suppliers: [supplier] }, category: 'Material/Waren', autonomous: true });
  const flow: Flow = { api, rules, questions: new QuestionStore(':memory:'), logbook, texts: new TextStore(':memory:'), readFile: (file) => readDocument(file, 'ohne-modelle'), today: '2026-12-24' };
  const results = await processReceipts(flow, { write: true, only: new Set(ids) });
  for (const [i, { receipt, did, decision }] of results.entries()) {
    assert.deepEqual([receipt.number, receipt.supplier, receipt.grossCents, receipt.date, receipt.positions.map((p) => p.netCents)], [numbers[i], supplier, 52987, `2026-12-0${i + 1}`, [19800, 27500]]);
    assert.deepEqual([did, decision.questions.map((q) => q.reason)], ['asked', ['fewComparisons']]);
  }
  for (const question of flow.questions.open()) assert.equal((await acceptProposal(flow, question, 'desktop'))?.outcome, 'done');
  for (const id of ids) {
    const voucher = await api.get<{ voucherStatus: string; totalGrossAmount: number; files: string[]; voucherItems: { taxRatePercent: number }[] }>(`/vouchers/${id}`);
    assert.deepEqual([voucher.voucherStatus, voucher.totalGrossAmount, voucher.files.length, voucher.voucherItems.map((v) => v.taxRatePercent).sort()], ['open', 529.87, 1, [19, 7]]);
  }
});
