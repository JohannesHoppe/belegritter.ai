import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Knock } from '../src/server/knock.ts';

function setUp(ids: string[] = []) {
  const state = { ids, where: 'echt', now: 0, works: true, said: [] as string[] };
  const knock = new Knock({ open: () => ({ where: state.where, ids: state.ids }), now: () => state.now, waitMs: 100, notify: async (message) => { if (state.works) state.said.push(message); return state.works; } });
  return { state, at: async (now: number, ...ids: string[]) => { state.now = now; state.ids = ids; await knock.tick(); } };
}

test('meldet eine liegen gebliebene Frage genau einmal', async () => {
  const { state, at } = setUp();
  await at(0); await at(10, 'a'); await at(50, 'a');
  assert.deepEqual(state.said, []);
  await at(110, 'a'); await at(500, 'a');
  assert.deepEqual(state.said, ['Ich habe eine Frage an dich.']);
});

test('fasst mehrere zusammen und meldet sich für neue wieder', async () => {
  const { state, at } = setUp();
  await at(0); await at(10, 'a'); await at(100, 'a', 'b'); await at(110, 'a', 'b'); await at(300, 'a', 'b');
  await at(400, 'a', 'b', 'c'); await at(500, 'a', 'b', 'c');
  assert.deepEqual(state.said, ['Ich habe 2 Fragen an dich.', 'Ich habe 3 Fragen an dich.']);
});

test('schweigt, wenn der Nutzer schnell antwortet, und zu allem, was beim Start schon offen war', async () => {
  const { state, at } = setUp();
  await at(0, 'alt'); await at(10, 'alt', 'a'); await at(60, 'alt'); await at(900, 'alt');
  state.where = 'übung';
  await at(1000, 'x'); await at(2000, 'x');
  assert.deepEqual(state.said, []);
});

test('versucht es wieder, wenn es nicht ankam', async () => {
  const { state, at } = setUp();
  state.works = false;
  await at(0); await at(10, 'a'); await at(110, 'a');
  state.works = true;
  await at(120, 'a');
  assert.deepEqual(state.said, ['Ich habe eine Frage an dich.']);
});
