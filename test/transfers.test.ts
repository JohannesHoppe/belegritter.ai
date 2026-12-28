import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import { checkRule } from '../src/core/rules.ts';
import { byRule, planTransfers, transfersAtOnce } from '../src/flow/transfers.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';
import { TextStore } from '../src/storage/textStore.ts';
import { inventedIban } from '../testdaten/belege.ts';

const iban = inventedIban('3003'), other = inventedIban('4004');
const entry = (id: string, more: Partial<Entry> = {}): Entry => ({ id, type: 'purchaseinvoice', status: 'open', name: 'Drahtwerk Klinke GmbH', number: `DK-${id}`, date: '2026-12-10', created: '2026-12-10', grossCents: 11900, openCents: 11900, ...more });
const paper = (number: string, account: string, how = 'Bitte überweisen Sie den Betrag.') => `Drahtwerk Klinke GmbH\nHafenweg 1, 10001 Beispielstadt\nElektro Ritterberg\nBurgweg 1\n12345 Musterstadt\nRechnung\nRechnungsnummer: ${number}\nDatum: 10.12.2026\nGesamtbetrag 119,00 €\n${how}\nIBAN: ${account}`;

function setUp(t: TestContext, papers: Record<string, string>) {
  const rules = new RuleStore(':memory:'), logbook = new Logbook(':memory:'), texts = new TextStore(':memory:'), read: string[] = [];
  t.after(() => { rules.close(); logbook.close(); texts.close(); });
  const api = {
    get: async (path: string) => (path === '/posting-categories' ? [{ id: 'k', name: 'Umsatzsteuer' }] : { voucherStatus: 'open', files: [`f-${path.split('/').at(-1)}`], voucherItems: [{ categoryId: 'k' }] }),
    put: async () => { throw new Error('schreibt nicht'); }, download: async (file: string) => { read.push(file); return new TextEncoder().encode(papers[file.slice(2)] ?? ''); },
  } as unknown as Parameters<typeof planTransfers>[0]['api'];
  const flow = { api, rules, logbook, texts, readFile: async (bytes: Uint8Array) => new TextDecoder().decode(bytes), today: '2026-12-25' };
  return { rules, logbook, texts, read, plan: (entries: Entry[], more: { name?: string; taxNumber?: string } = {}) => planTransfers(flow, entries, { ownName: 'Elektro Ritterberg', ...more }) };
}

test('nur offene Ausgaben, die am frühesten fälligen zuerst, mit dem Restbetrag', async (t) => {
  const { plan } = setUp(t, { a: paper('DK-a', iban), b: paper('DK-b', iban, 'Der Betrag wird abgebucht.') });
  const { rows } = await plan([entry('b', { due: '2027-01-20' }), entry('a', { due: '2027-01-05', openCents: 5000 }), entry('c', { status: 'paid', openCents: 0 }), entry('d', { type: 'invoice' }), entry('e', { status: 'unchecked' })]);
  assert.deepEqual(rows.map((r) => [r.voucherId, r.plan.action]), [['a', 'prepare'], ['b', 'none']]);
  assert.deepEqual(rows[0]!.plan.action === 'prepare' && rows[0]!.plan.transfer, { recipient: 'Drahtwerk Klinke GmbH', iban, cents: 5000, purpose: 'Rechnung DK-a vom 10.12.2026' });
});

test('eine andere IBAN als auf bezahlten Belegen fällt auf, eine zweite offene Rechnung bestätigt sie nicht', async (t) => {
  const { plan, texts } = setUp(t, { a: paper('DK-a', other), b: paper('DK-b', other) });
  texts.put('alt', 'f-alt', paper('DK-alt', iban));
  const { rows } = await plan([entry('alt', { status: 'paid', openCents: 0 }), entry('a'), entry('b')]);
  for (const { plan: p } of rows) assert.ok(p.action === 'ask' && /möglicher Betrug/.test(p.why.join()) && !p.transfer);
});

test('je Beleg nur eine, auch wenn die erste unklar blieb; nach einem Fehlschlag wieder', async (t) => {
  for (const [outcome, action] of [['done', 'none'], ['unclear', 'none'], [undefined, 'none'], ['failed', 'prepare']] as const) {
    const { plan, logbook, read } = setUp(t, { a: paper('DK-a', iban) });
    const id = logbook.intend({ preparedFor: 'a', transfer: { recipient: 'x', iban, cents: 1, purpose: 'x' }, subject: 'x', trigger: { kind: 'user', device: 'desktop' }, reason: 'x' });
    if (outcome) logbook.conclude(id, outcome);
    const { rows } = await plan([entry('a')]);
    assert.equal(rows[0]!.plan.action, action, String(outcome));
    assert.equal(read.length, action === 'none' ? 0 : 1);
  }
});

test('von allein nur nach einer Regel mit „immer“, die auch die Kategorie treffen darf', async (t) => {
  const { plan, rules } = setUp(t, { a: paper('DK-a', iban), b: paper('DK-b', iban).replaceAll('Drahtwerk Klinke', 'Turmhost') });
  const entries = [entry('a'), entry('b', { name: 'Turmhost GmbH' })];
  assert.deepEqual(byRule((await plan(entries)).rows, []), []);
  const rule = checkRule({ type: 'transfer', name: 'Draht', text: 'Draht immer überweisen', when: { suppliers: ['Drahtwerk Klinke'], words: ['Umsatzsteuer'] }, prepare: 'always', purpose: '{Belegnummer} {Steuernummer}' });
  rules.add(rule);
  const { rows } = await plan(entries, { taxNumber: '12/345/67890' });
  assert.deepEqual(byRule(rows, [rule]).map((r) => [r.voucherId, r.plan.action === 'prepare' && r.plan.transfer.purpose]), [['a', 'DK-a 12/345/67890']]);
});

test('mit einem Namen nur dessen Belege, und viele auf einmal in Teilen', async (t) => {
  const { plan } = setUp(t, {});
  const many = Array.from({ length: transfersAtOnce + 2 }, (_, i) => entry(`v${i}`));
  assert.deepEqual([(await plan(many)).rows.length, (await plan(many)).left, (await plan([...many, entry('x', { name: 'Turmhost GmbH' })], { name: 'Turmhost' })).rows.length], [transfersAtOnce, 2, 1]);
});

test('hat er noch keinen bezahlten Beleg des Lieferanten gelesen, holt er höchstens zwei nach und vergleicht das Konto', async (t) => {
  const paid = (id: string, date: string) => entry(id, { status: 'paid', openCents: 0, date });
  const { plan, read } = setUp(t, { a: paper('DK-a', other), alt: paper('DK-alt', iban), neu: 'unleserlich', uralt: paper('DK-u', iban) });
  const { rows: [row] } = await plan([entry('a'), paid('uralt', '2026-01-10'), paid('alt', '2026-10-10'), paid('neu', '2026-11-10')]);
  assert.ok(row!.plan.action === 'ask' && /möglicher Betrug/.test(row!.plan.why.join()));
  assert.deepEqual(read, ['f-a', 'f-neu', 'f-alt']);
});
