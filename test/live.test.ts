import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Busy, Live } from '../src/server/live.ts';
import { Stopped } from '../src/lexware/publicApi.ts';

/** Eine Aufgabe, die erst endet, wenn der Test es will. */
function held() {
  let free = () => {};
  const gate = new Promise<void>((resolve) => { free = resolve; });
  return { gate, free: () => { free(); } };
}
const tick = () => new Promise((r) => setImmediate(r));

test('Wer Geduld hat, kommt der Reihe nach dran, wer keine hat, wird abgewiesen', async () => {
  const live = new Live(), did: string[] = [], waited: string[] = [], one = held();
  const add = (name: string) => live.patiently(() => live.exclusive('answer', async () => { did.push(name); }), () => { waited.push(name); }, name);
  const first = live.exclusive('bookReceipts', () => one.gate), second = add('zweite'), third = add('dritte');
  await assert.rejects(live.exclusive('answer', async () => {}), Busy);
  assert.deepEqual([live.activity.works.map((w) => [w.title ?? w.job, w.state]), waited], [[['bookReceipts', 'running'], ['zweite', 'queued'], ['dritte', 'queued']], ['zweite', 'dritte']]);
  one.free();
  await Promise.all([first, second, third]);
  assert.deepEqual([did, live.busy, live.activity.works], [['zweite', 'dritte'], false, []]);
});

test('Niemand wartet auf sich selbst', async () => {
  const live = new Live();
  await assert.rejects(live.patiently(() => live.exclusive('answer', () => live.exclusive('answer', async () => {}))), Busy);
  assert.equal(live.busy, false);
});

test('Halt lässt Anstehendes stehen, Weiter setzt es fort, Verwerfen räumt es ab', async () => {
  for (const goOn of [true, false]) {
    const live = new Live(), one = held(), did: string[] = [];
    const first = live.exclusive('answer', () => one.gate);
    const second = live.patiently(() => live.exclusive('answer', async () => { did.push('zweite'); }));
    const ended = second.then(() => 'fertig', (error: unknown) => (error instanceof Stopped ? 'verworfen' : 'Fehler'));
    live.pause();
    one.free();
    await first; await tick();
    assert.deepEqual([did, live.paused, live.busy, live.activity.works.length], [[], true, true, 1]);
    await assert.rejects(live.exclusive('answer', async () => {}), /Drück auf Weiter/);
    if (goOn) live.resume(); else live.stop();
    assert.equal(await ended, goOn ? 'fertig' : 'verworfen');
    assert.deepEqual([did, live.busy, live.activity.works], [goOn ? ['zweite'] : [], false, []]);
  }
});

test('Ein Agent denkt neben einer Aufgabe, jeder Schritt gehört zu seiner, und angehalten wird nur er', async () => {
  const live = new Live(), one = held();
  const job = live.exclusive('bookReceipts', async () => { await live.step('api', 'Ich lese.', () => one.gate); });
  const agent = live.agent('Klärt die Hotelrechnung', 'Modell', (signal) => live.step('cloud', 'Ich denke nach.', () => new Promise<boolean>((resolve) => { signal.addEventListener('abort', () => { resolve(true); }); })));
  assert.deepEqual(live.activity.steps.map((s) => [s.text, s.work?.by, s.work?.title ?? s.work?.job]), [['Ich lese.', 'code', 'bookReceipts'], ['Ich denke nach.', 'agent', 'Klärt die Hotelrechnung']]);
  live.stop(live.activity.works.find((w) => w.by === 'agent')!.id);
  assert.deepEqual([await agent, live.stopping, live.activity.works.map((w) => w.by)], [true, false, ['code']]);
  one.free();
  await job;
});

test('Weiter wirkt auch, bevor der angefangene Schritt zu Ende ist, ein einzelner Abbruch bleibt einer', async () => {
  for (const [act, again] of [['weiter', true], ['abbrechen', false], ['erst abbrechen', false]] as const) {
    const live = new Live(), one = held();
    const job = live.exclusive('bookReceipts', async () => { await one.gate; const halted = live.stopping, again = await live.continued(); return { halted, again, after: live.stopping }; });
    const id = live.activity.works[0]!.id;
    if (act === 'erst abbrechen') live.stop(id);
    live.pause();
    if (act === 'abbrechen') live.stop(id);
    live.resume();
    one.free();
    // Der angefangene Schritt ist abgebrochen und muss das auch merken. Erst wenn die Aufgabe weitermacht, darf sie wieder arbeiten.
    assert.deepEqual(await job, { halted: true, again, after: !again }, act);
    assert.equal(live.busy, false);
  }
});

test('ob von etwas Angestelltem schon ein Teil lief, erfährt, wer es in Auftrag gab', async () => {
  const live = new Live();
  let begun = 0, release = () => {};
  const busy = live.exclusive('answer', () => new Promise<void>((done) => { release = done; }));
  const line = live.patiently(async () => { await live.exclusive('answer', async () => {}); await live.exclusive('answer', async () => {}); }, () => {}, 'zwei Teile', () => { begun++; });
  await new Promise(setImmediate);
  assert.equal(begun, 0);
  release();
  await Promise.all([busy, line]);
  assert.equal(begun, 2);
});

test('auch ein zweiter Stopp nach Weiter bricht ab, was gerade läuft', async () => {
  const live = new Live(), aborted: number[] = [];
  const wait = (nth: number) => new Promise<void>((resolve) => { live.signal!.addEventListener('abort', () => { aborted.push(nth); resolve(); }, { once: true }); });
  const job = live.exclusive('bookReceipts', async () => { await wait(1); assert.equal(await live.continued(), true); await wait(2); return live.continued(); });
  live.pause(); live.resume();
  for (let i = 0; i < 5; i++) await tick();
  live.stop();
  assert.deepEqual([await job, aborted], [false, [1, 2]]);
});

test('geht das Lexware-Fenster zu, während er auf eine Antwort wartet, endet das Warten', async () => {
  const live = new Live();
  const job = live.exclusive('bookReceipts', () => live.steadily(async () => { throw new Error('weg'); }, () => 'offline'));
  await tick();
  assert.equal(live.awaiting, true);
  live.stopRunning();
  await assert.rejects(job, Stopped);
});
