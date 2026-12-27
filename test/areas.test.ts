import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MockLanguageModelV4 } from 'ai/test';
import { always, openAreas, placed, unplaced } from '../src/agent/areas.ts';
import { assistantWith, type Turn } from '../src/agent/assistant.ts';
import { tools } from '../src/agent/tools.ts';
import { Aliases } from '../src/core/aliases.ts';

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };

test('jedes Werkzeug ist genau einmal eingeordnet, und eingeordnet ist nur, was es gibt', () => {
  assert.deepEqual(unplaced(), []);
  assert.deepEqual(placed().toSorted(), Object.keys(tools).toSorted());
});

test('zuerst geht nur der Grundstock mit, ein geöffneter Bereich gilt sofort und auch nach der nächsten Nachricht', async () => {
  const offered: string[][] = [], ran: string[] = [], kept: Turn['before'] = [];
  const calls = [{ name: 'bereich_oeffnen', input: { bereiche: ['auswerten'] } }, { name: 'monat_auswerten', input: { monat: '2026-11', nurNachsehen: false } }];
  const model = new MockLanguageModelV4({ doGenerate: async ({ tools: given }) => {
    offered.push((given ?? []).map((t) => t.name));
    const call = calls[offered.length - 1];
    return call ? { content: [{ type: 'tool-call', toolCallId: `t${offered.length}`, toolName: call.name, input: JSON.stringify(call.input) }], finishReason: { unified: 'tool-calls', raw: 'x' }, usage, warnings: [] }
      : { content: [{ type: 'text', text: 'Fertig.' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] };
  } });
  const turn = { today: '2026-12-27', before: [{ by: 'user', text: 'Was hab ich im November verdient?' }], aliases: new Aliases(), relearn: async () => {}, said: () => '', signal: new AbortController().signal, run: async (order) => { ran.push(order.command); return [{ text: 'Gewinn 10 €', waiting: false }]; }, keep: (steps) => { kept.push({ steps }); } } as Partial<Turn> as Turn;
  await assistantWith(model, undefined, true)(turn);
  assert.deepEqual(offered[0]!.toSorted(), ['bereich_oeffnen', ...always].toSorted());
  assert.ok(offered[1]!.includes('monat_auswerten') && !offered[1]!.includes('entwurf'));
  assert.deepEqual(ran, ['readMonth']);
  await assistantWith(model, undefined, true)({ ...turn, before: [...turn.before, ...kept, { by: 'user', text: 'Und im Oktober?' }] });
  assert.ok(offered.at(-1)!.includes('monat_auswerten'));
  assert.deepEqual(openAreas([]).active(), ['bereich_oeffnen', ...always]);
});
