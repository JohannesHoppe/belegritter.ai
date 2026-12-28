/** Läuft als eigener Prozess, damit das Rechnen die Anwendung nicht aufhält und der Speicher danach wieder frei ist. Empfängt Ton und antwortet mit Text. */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web';
import type { ModelFile } from '../documents/ocr/models.ts';
import { speechModels } from './models.ts';
import { features, pieces, pitches, withProductName } from './sound.ts';

const directory = process.argv[2]!;
ort.env.wasm.numThreads = Math.max(1, Math.min(4, availableParallelism() - 1));

async function load({ file, sha256 }: ModelFile): Promise<Buffer> {
  const bytes = await readFile(join(directory, file));
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`${file} hat nicht den geprüften Stand.`);
  return bytes;
}
const open = async (model: ModelFile, weights: ModelFile) =>
  ort.InferenceSession.create(await load(model), { executionProviders: ['wasm'], externalData: [{ path: weights.file, data: await load(weights) }] });

interface Tokens { model: { vocab: Record<string, number> }; added_tokens: { id: number; special: boolean }[] }

async function start(): Promise<(sound: Float32Array) => Promise<string>> {
  const { model, added_tokens } = JSON.parse((await load(speechModels.tokens)).toString('utf8')) as Tokens;
  const words = new Map(Object.entries(model.vocab).map(([word, id]) => [id, word]));
  for (const { id, special } of added_tokens) if (special) words.delete(id);
  const encoder = await open(speechModels.encoder, speechModels.encoderData), decoder = await open(speechModels.decoder, speechModels.decoderData);
  const memory = decoder.inputNames.filter((name) => name.startsWith('past'));
  // Anfang, mit Satzzeichen, ohne „äh“, auf Deutsch.
  const beginning = ['▁', '<|startofcontext|>', '<|startoftranscript|>', '<|pnc|>', '<|clean|>', '<|de|>'].map((word) => model.vocab[word]!), ending = model.vocab['<|endoftext|>']!;

  const transcribe = async (sound: Float32Array): Promise<string> => {
    const { frames, data } = features(sound);
    const heard = (await encoder.run({ input_features: new ort.Tensor('float32', data, [1, frames, pitches]) }, ['last_hidden_state'])).last_hidden_state!;
    let past: Record<string, ort.Tensor> = Object.fromEntries(memory.map((name) => [name, new ort.Tensor('float32', new Float32Array(0), [1, name.includes('encoder') ? 8 : 4, 0, 128])]));
    let next = beginning;
    const bytes: number[] = [];
    // Mehr als zwölf Wortteile je Sekunde spricht niemand. Ohne Grenze liefe ein Modell, das sich wiederholt, endlos.
    for (let left = 20 + Math.ceil(frames / 8); left > 0; left--) {
      const result = await decoder.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(next, BigInt), [1, next.length]), encoder_hidden_states: heard, ...past });
      const { data: scores, dims } = result.logits as ort.TypedTensor<'float32'>, last = scores.subarray((dims[1]! - 1) * dims[2]!);
      let best = 0;
      for (let i = 1; i < last.length; i++) if (last[i]! > last[best]!) best = i;
      if (best === ending) break;
      const first = next === beginning, before = past;
      past = Object.fromEntries(memory.map((name) => [name, name.includes('encoder') && !first ? before[name]! : result[name.replace('past_key_values', 'present')]!]));
      const word = words.get(best) ?? '', byte = /^<0x(..)>$/.exec(word)?.[1];
      bytes.push(...(byte ? [Number.parseInt(byte, 16)] : Buffer.from(word.replaceAll('▁', ' '))));
      next = [best];
    }
    return Buffer.from(bytes).toString('utf8').trim();
  };
  return async (sound) => {
    const texts: string[] = [];
    for (const piece of pieces(sound)) texts.push(await transcribe(piece));
    return withProductName(texts.filter(Boolean).join(' '));
  };
}

const ready = start();
// Jede Aufnahme wartet auf diese Zusage und meldet den Fehler dann selbst.
ready.catch(() => {});
process.on('message', ({ id, sound }: { id: number; sound: Int16Array }) => {
  void ready.then((listen) => listen(Float32Array.from(sound, (value) => value / 32768))
    .then((text) => process.send!({ id, text }), () => process.send!({ id, failed: true })), () => process.send!({ id, notStarted: true }));
});
