import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { hasSpeech, speechModels } from '../src/speech/models.ts';
import { features, pieces, pitches, sampleRate, withProductName } from '../src/speech/sound.ts';
import { Speech } from '../src/speech/speech.ts';

test('teilt lange Aufnahmen in einer Pause und lässt keinen Ton aus', () => {
  const sound = Float32Array.from({ length: 60 * sampleRate }, (_, i) => Math.sin(i / 5));
  sound.fill(0, 32 * sampleRate, 33 * sampleRate);
  const parts = pieces(sound);
  assert.equal(parts.length, 2);
  assert.ok(parts[0]!.length > 32 * sampleRate && parts[0]!.length < 33 * sampleRate, 'geschnitten wird in der Stille');
  assert.equal(parts[0]!.length + parts[1]!.length, sound.length);
  assert.deepEqual(pieces(new Float32Array(100)), [], 'ein Tippen aufs Mikrofon ist noch nichts Gesagtes');
});

test('ein Ton steht in seiner Tonhöhe, und jede Tonhöhe ist auf gleiche Lautstärke gebracht', () => {
  // Erst Stille, dann 1000 Hertz.
  const { frames, data } = features(Float32Array.from({ length: sampleRate }, (_, i) => (i < sampleRate / 2 ? 0 : Math.sin((2 * Math.PI * 1000 * i) / sampleRate))));
  assert.equal(frames, 101);
  const column = (p: number) => Array.from({ length: 100 }, (_, t) => data[t * pitches + p]!);
  const middle = column(42);
  assert.ok(middle[75]! > 0.9 && middle[25]! < -0.9);
  assert.ok(Math.abs(middle.reduce((a, b) => a + b, 0)) < 0.01);
});

test('schreibt den Namen der Buchhaltung richtig, andere Büroprogramme bleiben', () => {
  for (const heard of ['Lexwell Office', 'Lexer Office', 'Indexware Office', 'Sexwell Office', "Let's Wear Office"]) assert.equal(withProductName(`Hol das aus ${heard}.`), 'Hol das aus Lexware Office.', heard);
  assert.equal(withProductName('Die Rechnung von Microsoft Office und dem Home-Office'), 'Die Rechnung von Microsoft Office und dem Home-Office');
});

test('ohne Modell hört er nicht zu, und ein beschädigtes gilt danach als fehlend', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'sprache-')), speech = new Speech(directory);
  t.after(async () => { speech.close(); await rm(directory, { recursive: true, force: true }); });
  assert.deepEqual(speech.state, { state: 'missing' });
  await assert.rejects(speech.listen(new Int16Array(16_000)), /noch nicht geladen/);
  for (const { file } of Object.values(speechModels)) await writeFile(join(directory, file), 'kaputt');
  await assert.rejects(speech.listen(new Int16Array(16_000)), /beschädigt. Klick bitte noch einmal/);
  assert.deepEqual(speech.state, { state: 'missing' });
});

// Das Modell ist zu groß, um es bei jedem Lauf zu laden. Die Aufnahme bleibt deshalb ebenfalls außerhalb des Repos.
const models = process.env.BELEGRITTER_MODELLE, sample = process.env.BELEGRITTER_SPRACHPROBE;
test('versteht einen gesprochenen Satz', { skip: !models || !sample || !hasSpeech(models) || !existsSync(sample) }, async (t) => {
  const speech = new Speech(models!), wav = await readFile(sample!);
  t.after(() => { speech.close(); });
  const text = await speech.listen(new Int16Array(new Uint8Array(wav.subarray(44, wav.length - (wav.length % 2))).buffer));
  assert.match(text, /\p{L}{3,} \p{L}{2,}/u);
  if (process.env.BELEGRITTER_ANTWORTEN) console.log(text);
});
