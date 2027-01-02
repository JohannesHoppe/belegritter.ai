import assert from 'node:assert/strict';
import { test } from 'node:test';
import { share } from '../scripts/share.ts';

const tasks = Array.from({ length: 23 }, (_, i) => ({ name: `test/${i}.test.ts`, file: `test/${i}.test.ts`, filter: [], browser: i % 3 === 0 }));
const seconds = Object.fromEntries(tasks.slice(0, 15).map((t, i) => [t.name, (i * 7) % 40]));

test('auf mehrere Rechner verteilt läuft jeder Test genau einmal', () => {
  for (const count of [1, 2, 3, 4, 30]) {
    const names = Array.from({ length: count }, (_, i) => share(tasks, seconds, i + 1, count)).flat().map((t) => t.name);
    assert.deepEqual(names.sort(), tasks.map((t) => t.name).sort(), `${count} Teile`);
  }
});

test('in welcher Reihenfolge ein Rechner die Dateien findet, ändert die Aufteilung nicht', () => {
  const names = (found: typeof tasks) => share(found, seconds, 2, 3).map((t) => t.name);
  assert.deepEqual(names(tasks.toReversed()), names(tasks));
});

test('einen Teil, den es nicht gibt, lehnt er ab, statt nichts zu prüfen', () => {
  for (const [part, of] of [[0, 3], [4, 3], [NaN, 3], [1, NaN], [1.5, 3]] as const) assert.throws(() => share(tasks, seconds, part, of), /--teil/);
});
