import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';
import { calmly } from '../src/server/calmly.ts';
import type { Activity, LiveEvent, Step } from '../src/server/protocol.ts';

const step = (id: number, state: Step['state'] = 'done'): Step => ({ id, at: '2026-12-26T10:00:00Z', channel: 'api', text: `Schritt ${id}`, state });
const now = (steps: Step[], more: Partial<Activity> = {}): LiveEvent => ({ type: 'activity', activity: { works: [], steps, browserOpen: true, ...more } });
/** Was ankam: bei einem Stand die Nummer des letzten Schritts, sonst die Art. */
function phone(everyMs: number) {
  const got: (number | string)[] = [], events: LiveEvent[] = [];
  const { send, end } = calmly((event) => { events.push(event); got.push(event.type === 'activity' ? event.activity.steps.at(-1)?.id ?? 0 : event.type); }, everyMs);
  return { got, events, send, end };
}

test('viele kleine Schritte kommen zusammengefasst an, der letzte immer', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let clock = 1000;
  t.mock.method(performance, 'now', () => clock);
  const wait = (ms: number) => { clock += ms; t.mock.timers.tick(ms); };
  const { got, send, end } = phone(60);
  for (let id = 1; id <= 50; id++) send(now([step(id, 'running')]));
  assert.deepEqual(got, [1]);
  wait(60);
  assert.deepEqual(got, [1, 50]);
  wait(60);
  send(now([step(51)]));
  assert.deepEqual(got, [1, 50, 51], 'nach einer Pause geht es gleich hinaus');
  end();
});

test('worauf der Nutzer wartet, kommt sofort: Beginn, Halt, Ende und was scheitert', () => {
  const { got, send, end } = phone(60_000), running = { job: 'bookReceipts' as const, startedAt: '2026-12-26T10:00:00Z', stopping: false };
  send(now([step(1)]));
  send(now([step(2)], { running }));
  send(now([step(3)], { running: { ...running, stopping: true } }));
  send(now([step(4)], { paused: true }));
  send(now([step(5)], { works: [{ id: 1, by: 'code', state: 'queued', since: '2026-12-26T10:00:00Z' }] }));
  send(now([step(6)]));
  send(now([step(7)]));
  send(now([step(8, 'failed')]));
  assert.deepEqual(got, [1, 2, 3, 4, 5, 6, 8]);
  end();
});

test('eine andere Nachricht überholt den Stand nicht', () => {
  const { got, send, end } = phone(60_000);
  send(now([step(1)]));
  send(now([step(2)]));
  send({ type: 'changed', what: ['log'] });
  send({ type: 'changed', what: ['log'] });
  assert.deepEqual(got, [1, 2, 'changed', 'changed']);
  end();
});

test('nach dem Trennen kommt nichts mehr', async () => {
  const { got, send, end } = phone(20);
  send(now([step(1)]));
  send(now([step(2)]));
  end();
  await sleep(60);
  assert.deepEqual(got, [1]);
});

test('ans Handy gehen die letzten Schritte und alles, was läuft oder scheiterte, aber nicht, ob das Fenster offen ist', () => {
  const { events, send, end } = phone(0);
  send(now(Array.from({ length: 100 }, (_, i) => step(i, i === 3 ? 'failed' : i === 5 ? 'running' : 'done'))));
  const [event] = events;
  assert.ok(event?.type === 'activity');
  assert.deepEqual([event.activity.steps.length, event.activity.steps[0]!.id, event.activity.steps[1]!.id, event.activity.steps[2]!.id, event.activity.browserOpen], [32, 3, 5, 70, false]);
  end();
});

test('was das Handy nicht mehr bekommt, zählt am ältesten gleichen Schritt mit', () => {
  const { events, send, end } = phone(0), look = (id: number): Step => ({ ...step(id), text: 'Ich sehe mir einen Beleg an.' });
  send(now([step(0), ...Array.from({ length: 150 }, (_, i) => look(i + 1))]));
  const [event] = events;
  assert.ok(event?.type === 'activity');
  const { steps } = event.activity;
  assert.deepEqual([steps.length, steps[0]!.more, steps.filter((s) => s.more).length], [30, 120, 1]);
  end();
});
