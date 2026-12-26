import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { Decision, Receipt } from '../src/core/decide.ts';
import { mainMigrations, openDatabase } from '../src/storage/database.ts';
import { QuestionStore } from '../src/storage/questionStore.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';
import { rules } from '../testdaten/regeln.ts';
import { TextStore } from '../src/storage/textStore.ts';

async function file(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter fragen ä-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, 'belegritter.db');
}
const receipt: Receipt = { id: 'v1', kind: 'invoice', supplier: 'Turmfunk', grossCents: 190000, ibans: [], positions: [] };
const decision: Decision = { action: 'ask', shares: [], questions: [{ reason: 'amount', message: 'ungewöhnlich' }] };

test('eine offene Rückfrage übersteht den Neustart und wirkt nur einmal, auch von zwei Geräten', async (t) => {
  const path = await file(t);
  const first = new QuestionStore(path);
  const { id } = first.ask(receipt, decision);
  first.close();
  const [desktop, phone] = [new QuestionStore(path), new QuestionStore(path)];
  assert.deepEqual(desktop.open().map((q) => [q.receipt, q.decision]), [[receipt, decision]]);
  assert.equal(phone.answer(id, { kind: 'leave', device: 'handy' }), true);
  assert.equal(desktop.answer(id, { kind: 'book', shares: [], device: 'desktop' }), false);
  assert.deepEqual(desktop.open(), []);
  assert.deepEqual([desktop.reopen(id), desktop.reopen(id), desktop.open().map((q) => q.id)], [true, false, [id]]);
  assert.equal(desktop.answer(id, { kind: 'leave', device: 'desktop' }), true);
  assert.equal(desktop.answer(99, { kind: 'leave', device: 'desktop' }), false);
  desktop.close();
  phone.close();
});

test('zurückholen lässt sich nur die neueste Frage zu einem Beleg, und nur eine beiseitegelegte', () => {
  const store = new QuestionStore(':memory:');
  const old = store.ask(receipt, decision);
  store.answer(old.id, { kind: 'leave', device: 'desktop' });
  const newer = store.ask({ ...receipt, grossCents: 200000 }, decision);
  assert.equal(store.reopen(old.id), false);
  store.answer(newer.id, { kind: 'book', shares: [], device: 'desktop' });
  assert.equal(store.reopen(newer.id), false);
  store.close();
});

test('je Beleg eine Frage; ändert sich etwas, gilt die alte nicht mehr', () => {
  const store = new QuestionStore(':memory:');
  const old = store.ask(receipt, decision);
  assert.equal(store.ask(receipt, decision).id, old.id);
  const fresh = store.ask({ ...receipt, grossCents: 3990 }, decision);
  assert.notEqual(fresh.id, old.id);
  assert.equal(store.answer(old.id, { kind: 'leave', device: 'desktop' }), false, 'die Antwort galt einem anderen Stand');
  assert.deepEqual(store.open().map((q) => q.id), [fresh.id]);
  assert.throws(() => store.ask(receipt, { ...decision, questions: [] }), /Ohne Zweifel/);
  store.close();
});

test('Update: von jeder früheren Fassung bleiben Regeln und Rückfragen, wie sie waren', async (t) => {
  // Rückfragen gibt es seit der zweiten Fassung.
  for (let version = 2; version < mainMigrations.length; version++) {
    const path = await file(t);
    const old = openDatabase(path, mainMigrations.slice(0, version));
    old.prepare('INSERT INTO rule_versions VALUES (1, 1, ?, ?)').run('2026-01-01', JSON.stringify(rules[0]));
    const insert = old.prepare('INSERT INTO questions (receipt_id, asked_at, content, closed_at, answer) VALUES (?, ?, ?, ?, ?)');
    insert.run('v1', '2026-01-02', JSON.stringify({ receipt, decision }), null, null);
    insert.run('v2', '2026-01-03', JSON.stringify({ receipt: { ...receipt, id: 'v2' }, decision }), '2026-01-04', JSON.stringify({ kind: 'leave', device: 'desktop' }));
    old.close();
    const [questions, stored] = [new QuestionStore(path), new RuleStore(path)];
    assert.deepEqual(questions.open(), [{ id: 1, askedAt: '2026-01-02', receipt, decision }], `Fassung ${version}`);
    assert.deepEqual(questions.left().map((r) => r.receipt.id), ['v2']);
    assert.deepEqual(stored.list(), [{ id: 1, version: 1, rule: rules[0] }]);
    questions.close();
    stored.close();
  }
});

test('Update: vorhandene Regeln bleiben, eine gescheiterte Migration ändert nichts', async (t) => {
  const path = await file(t);
  const old = openDatabase(path, mainMigrations.slice(0, 1));
  old.prepare('INSERT INTO rule_versions VALUES (1, 1, ?, ?)').run('2026-01-01', JSON.stringify(rules[0]));
  old.close();
  assert.throws(() => openDatabase(path, [mainMigrations[0]!, 'CREATE TABLE halb (x) STRICT; Unsinn']), /syntax|unknown datatype|missing/i);
  const db = new DatabaseSync(path);
  assert.deepEqual({ ...db.prepare('PRAGMA user_version').get() }, { user_version: 1 });
  db.close();
  const store = new RuleStore(path);
  assert.deepEqual(store.list().map((r) => r.rule), [rules[0]]);
  store.close();
  const raw = new DatabaseSync(path);
  assert.throws(() => raw.exec("INSERT OR REPLACE INTO rule_versions VALUES (1, 1, '', NULL)"), /unveränderlich/);
  raw.close();
});

test('tauscht der Nutzer die Datei eines Belegs aus, zählt nur noch die neue', () => {
  const texts = new TextStore(':memory:');
  for (const [voucher, file] of [['a', 'alt'], ['a', 'neu'], ['b', 'alt']] as const) texts.put(voucher, file, `${voucher} ${file}`);
  texts.keepOnly('a', ['neu']);
  assert.deepEqual([texts.ofVoucher('a'), texts.ofVoucher('b')], ['a neu', 'b alt']);
  texts.close();
});
