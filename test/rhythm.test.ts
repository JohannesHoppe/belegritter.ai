import assert from 'node:assert/strict';
import { test } from 'node:test';
import { morningLines } from '../src/core/morning.ts';
import { Rhythm, type RhythmTools } from '../src/server/rhythm.ts';
import { RhythmStore } from '../src/storage/rhythmStore.ts';

const calm = { ok: true, stopped: false, text: '', problems: [], asked: 0 };

function setUp(at: string) {
  const store = new RhythmStore(':memory:');
  const state = { now: new Date(at), busy: false, connected: true, rounds: 0, result: { ...calm }, questions: 0, overdue: 0, work: async () => {} };
  const told: { text: string; items?: string[] | undefined }[] = [];
  const workbench = {
    round: async () => { state.rounds++; await state.work(); return state.result; },
    overview: () => ({ open: { questions: state.questions, receipts: 0, transactions: 0 }, missing: [] }),
    reports: () => ({ invoices: Array.from({ length: state.overdue }, () => ({ daysOverdue: 3, openCents: 11900 })) }),
    log: () => [],
  } as unknown as ReturnType<RhythmTools['workbench']>;
  const make = () => new Rhythm({ store, chat: { tell: (m) => { told.push(m); } }, live: { get busy() { return state.busy; } }, everyMs: 3_600_000, now: () => state.now, workbench: () => (state.connected ? workbench : undefined) });
  return { state, told, store, make, rhythm: make(), later: (minutes: number) => { state.now = new Date(state.now.getTime() + minutes * 60_000); } };
}

test('Takt: stündlich, nie während einer Aufgabe oder ohne Verbindung, und nach einem Neustart nicht sofort wieder', async () => {
  const { state, rhythm, make, later } = setUp('2026-12-24T10:00:00Z');
  state.connected = false;
  await rhythm.tick();
  state.connected = true; state.busy = true;
  await rhythm.tick();
  assert.equal(state.rounds, 0);
  state.busy = false;
  await rhythm.tick();
  await rhythm.tick();
  later(59);
  await make().tick();
  assert.equal(state.rounds, 1);
  later(1);
  await make().tick();
  assert.equal(state.rounds, 2);
  later(60 * 24 * 3);
  await rhythm.tick();
  await rhythm.tick();
  assert.equal(state.rounds, 3, 'Versäumtes holt er einmal nach, nicht für jede Stunde');
  later(-60 * 24);
  await rhythm.tick();
  assert.equal(state.rounds, 4, 'eine zurückgestellte Uhr hält ihn nicht an');
});

test('Takt: Runden überholen sich nicht', async () => {
  const { state, rhythm, later } = setUp('2026-12-24T10:00:00Z');
  let finish = () => {};
  state.work = () => new Promise<void>((resolve) => { finish = resolve; });
  const first = rhythm.tick();
  later(120);
  await rhythm.tick();
  assert.equal(state.rounds, 1);
  finish();
  await first;
});

test('Kurzmeldung: einmal am Tag, nicht vor sechs, und nichts Neues heißt Schweigen', async () => {
  const { state, told, rhythm, later } = setUp('2026-12-23T23:30:00Z');
  state.questions = 2; state.overdue = 1;
  await rhythm.tick();
  assert.equal(told.length, 0, 'halb eins nachts');
  later(6 * 60);
  await rhythm.tick();
  assert.equal(told.length, 1);
  assert.deepEqual(told[0]!.items, ['2 Rückfragen warten auf deine Antwort.', '1 Rechnung ist überfällig, zusammen 119,00 €.']);
  later(120);
  await rhythm.tick();
  later(24 * 60);
  await rhythm.tick();
  assert.equal(told.length, 1, 'am nächsten Tag steht noch dasselbe da');
  state.questions = 0; state.overdue = 0;
  later(24 * 60);
  await rhythm.tick();
  assert.equal(told.length, 1, 'alles erledigt');
});

test('Takt: neue Rückfragen meldet er gleich, dasselbe Problem nur einmal, einen Stopp gar nicht', async () => {
  const { state, told, rhythm, later } = setUp('2026-12-24T10:00:00Z');
  await rhythm.tick();
  const round = async (result: Partial<typeof calm>) => { state.result = { ...calm, ...result }; later(60); await rhythm.tick(); return told.splice(0).map((m) => m.text); };
  assert.deepEqual(await round({ asked: 1 }), ['Beim Nachsehen ist eine Rückfrage dazugekommen.']);
  assert.equal((await round({ ok: false, text: 'Kein Netz.' })).length, 1);
  assert.deepEqual(await round({ ok: false, text: 'Kein Netz.' }), []);
  assert.deepEqual(await round({}), []);
  assert.equal((await round({ ok: false, text: 'Kein Netz.' })).length, 1, 'nach einer guten Runde ist es wieder neu');
  assert.deepEqual(await round({ stopped: true, asked: 1 }), []);
});

test('Kurzmeldung: Einzahl und Mehrzahl', () => {
  assert.deepEqual(morningLines({ booked: 1, questions: 0, receipts: 3, overdue: { count: 0, text: '' }, missing: ['Die Miete fehlt.'] }), ['1 Beleg habe ich seit der letzten Meldung gebucht.', '3 Belege sind noch nicht gebucht.', 'Die Miete fehlt.']);
  assert.deepEqual(morningLines({ booked: 0, questions: 0, receipts: 0, overdue: { count: 0, text: '' }, missing: [] }), []);
});
