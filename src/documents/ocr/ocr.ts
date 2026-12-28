import { fileURLToPath } from 'node:url';
import type { Recognized } from '../lines.ts';
import { runSandboxed } from '../sandbox.ts';
import type { Image } from './image.ts';
import { maxPixels } from '../limits.ts';

export const ocrReadable = (modelDirectory: string) =>
  [...['.', '../../../node_modules/onnxruntime-web/', '../../../node_modules/onnxruntime-common/', '../../../package.json'].map((path) => fileURLToPath(new URL(path, import.meta.url))), modelDirectory];


/** `confidence` sagt, wie sicher sich das Modell bei der Zeile ist, von 0 bis 1. */
export type OcrLine = Recognized & { confidence: number };

/** Liest den Text eines Bildes in einem abgeschotteten Prozess auf diesem Rechner. Rechnet mit einem Kern, weil mehrere Kerne in Node.js Rechte brauchen, die die Abschottung aufweichen. */
export async function readImage({ width, height, rgb }: Image, modelDirectory: string, { timeoutMs = 120_000, signal }: { timeoutMs?: number; signal?: AbortSignal | undefined } = {}): Promise<OcrLine[]> {
  if (width * height > maxPixels) throw new Error('Das Bild hat mehr als 40 Megapixel.');
  const size = Buffer.alloc(8);
  size.writeUInt32LE(width, 0);
  size.writeUInt32LE(height, 4);
  return runSandboxed(new URL('./ocrProcess.ts', import.meta.url), Buffer.concat([size, rgb]), {
    readable: ocrReadable(modelDirectory), args: [modelDirectory], timeoutMs, signal, tooLong: 'Das Lesen des Bildes dauerte zu lange.', failed: 'Das Bild ließ sich nicht lesen.',
  });
}
