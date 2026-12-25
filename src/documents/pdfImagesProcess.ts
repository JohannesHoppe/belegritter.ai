/** Läuft als eigener Prozess ohne Rechte, siehe pdfText.ts. Liest ein PDF von der Standardeingabe und schreibt das größte Bild jeder Seite als JSON. */
import { buffer } from 'node:stream/consumers';
import { getDocument, ImageKind, OPS, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { rotate } from './ocr/image.ts';
import { maxPixels } from './limits.ts';

const maxPages = 20;

const document = await getDocument({
  data: new Uint8Array(await buffer(process.stdin)), verbosity: VerbosityLevel.ERRORS, disableFontFace: true, useSystemFonts: false,
  useWasm: false, isOffscreenCanvasSupported: false, isImageDecoderSupported: false, maxImageSize: maxPixels,
}).promise;
if (document.numPages > maxPages) throw new Error(`Das PDF hat mehr als ${maxPages} Seiten.`);

const pages: { width: number; height: number; rgb: string }[] = [];
for (let n = 1; n <= document.numPages; n++) {
  const page = await document.getPage(n);
  const { fnArray, argsArray } = await page.getOperatorList();
  const images = new Map<string, number>();
  fnArray.forEach((fn, i) => { if (fn === OPS.paintImageXObject) images.set(argsArray[i][0], argsArray[i][1] * argsArray[i][2]); });
  const [largest, ...others] = [...images].sort((a, b) => b[1] - a[1]);
  // Manche Scanner zerlegen die Seite in Streifen. Nur einen davon zu lesen wäre schlimmer als nichts.
  if (!largest || others.reduce((sum, [, size]) => sum + size, 0) > largest[1] / 4) throw new Error(`Seite ${n} ist kein einzelnes Bild.`);
  const store = largest[0].startsWith('g_') ? page.commonObjs : page.objs;
  const { width, height, kind, data } = await new Promise<{ width: number; height: number; kind: number; data: Uint8Array }>((resolve) => store.get(largest[0], resolve));
  const { rgb, ...size } = rotate({ width, height, rgb: toRgb(width, height, kind, data) }, page.rotate);
  pages.push({ ...size, rgb: Buffer.from(rgb).toString('base64') });
  page.cleanup();
}
process.stdout.write(JSON.stringify(pages), () => process.exit(0));

function toRgb(width: number, height: number, kind: number, data: Uint8Array): Uint8Array {
  if (kind === ImageKind.RGB_24BPP) return data.slice(0, width * height * 3);
  const rgb = new Uint8Array(width * height * 3);
  const rowBytes = (width + 7) >> 3;
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) {
      if (kind === ImageKind.RGBA_32BPP) rgb[i * 3 + c] = data[i * 4 + c]!;
      else {
        const x = i % width;
        rgb[i * 3 + c] = (data[((i - x) / width) * rowBytes + (x >> 3)]! >> (7 - (x & 7))) & 1 ? 255 : 0;
      }
    }
  }
  return rgb;
}
