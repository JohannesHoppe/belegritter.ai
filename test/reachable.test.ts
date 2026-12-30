import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Reachable } from '../desktop/reachable.ts';

function machine() {
  const state = { awake: 0, battery: false, shown: 0, starts: [] as boolean[] };
  return { state, reachable: new Reachable({ stayAwake: () => { state.awake++; return () => { state.awake--; }; }, onBattery: () => state.battery, startWithComputer: (on) => { state.starts.push(on); }, showRunning: () => { state.shown++; return () => { state.shown--; }; } }) };
}

test('ohne Handy bleibt alles, wie es ist', () => {
  const { state, reachable } = machine();
  reachable.found(0); reachable.now(0);
  assert.deepEqual([reachable.needed, state.awake, state.starts], [false, 0, []]);
});

test('mit dem ersten Handy erreichbar, mit dem letzten nicht mehr', () => {
  const { state, reachable } = machine();
  reachable.now(1); reachable.now(2);
  assert.deepEqual([reachable.needed, state.awake, state.shown, state.starts], [true, 1, 1, [true]]);
  reachable.now(1);
  assert.equal(state.awake, 1);
  reachable.now(0);
  assert.deepEqual([reachable.needed, state.awake, state.shown, state.starts], [false, 0, 0, [true, false]]);
});

test('beim nächsten Start gilt es weiter, ohne den Autostart neu zu setzen', () => {
  const { state, reachable } = machine();
  reachable.found(1);
  assert.deepEqual([reachable.needed, state.awake, state.starts], [true, 1, []]);
});

test('im Akkubetrieb darf der Rechner schlafen', () => {
  const { state, reachable } = machine();
  reachable.now(1);
  state.battery = true; reachable.power();
  assert.deepEqual([reachable.needed, state.awake, state.shown], [true, 0, 1]);
  state.battery = false; reachable.power(); reachable.power();
  assert.equal(state.awake, 1);
});
