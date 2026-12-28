import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** Wohin das Quadrat von (0, 0) bis (1, 1) auf der Seite kommt. Ursprung unten links. */
export type Matrix = [number, number, number, number, number, number];
/** Ein Bild auf der Seite. Eine Maske malt nur mit einer Farbe, durch die Lücken scheint, was darunter liegt. */
export interface Layer { source: unknown; mask: boolean; width: number; height: number; matrix: Matrix; color: [number, number, number] }
/** `glyphs`: Bildpunkte kleiner Bilder, die ein Programm zu vielen aneinandergereiht hat. */
export interface PageLayers { layers: Layer[]; glyphs: number }

export const multiply = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const start: Matrix = [1, 0, 0, 1, 0, 0];
const isMatrix = (value: unknown): value is Matrix => (Array.isArray(value) || ArrayBuffer.isView(value)) && (value as unknown as number[]).length === 6;
const black: [number, number, number] = [0, 0, 0];

/** Folgt den Zeichenbefehlen einer Seite und nennt jedes Bild mit seiner Lage, das unterste zuerst. */
export function layersOf({ fnArray, argsArray }: { fnArray: number[]; argsArray: unknown[] }): PageLayers {
  const layers: Layer[] = [], kept: { matrix: Matrix; color: [number, number, number] }[] = [];
  let matrix = start, color = black, glyphs = 0;
  fnArray.forEach((fn, i) => {
    const args = argsArray[i] as unknown[] | null, [first] = args ?? [];
    if (fn === OPS.save || fn === OPS.paintFormXObjectBegin) kept.push({ matrix, color });
    if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) ({ matrix, color } = kept.pop() ?? { matrix, color });
    if (fn === OPS.transform && isMatrix(args)) matrix = multiply(matrix, args);
    if (fn === OPS.paintFormXObjectBegin && isMatrix(first)) matrix = multiply(matrix, first);
    if (fn === OPS.setFillRGBColor) color = colorOf(args);
    if (fn === OPS.paintImageXObject) layers.push({ source: first, mask: false, width: Number(args![1]), height: Number(args![2]), matrix, color });
    if (fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject) {
      const image = first as { data?: unknown; width: number; height: number };
      layers.push({ source: typeof image.data === 'string' ? image.data : image, mask: fn === OPS.paintImageMaskXObject, width: image.width, height: image.height, matrix, color });
    }
    if (fn === OPS.paintImageMaskXObjectGroup || fn === OPS.paintImageMaskXObjectRepeat) for (const g of [first].flat() as { width?: number; height?: number }[]) glyphs += (g.width ?? 0) * (g.height ?? 0) * (fn === OPS.paintImageMaskXObjectRepeat ? (args!.at(-1) as ArrayLike<number>).length / 2 : 1);
  });
  return { layers, glyphs };
}

function colorOf(args: unknown[] | null): [number, number, number] {
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(String(args?.[0]));
  return hex ? [parseInt(hex[1]!, 16), parseInt(hex[2]!, 16), parseInt(hex[3]!, 16)] : black;
}

/** Fläche des Bildes auf der Seite. */
export const areaOf = ({ matrix: [a, b, c, d] }: Layer) => Math.abs(a * d - b * c);

/** Ob zwei Bilder übereinander liegen, bis auf einen schmalen Rand. */
export function sameSpot(one: Layer, other: Layer): boolean {
  const box = ({ matrix: [a, b, c, d, e, f] }: Layer) => [e + Math.min(0, a) + Math.min(0, c), f + Math.min(0, b) + Math.min(0, d), e + Math.max(0, a) + Math.max(0, c), f + Math.max(0, b) + Math.max(0, d)];
  const [p, q] = [box(one), box(other)], margin = 0.05 * Math.max(p[2]! - p[0]!, p[3]! - p[1]!);
  return p.every((v, i) => Math.abs(v - q[i]!) <= margin);
}
