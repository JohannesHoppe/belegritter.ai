import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { BookRule } from '../src/core/rules.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';
import { rules } from '../testdaten/regeln.ts';

async function temporary(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter regeln ä-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('Regeln überstehen den Neustart, jede Fassung bleibt lesbar', async (t) => {
  const path = join(await temporary(t), 'belegritter.db');
  let store = new RuleStore(path);
  for (const rule of rules) store.add(rule);
  const [first, second] = store.list();
  store.change(first!.id, 1, { ...first!.rule, text: 'Neuer Satz.' });
  store.remove(second!.id, 1);
  store.close();

  store = new RuleStore(path);
  assert.equal(store.list().length, rules.length - 1);
  assert.equal(store.list()[0]!.rule.text, 'Neuer Satz.');
  assert.deepEqual(store.atVersion(first!.id, 1), rules[0]);
  assert.deepEqual(store.atVersion(second!.id, 1), rules[1]);
  assert.equal(store.atVersion(second!.id, 2), undefined);
  store.close();
});

test('veraltete, unbekannte und ungültige Änderungen scheitern', () => {
  const store = new RuleStore(':memory:');
  const { id } = store.add(rules[0]!);
  store.change(id, 1, rules[1]!);
  assert.throws(() => store.change(id, 1, rules[2]!), /inzwischen geändert/);
  assert.throws(() => store.remove(99, 1), /gibt es nicht/);
  assert.throws(() => store.add({ ...rules[0]!, name: '' }), /Name fehlt/);
  store.close();
});

test('alte Fassungen lassen sich nicht ändern oder löschen', async (t) => {
  const path = join(await temporary(t), 'a.db');
  const store = new RuleStore(path);
  store.add(rules[0]!);
  store.close();
  const db = new DatabaseSync(path);
  assert.throws(() => db.exec("UPDATE rule_versions SET content = 'x'"), /unveränderlich/);
  assert.throws(() => db.exec('DELETE FROM rule_versions'), /unveränderlich/);
  db.exec('PRAGMA user_version = 99');
  db.close();
  assert.throws(() => new RuleStore(path), /neueren Version/);
});

test('abgelehnte Vorschläge kommen nicht wieder', () => {
  const store = new RuleStore(':memory:');
  const [a, b] = [rules[0], rules[1]].map((rule) => ({ rule: rule as BookRule, evidence: ['1'], deviating: [] }));
  store.decline(a!);
  store.decline(a!);
  assert.deepEqual(store.withoutDeclined([a!, b!]), [b]);
  store.close();
});

test('die Sicherung enthält alles und überschreibt nichts', async (t) => {
  const copy = join(await temporary(t), "Sicherung o'k.db");
  const store = new RuleStore(':memory:');
  store.add(rules[0]!);
  store.backup(copy);
  assert.throws(() => store.backup(copy));
  store.close();
  const restored = new RuleStore(copy);
  assert.deepEqual(restored.list().map((r) => r.rule), [rules[0]]);
  restored.close();
});
