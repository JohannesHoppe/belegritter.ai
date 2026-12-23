/** Läuft als eigener Prozess ohne Rechte, siehe ocr.ts. Liest Bildpunkte von der Standardeingabe und schreibt die Textzeilen als JSON. */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import * as ort from 'onnxruntime-web';
import type { Recognized } from '../lines.ts';
import { decodeLine, readCharacters } from './characters.ts';
import { cut, findBoxes, wholeImage, type Image } from './image.ts';
import { models, type ModelFile } from './models.ts';

const directory = process.argv[2]!;
ort.env.wasm.numThreads = 1;

async function load({ file, sha256 }: ModelFile): Promise<Buffer> {
  const bytes = await readFile(join(directory, file));
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`${file} hat nicht den geprüften Stand.`);
  return bytes;
}

const input = await buffer(process.stdin);
const image: Image = { width: input.readUInt32LE(0), height: input.readUInt32LE(4), rgb: input.subarray(8) };
if (image.rgb.length !== image.width * image.height * 3) throw new Error('Das Bild ist unvollständig.');

/** Bildpunkte als Farbebenen in der Reihenfolge Blau, Grün, Rot, wie die Modelle sie gelernt haben. */
function planes(pixels: Float32Array, width: number, height: number, mean: number[], deviation: number[]): ort.Tensor {
  const data = new Float32Array(pixels.length);
  const size = width * height;
  for (let c = 0; c < 3; c++) for (let i = 0; i < size; i++) data[c * size + i] = (pixels[i * 3 + 2 - c]! / 255 - mean[c]!) / deviation[c]!;
  return new ort.Tensor('float32', data, [1, 3, height, width]);
}

const characters = readCharacters((await load(models.characters)).toString('utf8'));
const detection = await ort.InferenceSession.create(await load(models.detection), { executionProviders: ['wasm'] });

const longest = 1280;
const scale = Math.min(1, longest / Math.max(image.width, image.height));
const to32 = (n: number) => Math.max(32, Math.round((n * scale) / 32) * 32);
const [w, h] = [to32(image.width), to32(image.height)];
const found = await detection.run({ [detection.inputNames[0]!]: planes(cut(image, wholeImage(image), w, h), w, h, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]) });
const map = found[detection.outputNames[0]!]!;
const boxes = findBoxes(map.data as Float32Array, w, h);
await detection.release();

const recognition = await ort.InferenceSession.create(await load(models.recognition), { executionProviders: ['wasm'] });
const lines: (Recognized & { confidence: number })[] = [];
for (const box of boxes) {
  const quad = box.map((p) => ({ x: (p.x * image.width) / w, y: (p.y * image.height) / h })) as typeof box;
  const [a, b, , d] = quad;
  const [long, high] = [Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(d.x - a.x, d.y - a.y)];
  const width = Math.min(3200, Math.max(48, Math.ceil((long * 48) / high)));
  const result = await recognition.run({ [recognition.inputNames[0]!]: planes(cut(image, quad, width, 48), width, 48, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]) });
  const scores = result[recognition.outputNames[0]!]!;
  const [, steps, classes] = scores.dims as [number, number, number];
  if (classes !== characters.length + 2) throw new Error('Zeichenliste und Modell passen nicht zusammen.');
  const { text, confidence } = decodeLine(scores.data as Float32Array, steps, classes, characters);
  // Der Ursprung wandert nach unten links, wie in PDFs. Der Rand um die Zeile zählt nicht zur Schrifthöhe.
  if (text.trim() !== '') lines.push({ text: text.trim(), confidence, x: a.x, y: image.height - a.y, x2: b.x, y2: image.height - b.y, height: high * 0.6 });
}
process.stdout.write(JSON.stringify(lines), () => process.exit(0));
