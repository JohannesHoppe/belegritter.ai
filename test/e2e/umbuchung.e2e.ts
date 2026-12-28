/** Im Testkonto: Geld zwischen zwei eigenen Konten und zwischen Bank und Kasse umbuchen. Braucht ein angemeldetes Fenster und die Konten „Übungskonto Burgbank“ und „PayPal Ritterberg“. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { openBrowser } from '../../src/browser.ts';
import { findTransit, transitAccount } from '../../src/core/transit.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { assignCategory, checkAccount, enterCash, importTransactions, readCash, readTransactions } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

const run = String(Date.now()).slice(-7), cents = 20000 + Number(run.slice(-5)), trigger = { kind: 'user', device: 'desktop' } as const;
const bank = 'Übungskonto Burgbank', other = 'PayPal Ritterberg', own = 'Elektro Ritterberg', logbook = new Logbook(':memory:');
let api: PublicApi, page: Page, close = async () => {};
const mine = async () => (await readTransactions(page)).filter((t) => t.purpose.includes(run));
const book = async (id: string) => {
  const transaction = (await mine()).find((t) => t.id === id)!;
  assert.deepEqual(await assignCategory(page, logbook, { transaction, category: transitAccount, trigger, reason: 'Test' }), { outcome: 'done', detail: '' });
};

before(async () => {
  api = await openTestAccount();
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  close = () => browser.close();
  page = browser.context.pages()[0] ?? await browser.context.newPage();
  await checkAccount(page, await testAccount(api));
});
after(async () => { await close(); logbook.close(); });

test('zwischen zwei Konten: am eigenen Namen erkannt, beide Seiten gebucht', async () => {
  for (const [account, sign, date] of [[bank, -1, '2026-12-14'], [other, 1, '2026-12-15']] as const) {
    const { outcome, detail } = await importTransactions(page, logbook, { account, lines: [{ date, name: own, purpose: `Rate ${run}`, cents: sign * cents }], trigger });
    assert.equal(outcome, 'done', detail);
  }
  const transit = findTransit(await mine(), own);
  assert.equal(transit.size, 2);
  for (const id of transit.keys()) await book(id);
  assert.deepEqual((await mine()).map((t) => t.state), ['assigned', 'assigned']);
});

test('von der Bank in die Kasse und zurück', async () => {
  for (const sign of [-1, 1]) {
    const amount = sign * (cents + 1), note = `Kasse ${run} ${sign}`;
    const line = { date: '2026-12-16', name: 'Burgbank', purpose: note, cents: amount };
    assert.equal((await importTransactions(page, logbook, { account: bank, lines: [line], trigger })).outcome, 'done');
    assert.deepEqual(await enterCash(page, api, logbook, { date: line.date, cents: -amount, trigger, for: { category: transitAccount, note } }), { outcome: 'done', detail: '' });
    const entry = (await readCash(page)).find((e) => e.purpose === note)!;
    assert.deepEqual([entry.name.startsWith(transitAccount), entry.cents, entry.date], [true, -amount, line.date]);
    await book((await mine()).find((t) => t.purpose === note)!.id);
  }
});
