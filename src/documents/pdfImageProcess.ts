/** Läuft als eigener Prozess ohne Rechte, siehe pdfText.ts. Liest ein PDF von der Standardeingabe und schreibt das Bild der genannten Seite als JSON. */
import { buffer } from 'node:stream/consumers';
import { getDocument, ImageKind, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { rotate } from './ocr/image.ts';
import { maxPixels } from './limits.ts';
import { layersOf, sameSpot, type Layer } from './pageLayers.ts';
import { decoders } from './pdfDecoders.ts';

interface Pixels { width: number; height: number; kind?: number; data: Uint8Array }

const n = Number(process.argv[2]);
const document = await getDocument({
  data: new Uint8Array(await buffer(process.stdin)), verbosity: VerbosityLevel.ERRORS, disableFontFace: true, useSystemFonts: false,
  ...decoders, isOffscreenCanvasSupported: false, isImageDecoderSupported: false, maxImageSize: maxPixels,
}).promise;
const page = await document.getPage(n);
const { layers, glyphs } = layersOf(await page.getOperatorList());
const size = ({ width, height }: { width: number; height: number }) => width * height;
const largest = layers.toSorted((a, b) => size(b) - size(a))[0];
const stack = layers.filter((l) => largest && sameSpot(largest, l)), others = layers.filter((l) => !stack.includes(l));
// Manche Scanner zerlegen die Seite in Streifen. Nur einen davon zu lesen wäre schlimmer als nichts.
if (!largest || others.reduce((sum, l) => sum + size(l), glyphs) > size(largest) / 4) throw new Error(`Seite ${n} ist kein einzelnes Bild.`);

const { width, height } = largest, [a, b, c, d] = largest.matrix;
let rgb = new Uint8Array(size(largest) * 3).fill(255);
for (const layer of stack) paint(layer, await pixelsOf(layer));
// Liegt das Bild gespiegelt auf der Seite, steht seine erste Zeile unten.
if (a * d - b * c < 0) rgb = flipped(rgb);
const turned = rotate({ width, height, rgb }, page.rotate - Math.round(Math.atan2(b, a) / (Math.PI / 2)) * 90);
process.stdout.write(JSON.stringify({ width: turned.width, height: turned.height, rgb: Buffer.from(turned.rgb).toString('base64') }), () => process.exit(0));

async function pixelsOf({ source }: Layer): Promise<Pixels> {
  if (typeof source !== 'string') return source as Pixels;
  const store = source.startsWith('g_') ? page.commonObjs : page.objs;
  const found = await new Promise<Pixels | null>((resolve) => store.get(source, resolve));
  if (!found) throw new Error(`Ein Bild auf Seite ${n} ließ sich nicht entpacken.`);
  return found;
}

/** Malt ein Bild auf die Fläche des größten. Meist decken sich beide genau, manchmal ist eines gröber oder gedreht. */
function paint(layer: Layer, { width: w, height: h, kind, data }: Pixels): void {
  const [p, q, r, s, t, u] = layer.matrix, det = p * s - q * r, [, , , , e, f] = largest!.matrix, rowBytes = (w + 7) >> 3;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sx = x, sy = y;
      if (layer !== largest) {
        const across = (x + 0.5) / width, up = 1 - (y + 0.5) / height, px = a * across + c * up + e - t, py = b * across + d * up + f - u;
        sx = Math.floor(((s * px - r * py) / det) * w);
        sy = Math.floor((1 - (p * py - q * px) / det) * h);
        if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
      }
      const from = sy * w + sx, to = (y * width + x) * 3, bit = layer.mask || kind === ImageKind.GRAYSCALE_1BPP ? (data[sy * rowBytes + (sx >> 3)]! >> (7 - (sx & 7))) & 1 : 0;
      // In einer Maske bedeutet eine Null: hier Farbe.
      if (layer.mask) { if (bit === 0) rgb.set(layer.color, to); }
      else if (kind === ImageKind.RGB_24BPP) { rgb[to] = data[from * 3]!; rgb[to + 1] = data[from * 3 + 1]!; rgb[to + 2] = data[from * 3 + 2]!; }
      else if (kind === ImageKind.RGBA_32BPP) { const alpha = data[from * 4 + 3]!; for (let i = 0; i < 3; i++) rgb[to + i] = Math.round((data[from * 4 + i]! * alpha + rgb[to + i]! * (255 - alpha)) / 255); }
      else rgb.fill(bit ? 255 : 0, to, to + 3);
    }
  }
}

function flipped(pixels: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(pixels.length), row = width * 3;
  for (let y = 0; y < height; y++) out.set(pixels.subarray(y * row, (y + 1) * row), (height - 1 - y) * row);
  return out;
}
