import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { checkClaude, type Ledger } from '../src/agent/claude.ts';
import { costOf, messagesIn, newSince } from '../src/agent/ledger.ts';
import type { Access } from '../src/server/connection.ts';
import { Thinker } from '../src/server/thinker.ts';
import { RequestStore } from '../src/storage/requestStore.ts';

const model = 'claude-sonnet-5-6';
const usage = { usage: { input_tokens: 1000, cache_creation_input_tokens: 2000, cache_read_input_tokens: 10_000, output_tokens: 300 } };
const asked = (...texts: string[]) => ({ model, system: 'Anleitung', messages: texts.map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content: [{ type: 'text', text: content, cache_control: { type: 'ephemeral' } }] })) });

function setUp(t: TestContext, stored: Access | undefined = { key: 'lexware', organizationId: 'o', mail: { refresh: 'm' } }, fixedKey?: string) {
  const state = { stored, today: '2026-12-26', locked: false }, ledgers: Ledger[] = [], requests = new RequestStore(':memory:');
  t.after(() => { requests.close(); });
  const make = () => new Thinker({
    requests, model, today: () => state.today, changed: () => {}, check: async () => {}, fixedKey,
    access: { read: async () => state.stored, write: async (value) => { if (state.locked) throw new Error('kein sicherer Speicher'); state.stored = value; } },
    build: (_key, ledger) => { ledgers.push(ledger('Gespräch')); return { assistant: async () => '', reader: async () => ({ kind: 'invoice', ibans: [], positions: [] }) }; },
  });
  return { state, requests, ledgers, make, thinker: make() };
}

test('Assistent: Schlüssel liegt neben den anderen, gilt nach dem Neustart weiter und ist nach dem Trennen weg', async (t) => {
  const { state, thinker, ledgers, make } = setUp(t);
  await thinker.open();
  assert.equal(thinker.assistant, undefined);
  await thinker.connect('sk-1');
  assert.deepEqual(state.stored, { key: 'lexware', organizationId: 'o', mail: { refresh: 'm' }, ai: { key: 'sk-1', agreedOn: '2026-12-26', dollarsPerDay: 2 } });
  const later = make();
  await later.open();
  assert.ok(later.assistant);
  assert.equal(JSON.stringify(later.setup).includes('sk-1'), false, 'der Schlüssel geht nie an die Oberfläche');
  await thinker.disconnect();
  assert.deepEqual([state.stored, thinker.assistant, thinker.setup], [{ key: 'lexware', organizationId: 'o', mail: { refresh: 'm' } }, undefined, { state: 'off' }]);
  assert.throws(() => ledgers[0]!.begin(asked('Hallo')), /ausgeschaltet/, 'auch eine laufende Arbeit fragt nichts mehr');
});

test('Assistent: ohne sicheren Speicher gilt der Schlüssel bis zum Beenden, und ein misslungenes Löschen bleibt nicht still', async (t) => {
  const { state, thinker } = setUp(t);
  await thinker.connect('sk-1');
  state.locked = true;
  await assert.rejects(thinker.disconnect(), /kein sicherer Speicher/);
  assert.equal(thinker.assistant, undefined);
  const loose = setUp(t);
  Object.assign(loose.state, { stored: undefined });
  const setup = await loose.thinker.connect('sk-2');
  assert.match(setup.message!, /bis du Belegritter beendest/);
  assert.equal(setup.state, 'on');
  assert.deepEqual((await loose.thinker.disconnect()), { state: 'off' });
});

test('Assistent: ein Schlüssel aus der Umgebung wird weder gespeichert noch geändert', async (t) => {
  const { state, thinker } = setUp(t, undefined, 'sk-umgebung');
  assert.equal(thinker.setup.state === 'on' && thinker.setup.fixed, true);
  await assert.rejects(thinker.connect('sk-1'), /Umgebung/);
  await assert.rejects(thinker.disconnect(), /Umgebung/);
  assert.equal(JSON.stringify(state.stored)?.includes('umgebung') ?? false, false);
});

