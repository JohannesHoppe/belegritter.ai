/** Die Szenarien E1 bis E12 aus docs/testszenarien.md im Testkonto. Legt je Lauf elf Belege, elf Umsätze und zwei Kasseneinträge an und braucht ein angemeldetes Lexware-Fenster (`npm run login:testkonto`). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import { assignPayments, type Assignment, type Payable } from '../../src/core/assignPayment.ts';
import { applyPrivateRules, privateAccount } from '../../src/core/privatePayments.ts';
import { feeAccount, isFee } from '../../src/core/withoutReceipt.ts';
import { checkRule } from '../../src/core/rules.ts';
import type { BankLine } from '../../src/core/bankFile.ts';
import { payables } from '../../src/flow/payables.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { readEntries } from '../../src/lexware/readBooks.ts';
import { assignCategory, assignTransaction, checkAccount, enterCash, importTransactions, readAssignments, readCash, readTransactions, releaseTransaction, type Transaction } from '../../src/lexware/transactions.ts';
import { inEuro } from '../../src/rates/ecb.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

const run = String(Date.now()).slice(-7);
const trigger = { kind: 'user', device: 'desktop' } as const;
const logbook = new Logbook(':memory:');
const ids: Record<string, string> = {};
const texts = new Map<string, string>();
let api: PublicApi;
let page: Page;
let close = async () => {};
let transactions: Transaction[];
let open: Payable[];
let found: Map<string, { transaction: Transaction; assignment: Assignment }>;

const name = (n: number) => `Zinnhandel E${n} ${run} GmbH`;
const line = (key: string, date: string, party: string, purpose: string, cents: number): [string, BankLine] => [key, { date, name: party, purpose: `${purpose} ${key}${run}`, cents }];
const lines = new Map([
  line('E1', '2026-12-10', name(1), `Rechnung E1-${run}`, -3990),
  line('E2', '2026-12-10', name(2), `Rechnungen E2a-${run} und E2b-${run}`, -7000),
  line('E3', '2026-12-10', name(3), `Rechnung E3-${run} abzgl. 2 % Skonto`, -20992),
  line('E3b', '2026-12-10', `Zinnhandel E3b ${run} GmbH`, `Rechnung E3b-${run} abzgl. 2,5 % Skonto`, -19500),
  line('E4', '2026-12-11', 'Kino Zinnenblick', 'Kartenzahlung', -1850),
  line('E5', '2026-12-11', `Kistenwerk ${run}`, 'Lastschrift', -4711),
  line('E6a', '2026-12-08', name(6), 'Lastschrift', -1990),
  line('E6b', '2026-12-12', name(6), 'Lastschrift', -1990),
  line('E7', '2026-12-12', 'PayPal Europe S.a.r.l. et Cie S.C.A', `Ihr Einkauf bei ${name(7)}`, -2450),
  line('E8', '2026-12-12', name(8), 'Kartenzahlung USD 20,00', -1900),
  line('E12', '2026-12-12', `Zinnbank ${run}`, 'Kontoführung', -890),
]);

async function voucher(key: string, supplier: string, date: string, gross: number, status = 'open'): Promise<void> {
  const categories = await api.get<{ id: string; name: string }[]>('/posting-categories');
  const tax = Math.round((gross - gross / 1.19) * 100) / 100;
  const { id } = await api.post<{ id: string }>('/vouchers', {
    type: 'purchaseinvoice', voucherStatus: status, voucherNumber: `${key}-${run}`, voucherDate: `${date}T00:00:00.000+01:00`, dueDate: '2027-01-15T00:00:00.000+01:00', totalGrossAmount: gross,
    totalTaxAmount: status === 'open' ? tax : 0, taxType: 'gross', useCollectiveContact: true, contactName: supplier,
    voucherItems: status === 'open' ? [{ amount: gross, taxAmount: tax, taxRatePercent: 19, categoryId: categories.find((c) => c.name === 'Bürobedarf')!.id }] : [],
  });
  ids[key] = id;
}
const paid = async (key: string) => (await api.get<{ voucherStatus: string }>(`/vouchers/${ids[key]}`)).voucherStatus;

before(async () => {
  api = await openTestAccount();
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  await checkAccount(page, await testAccount(api));
  await voucher('E1', name(1), '2026-12-01', 39.9);
  await voucher('E2a', name(2), '2026-12-01', 30);
  await voucher('E2b', name(2), '2026-12-02', 40);
  await voucher('E3', name(3), '2026-12-01', 214.2);
  await voucher('E3b', `Zinnhandel E3b ${run} GmbH`, '2026-12-01', 200);
  await voucher('E6a', name(6), '2026-12-01', 19.9);
  await voucher('E6b', name(6), '2026-12-05', 19.9);
  await voucher('E7', name(7), '2026-12-05', 24.5);
  await voucher('E8', name(8), '2026-12-07', 20, 'unchecked');
  await voucher('E10', `Kistenwerk Rest ${run} GmbH`, '2026-12-05', 32.11);
  await voucher('E9', name(9), '2026-12-07', 5);
  texts.set(ids['E8']!, `${name(8)}\nHafenweg 1, 10001 Beispielstadt\nElektro Ritterberg\nBurgweg 1\n12345 Musterstadt\nRechnung\nRechnungsnummer: E8-${run}\nDatum: 07.12.2026\nGesamtbetrag  20,00 USD`);
  const imported = await importTransactions(page, logbook, { account: 'Übungskonto Burgbank', lines: [...lines.values()], trigger });
  assert.equal(imported.outcome, 'done', imported.detail);
  // Die Belegliste von Lexware kennt neue Belege erst nach bis zu einer Minute.
  for (let i = 0; i < 20; i++) {
    const entries = await readEntries(api);
    open = (await payables(entries, { ofVoucher: (id) => texts.get(id), reading: () => undefined }, 'Elektro Ritterberg', inEuro)).filter((e) => Object.values(ids).includes(e.id));
    if (open.length === Object.keys(ids).length) break;
    await sleep(4000);
  }
  assert.equal(open.length, Object.keys(ids).length);
  // Seine eigenen Vorschläge rechnet Lexware erst nach dem Einlesen aus. Zu E3 muss einer kommen, sonst prüft der Fall nichts.
  for (const since = Date.now(); ;) {
    transactions = (await readTransactions(page)).filter((t) => t.purpose.includes(run));
    if (transactions.some((t) => t.purpose.endsWith(` E3${run}`) && t.state === 'suggested') || Date.now() - since > 120_000) break;
    await sleep(5000);
  }
  const assignments = assignPayments(transactions, open);
  found = new Map([...lines.keys()].map((key) => {
    const i = transactions.findIndex((t) => t.purpose.endsWith(` ${key}${run}`));
    assert.ok(i >= 0, `Umsatz ${key} fehlt in Lexware`);
    return [key, { transaction: transactions[i]!, assignment: assignments[i]! }];
  }));
  for (const [key, { transaction, assignment }] of found) console.log(key, transaction.state, assignment.kind, assignment.message);
});
after(async () => { await close(); logbook.close(); });

const vouchersOf = (key: string) => { const { assignment } = found.get(key)!; assert.equal(assignment.kind, 'vouchers'); return assignment as Extract<Assignment, { kind: 'vouchers' }>; };
async function link(key: string, expected: string[]): Promise<void> {
  const { ids: chosen, sure, message } = vouchersOf(key);
  assert.deepEqual([[...chosen].sort(), sure], [expected.map((e) => ids[e]!).sort(), true], message);
  const result = await assignTransaction(page, api, logbook, { transaction: found.get(key)!.transaction, voucherIds: chosen, trigger, reason: message });
  assert.equal(result.outcome, 'done', result.detail);
  for (const e of expected) assert.match(await paid(e), /^paid/);
}

test('E1: eine Abbuchung passt genau zu einer offenen Rechnung', () => link('E1', ['E1']));
test('E2: eine Zahlung für zwei Rechnungen', () => link('E2', ['E2a', 'E2b']));
test('E3: Skonto wird erkannt, erklärt und nicht allein verknüpft', () => {
  const { sure, discountCents, message } = vouchersOf('E3');
  assert.deepEqual([sure, discountCents], [false, 428]);
  assert.match(message, /Es fehlen 4,28.€, vermutlich Skonto/);
});
for (const [key, how, state] of [['E3', 'über den Vorschlag von Lexware', 'suggested'], ['E3b', 'von Hand, denn 2,5 % schlägt Lexware nicht vor', 'open']] as const) test(`E3: nach dem Ja des Nutzers mit Skonto verknüpft, ${how}`, async () => {
  assert.equal(found.get(key)!.transaction.state, state);
  const { ids: voucherIds, discountCents, message } = vouchersOf(key);
  const result = await assignTransaction(page, api, logbook, { transaction: found.get(key)!.transaction, voucherIds, discountCents: discountCents!, trigger, reason: message });
  assert.equal(result.outcome, 'done', result.detail);
  assert.match(await paid(key), /^paid/);
});
test('E4: private Abbuchung nach der Regel des Nutzers, ohne Regel bleibt sie offen', async () => {
  const { transaction, assignment } = found.get('E4')!;
  const rule = checkRule({ type: 'book', name: 'Kino', text: 'Kino ist immer privat.', when: { suppliers: ['Kino Zinnenblick'] }, category: 'Privatentnahmen', autonomous: true });
  assert.equal(applyPrivateRules([transaction], [assignment], [])[0]!.kind, 'none');
  const [match] = applyPrivateRules([transaction], [assignment], [{ id: 1, rule }]);
  assert.ok(match?.kind === 'category' && match.sure, match?.message);
  const result = await assignCategory(page, logbook, { transaction, category: match.category, reason: match.message, trigger: { kind: 'rule', rules: [{ id: 1, version: 1, text: rule.text }] } });
  assert.equal(result.outcome, 'done', result.detail);
});
test('E4 und E5: ohne passenden Beleg sagt er, dass einer fehlt', () => {
  for (const key of ['E4', 'E5']) assert.deepEqual([found.get(key)!.assignment.kind, /keinen offenen Beleg/.test(found.get(key)!.assignment.message)], ['none', true]);
});
test('E10: ein Teil der Zahlung ist privat, der Rest gehört zu einem Beleg', async () => {
  const { transaction } = found.get('E5')!;
  const split = await assignCategory(page, logbook, { transaction, category: privateAccount, cents: -1500, reason: '', trigger });
  assert.equal(split.outcome, 'done', split.detail);
  const rest = (await readTransactions(page, transaction.id)).find((t) => t.id === transaction.id)!;
  assert.deepEqual([rest.state, rest.openCents], ['partial', -3211]);
  const result = await assignTransaction(page, api, logbook, { transaction: rest, voucherIds: [ids['E10']!], trigger, reason: '' });
  assert.equal(result.outcome, 'done', result.detail);
  assert.match(await paid('E10'), /^paid/);
  // Bezahlt ist der Beleg sofort, die Umsatzliste zeigt es manchmal erst Minuten später.
  const state = async () => (await readTransactions(page, transaction.id)).find((t) => t.id === transaction.id)!.state;
  for (const deadline = Date.now() + 5 * 60_000; await state() !== 'assigned';) {
    assert.ok(Date.now() < deadline, 'Die Umsatzliste führt den Umsatz nach fünf Minuten immer noch als offen.');
    await sleep(3000);
  }
  const parts = await readAssignments(page, (await readTransactions(page, transaction.id)).find((t) => t.id === transaction.id)!);
  assert.equal(parts.length, 2, parts.join(' + '));
  assert.ok(parts.some((p) => /^Privatentnahmen.*, 15,00 €$/.test(p)), parts.join(' + '));
  assert.ok(parts.some((p) => p.includes(`E10-${run}`) && p.endsWith('32,11 €')), parts.join(' + '));
});
test('E6: gleiche Beträge ohne Nummer, der älteste Umsatz zum ältesten Beleg', async () => { await link('E6a', ['E6a']); await link('E6b', ['E6b']); });
test('E7: bei PayPal steht der Händler im Verwendungszweck', () => link('E7', ['E7']));
test('E8: Beleg in Dollar, vorgeschlagen wird der abgebuchte Betrag', () => assert.deepEqual([vouchersOf('E8').ids, vouchersOf('E8').euroCents], [[ids['E8']], 1900]));
test('E9: Barzahlung eines Belegs steht im Kassenbuch, der Beleg ist bezahlt', async () => {
  const deposit = await enterCash(page, api, logbook, { date: '2026-12-10', cents: 500, trigger, for: { category: 'Privateinlagen', note: `Wechselgeld ${run}` } });
  assert.equal(deposit.outcome, 'done', deposit.detail);
  const cash = await enterCash(page, api, logbook, { date: '2026-12-10', cents: -500, trigger, for: { voucherId: ids['E9']!, reason: 'Test' } });
  assert.equal(cash.outcome, 'done', cash.detail);
  assert.match(await paid('E9'), /^paid/);
  const book = await readCash(page), mine = book.filter((r) => `${r.name} ${r.purpose}`.includes(run));
  assert.deepEqual(mine.map((r) => [r.date, r.cents]).sort(), [['2026-12-10', -500], ['2026-12-10', 500]], JSON.stringify(book.slice(0, 3)));
});

test('E11: falsche Zuordnungen lösen, und danach geht dieselbe noch einmal', async () => {
  const now = async (key: string) => { const { id } = found.get(key)!.transaction; return (await readTransactions(page, id)).find((t) => t.id === id)!; };
  const release = async (key: string, expected: RegExp[]) => {
    const transaction = await now(key);
    const was = await readAssignments(page, transaction);
    assert.equal(was.length, expected.length, was.join(' + '));
    // In welcher Reihenfolge Lexware mehrere Belege zeigt, steht nicht fest.
    for (const [i, pattern] of expected.entries()) assert.match([...was].sort()[i]!, pattern);
    const { outcome, detail } = await releaseTransaction(page, logbook, { transaction, was, trigger, reason: 'Test' });
    assert.equal(outcome, 'done', detail);
  };
  await release('E2', [new RegExp(`E2a-${run}, 01\\.12\\.2026, 30,00 €`), new RegExp(`E2b-${run}, 02\\.12\\.2026, 40,00 €`)]);
  for (const key of ['E2a', 'E2b']) assert.match(await paid(key), /^(open|overdue)$/);
  await release('E4', [/^Privatentnahmen.*, 18,50 €$/]);
  await release('E3', [new RegExp(`E3-${run}.*214,20 €`)]);
  assert.match(await paid('E3'), /^(open|overdue)$/);
  // Die Liste springt nach dem Lösen manchmal für Minuten auf den alten Stand zurück. So lange lehnt Belegritter ab.
  const link = async () => assignTransaction(page, api, logbook, { transaction: await now('E2'), voucherIds: [ids['E2a']!, ids['E2b']!], trigger, reason: 'Test' });
  let again: Awaited<ReturnType<typeof link>> | undefined;
  for (const since = Date.now(); !again;) {
    again = await link().catch((error: Error) => {
      if (!/schon zugeordnet|nicht mehr so da/.test(error.message) || Date.now() - since > 10 * 60_000) throw error;
      return undefined;
    });
    if (!again) await sleep(15_000);
  }
  assert.equal(again.outcome, 'done', again.detail);
});

test('E12: Kontogebühr ohne Beleg und ohne Umsatzsteuer', async () => {
  const { id } = found.get('E12')!.transaction;
  const now = async () => (await readTransactions(page, id)).find((t) => t.id === id)!;
  const transaction = await now();
  assert.ok(isFee(transaction));
  const { outcome, detail } = await assignCategory(page, logbook, { transaction, category: feeAccount, trigger, reason: 'Test' });
  assert.equal(outcome, 'done', detail);
  assert.deepEqual(await readAssignments(page, await now()), ['Nebenkosten des Geldverkehrs (6855), 8,90 €']);
});
