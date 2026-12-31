import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Nudge } from '../src/core/nudges.ts';
import { dayOf } from '../src/core/day.ts';
import { morningLines } from '../src/core/morning.ts';
import { Busy } from '../src/server/live.ts';
import { Rhythm, type RhythmTools } from '../src/server/rhythm.ts';
import type { Workbench } from '../src/server/workbench.ts';
import { RhythmStore } from '../src/storage/rhythmStore.ts';

const calm: Awaited<ReturnType<Workbench['round']>> = { ok: true, stopped: false, text: '', problems: [], asked: 0 };

function setUp(at: string) {
  const store = new RhythmStore(':memory:');
  const state = { now: new Date(at), busy: false, connected: true, rounds: 0, followedUp: 0, result: { ...calm }, questions: 0, overdue: 0, daysOverdue: 3, stage: 'work', suggested: [] as Nudge[][], hints: [] as string[], pitfalls: [] as { key: string; topic: string; text: string }[], refuses: false, transactions: [] as { confirm?: 'link'; missing?: true }[], log: [] as { at: string; by: string; outcome: string; receipt?: true }[], work: async () => {} };
  const told: { text: string; items?: string[] | undefined; show?: { id: string; label: string }[] | undefined }[] = [];
  const workbench = {
    get stage() { return state.stage; }, sources: () => [], pitfalls: async () => state.pitfalls,
    round: async () => { state.rounds++; await state.work(); return state.result; },
    overview: () => ({ open: { questions: state.questions, receipts: 0, transactions: 0, left: 0 }, missing: [], late: { rows: [] }, paidTwice: [] }),
    transactions: () => state.transactions,
    questions: () => [{ id: 1, receipt: 'b1', supplier: 'Drahtwerk Klinke' }, { id: 2, receipt: 'b2', supplier: 'Turmfunk', grossCents: 3990 }],
    missingTaxReceipts: () => [],
    reports: () => ({ invoices: Array.from({ length: state.overdue }, (_, i) => ({ id: `r${i}`, reminder: 'possible', daysOverdue: state.daysOverdue, openCents: 11900 + i })) }),
    log: () => state.log,
  } as unknown as ReturnType<RhythmTools['workbench']>;
  const make = () => new Rhythm({ store, chat: { tell: (m) => { told.push(m); }, greet: (m) => { told.push(m); }, followUp: () => { state.followedUp++; }, hint: (h) => { state.hints.push(h.key); store.hint(h.key, dayOf(state.now)); }, suggest: (open, done) => { state.suggested.push(open); done(open[0]!.key, !state.refuses); } }, live: { get busy() { return state.busy; } }, everyMs: 3_600_000, now: () => state.now, workbench: () => (state.connected ? workbench : undefined) });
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

test('Takt: Scheitert eine Runde, erfährt es der Nutzer einmal, und die Ausgabe nennt keine Angaben aus Belegen', async (t) => {
  const { state, told, store, rhythm, later } = setUp('2026-12-24T10:00:00Z');
  const printed = t.mock.method(console, 'error', () => {});
  state.work = async () => { throw new Error('Rechnung von Rabenpost ist unlesbar.'); };
  for (let i = 0; i < 2; i++) { await rhythm.tick(); later(60); }
  assert.deepEqual([told.length, printed.mock.callCount()], [1, 0]);
  assert.match(told[0]!.text, /es ging nicht: Rechnung von Rabenpost/);
  state.work = async () => { throw new Busy(); };
  await rhythm.tick();
  assert.equal(told.length, 1, 'kam ihm der Nutzer zuvor, ist das kein Fehler');
  later(60);
  // Bei voller Festplatte scheitert auch das Melden. Dann läuft der Takt trotzdem weiter.
  state.work = async () => { throw new Error('Rechnung von Turmfunk, database or disk is full'); };
  const silent = new Rhythm({ store, chat: { hint: () => {}, suggest: () => {}, followUp: () => {}, greet: () => {}, tell: () => { throw new Error('database or disk is full'); } }, live: { busy: false }, everyMs: 1, now: () => state.now, workbench: () => ({ round: () => state.work() }) as never });
  await silent.tick();
  assert.deepEqual(printed.mock.calls.map((c) => c.arguments), [['Die Runde ist gescheitert (Error).']]);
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
  assert.match((await round({ signedOut: true })).join(), /nicht angemeldet/);
});

test('Takt: Was in der Runde nicht ging, meldet er, auch wenn sie sonst durchlief', async () => {
  const { state, told, rhythm } = setUp('2026-12-24T10:00:00Z');
  state.result = { ...calm, asked: 2, problems: ['Unklar, ob verknüpft.'] };
  await rhythm.tick();
  assert.deepEqual(told.map((m) => m.items ?? m.text), [['Unklar, ob verknüpft.'], 'Beim Nachsehen sind 2 Rückfragen dazugekommen.']);
  assert.deepEqual(told[1]?.show?.map((s) => [s.id, s.label]), [['b1', 'Drahtwerk Klinke'], ['b2', 'Turmfunk, 39,90 €']], 'die Belege dazu lassen sich gleich ansehen');
});

test('Kurzmeldung: was er allein gebucht hat, ist jeden Tag neu, auch bei gleichem Wortlaut', async () => {
  const { state, told, rhythm, later } = setUp('2026-12-24T10:00:00Z');
  for (const hours of [0, 24]) {
    later(hours * 60);
    state.log.push({ at: new Date(state.now.getTime() - 60_000).toISOString(), by: 'rule', outcome: 'done', receipt: true });
    await rhythm.tick();
  }
  assert.deepEqual(told.map((m) => m.items), [1, 2].map(() => ['1 Beleg habe ich seit der letzten Meldung gebucht.']));
});

test('Takt: Lässt sich nichts speichern, bleibt er nicht für immer stehen', async () => {
  const { state, store, rhythm } = setUp('2026-12-24T10:00:00Z');
  const begin = store.beginRound.bind(store);
  store.beginRound = () => { throw new Error('Die Platte ist voll.'); };
  await rhythm.tick();
  store.beginRound = begin;
  await rhythm.tick();
  assert.equal(state.rounds, 1);
});

test('Kurzmeldung: Einzahl und Mehrzahl', () => {
  assert.deepEqual(morningLines({ booked: 1, payments: 2, questions: 0, receipts: 3, toConfirm: 1, withoutReceipt: 1, overdue: { count: 0, text: '' }, missing: ['Die Miete fehlt.'] }), ['1 Beleg habe ich seit der letzten Meldung gebucht.', '2 Zahlungen habe ich seitdem zugeordnet.', '3 Belege sind noch nicht gebucht.', '1 Zahlung wartet nur noch auf dein Ja.', 'Zu 1 Abbuchung fehlt ein Beleg.', 'Die Miete fehlt.']);
  assert.deepEqual(morningLines({ booked: 0, payments: 0, questions: 0, receipts: 0, toConfirm: 0, withoutReceipt: 0, overdue: { count: 0, text: '' }, missing: [] }), []);
});

test('die Kurzmeldung zählt, was bei den Umsätzen auf den Nutzer wartet', async () => {
  const { rhythm, state, told } = setUp('2026-12-24T08:00:00Z');
  state.transactions = [{ confirm: 'link' }, { confirm: 'link' }, { missing: true }, {}];
  await rhythm.tick();
  assert.deepEqual(told[0]?.items, ['2 Zahlungen warten nur noch auf dein Ja.', 'Zu 1 Abbuchung fehlt ein Beleg.']);
});

test('Takt: Wiedervorlagen kommen auch zwischen zwei Runden, aber nicht nachts und nicht, während etwas läuft', async () => {
  const { state, rhythm } = setUp('2026-12-24T03:00:00Z');
  await rhythm.tick();
  assert.equal(state.followedUp, 0);
  state.now = new Date('2026-12-24T07:00:00Z'); state.busy = true;
  await rhythm.tick();
  assert.equal(state.followedUp, 0);
  state.busy = false;
  await rhythm.tick(); await rhythm.tick();
  assert.deepEqual([state.followedUp, state.rounds], [2, 2]);
});

test('Takt: höchstens eine eigene Frage am Tag, jede nur einmal, und bei Nur ansehen keine', async () => {
  const { state, rhythm, make, later } = setUp('2026-12-24T10:00:00Z');
  Object.assign(state, { overdue: 3, daysOverdue: 9, stage: 'read' });
  const asked = () => state.suggested.map((s) => s.map((n) => n.key));
  await rhythm.tick();
  assert.deepEqual(asked(), []);
  state.stage = 'work';
  later(60); await rhythm.tick();
  later(60); await make().tick();
  assert.deepEqual(asked(), [['overdue:r2', 'overdue:r1', 'overdue:r0']], 'auch nach einem Neustart nicht noch einmal');
  // Was sich in Lexware schon erledigt hat, verbraucht die Frage des Tages nicht.
  state.refuses = true;
  later(24 * 60); await rhythm.tick();
  later(60); await rhythm.tick();
  later(60); await rhythm.tick();
  assert.deepEqual(asked().slice(1), [['overdue:r1', 'overdue:r0'], ['overdue:r0']]);
});

test('Takt: ein Hinweis am Tag, jeder nur einmal, auch neben einer Frage nach einer Rechnung', async () => {
  const { state, store, rhythm, later } = setUp('2026-12-24T10:00:00Z');
  state.pitfalls = [{ key: 'steuer:2026', topic: 'steuer_ruecklage', text: 'a' }, { key: 'gewerbe:2026', topic: 'gewerbesteuer', text: 'b' }];
  state.overdue = 1; state.daysOverdue = 12;
  await rhythm.tick();
  later(61);
  await rhythm.tick();
  assert.deepEqual([state.hints, state.suggested.length], [['steuer:2026'], 1]);
  assert.equal(store.nudgedOn('2026-12-24'), true);
  for (let i = 0; i < 2; i++) { later(60 * 24); await rhythm.tick(); }
  assert.deepEqual(state.hints, ['steuer:2026', 'gewerbe:2026']);
});

test('Kurzmeldung: was während der Runde gebucht wurde, zählt am nächsten Tag nicht noch einmal', async () => {
  const { state, told, rhythm, later } = setUp('2026-12-24T10:00:00Z');
  state.work = async () => { later(1); state.log.push({ at: state.now.toISOString(), by: 'rule', outcome: 'done', receipt: true }); later(1); };
  await rhythm.tick();
  assert.equal(told.length, 1);
  state.work = async () => {};
  later(24 * 60);
  await rhythm.tick();
  assert.equal(told.length, 1);
});