test('Protokoll: jede Anfrage steht da, bevor sie hinausgeht, und das Tageslimit hält sie auf', async (t) => {
  const { state, thinker, requests, ledgers } = setUp(t);
  await thinker.connect('sk-1');
  const ledger = ledgers[0]!, first = ledger.begin(asked('Buch den Beleg'));
  assert.deepEqual([requests.list()[0]!.cost, thinker.sent(first)], [undefined, 'Du und Belegritter: Buch den Beleg']);
  ledger.finish(first, usage);
  assert.equal(thinker.requests()[0]!.cost, 11_000);
  const second = ledger.begin(asked('Buch den Beleg', 'Welchen?', 'Den von Turmfunk'));
  assert.equal(thinker.sent(second), 'Noch einmal die Nachricht von eben, dazu:\n\nAssistent: Welchen?\n\nDu und Belegritter: Den von Turmfunk');
  ledger.finish(second, { usage: { output_tokens: 200_000 } });
  assert.throws(() => ledger.begin(asked('Weiter')), /Tageslimit von 2 Dollar/);
  assert.equal(requests.list().length, 2);
  await thinker.limit(5);
  ledger.begin(asked('Weiter'));
  await thinker.limit(1);
  state.today = '2026-12-27';
  ledger.begin(asked('Guten Morgen'));
});

test('Protokoll: Werkzeuge und Ergebnisse sind lesbar, und Unbekanntes kostet eher zu viel', () => {
  const messages = messagesIn({ messages: [{ role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 'xyz' }, { type: 'tool_use', name: 'rechnen', input: { a: 1 } }] }, { role: 'user', content: [{ type: 'tool_result', content: [{ type: 'text', text: '2' }] }] }] });
  assert.deepEqual(messages, ['Assistent: Seine eigenen Gedanken von eben.\nBenutzt „rechnen“: {"a":1}', 'Du und Belegritter: Ergebnis: 2']);
  assert.equal(newSince(['a', 'b'], ['b', 'c']), 'b\n\nc');
  assert.equal(costOf(model, usage), 11_000);
  assert.ok(costOf('claude-morgen', usage) > costOf('claude-opus-5-6', usage));
  assert.equal(costOf(model, 'kaputt'), 0);
});

test('Protokoll: nach 30 Tagen verschwindet der Wortlaut', (t) => {
  let now = new Date('2026-11-01T10:00:00Z');
  const requests = new RequestStore(':memory:', () => now);
  t.after(() => { requests.close(); });
  const entry = { host: 'h', model, purpose: 'Gespräch', sent: 'x' };
  requests.begin('2026-11-01', entry);
  now = new Date('2026-12-02T10:00:00Z');
  requests.begin('2026-12-02', entry);
  assert.deepEqual(requests.list().map((r) => r.at.slice(0, 10)), ['2026-12-02']);
});

test('ein neuer Schlüssel wird geprüft, ohne dass ein Wort des Nutzers hinausgeht', async () => {
  const seen: [string, RequestInit][] = [], answer = (status: number): typeof fetch => async (url, init) => { seen.push([String(url), init!]); return new Response('{}', { status }); };
  await checkClaude('sk-1', model, answer(200));
  assert.deepEqual([seen[0]![0], seen[0]![1].body, new Headers(seen[0]![1].headers).get('x-api-key')], [`https://api.anthropic.com/v1/models/${model}`, undefined, 'sk-1']);
  for (const [status, why] of [[401, /kennt diesen Schlüssel nicht/], [404, /Modell nicht benutzen/], [529, /nicht richtig/]] as const) await assert.rejects(checkClaude('sk-1', model, answer(status)), why);
  await assert.rejects(checkClaude('sk-1', model, async () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error(), { code: 'ENOTFOUND' }) }); }), /Internetverbindung/);
});
