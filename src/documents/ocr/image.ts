/** Bildpunkte in RGB, drei Bytes je Punkt, Ursprung oben links. */
export interface Image { width: number; height: number; rgb: Uint8Array }
export interface Point { x: number; y: number }
/** Ein möglicherweise schiefes Rechteck: oben links, oben rechts, unten rechts, unten links. */
export type Quad = [Point, Point, Point, Point];

/** Liest einen Punkt zwischen den Bildpunkten, außerhalb gilt der Rand. */
function sample(image: Image, x: number, y: number, channel: number): number {
  const cx = Math.min(Math.max(x, 0), image.width - 1);
  const cy = Math.min(Math.max(y, 0), image.height - 1);
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(x0 + 1, image.width - 1);
  const y1 = Math.min(y0 + 1, image.height - 1);
  const at = (px: number, py: number) => image.rgb[(py * image.width + px) * 3 + channel]!;
  const top = at(x0, y0) * (1 - (cx - x0)) + at(x1, y0) * (cx - x0);
  const bottom = at(x0, y1) * (1 - (cx - x0)) + at(x1, y1) * (cx - x0);
  return top * (1 - (cy - y0)) + bottom * (cy - y0);
}

/** Schneidet ein Rechteck gerade aus. Mehrere Lesepunkte je Zielpunkt glätten beim Verkleinern. */
export function cut(image: Image, [a, b, , d]: Quad, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height * 3);
  const stepX = Math.hypot(b.x - a.x, b.y - a.y) / width;
  const stepY = Math.hypot(d.x - a.x, d.y - a.y) / height;
  const nx = Math.min(3, Math.max(1, Math.ceil(stepX)));
  const ny = Math.min(3, Math.max(1, Math.ceil(stepY)));
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      for (let sy = 0; sy < ny; sy++) {
        for (let sx = 0; sx < nx; sx++) {
          const u = (column + (sx + 0.5) / nx) / width;
          const v = (row + (sy + 0.5) / ny) / height;
          const x = a.x + (b.x - a.x) * u + (d.x - a.x) * v - 0.5;
          const y = a.y + (b.y - a.y) * u + (d.y - a.y) * v - 0.5;
          for (let c = 0; c < 3; c++) out[(row * width + column) * 3 + c]! += sample(image, x, y, c) / (nx * ny);
        }
      }
    }
  }
  return out;
}

export const wholeImage = ({ width, height }: Image): Quad => [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];

/** Ab wann ein Punkt zu einem Flecken gehört, und wie sicher der ganze Flecken Text sein muss. */
const threshold = 0.2, minScore = 0.45;

/** Sucht in der Karte „hier steht Text“ zusammenhängende Flecken und legt um jeden ein passendes, etwas vergrößertes Rechteck. */
export function findBoxes(map: Float32Array, width: number, height: number, { grow = 1.4 } = {}): Quad[] {
  const seen = new Uint8Array(width * height);
  const boxes: Quad[] = [];
  for (let start = 0; start < map.length; start++) {
    if (seen[start] || map[start]! <= threshold) continue;
    const stack = [start];
    seen[start] = 1;
    // Je Zeile genügen der erste und der letzte Punkt, um die Umrisse zu kennen.
    const rows = new Map<number, [number, number]>();
    let total = 0;
    let count = 0;
    while (stack.length > 0) {
      const index = stack.pop()!;
      const x = index % width;
      const y = (index - x) / width;
      total += map[index]!;
      count++;
      const row = rows.get(y);
      if (!row) rows.set(y, [x, x]);
      else { row[0] = Math.min(row[0], x); row[1] = Math.max(row[1], x); }
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const next = ny * width + nx;
        if (!seen[next] && map[next]! > threshold) { seen[next] = 1; stack.push(next); }
      }
    }
    if (count < 12 || total / count < minScore) continue;
    const outline = [...rows].flatMap(([y, [left, right]]) => [{ x: left, y }, { x: right + 1, y }, { x: left, y: y + 1 }, { x: right + 1, y: y + 1 }]);
    boxes.push(smallestBox(outline, grow));
  }
  return boxes;
}

/** Das kleinste umschließende Rechteck in beliebiger Drehung, so ausgerichtet, dass die lange Seite der Zeile folgt. */
export function smallestBox(points: Point[], grow = 0): Quad {
  const hull = convexHull(points);
  let best = { area: Infinity, angle: 0, u0: 0, u1: 0, v0: 0, v1: 0 };
  for (let i = 0; i < hull.length; i++) {
    const p = hull[i]!;
    const q = hull[(i + 1) % hull.length]!;
    // Auf den Bereich ±45° gebracht: Belegzeilen laufen von links nach rechts.
    let angle = Math.atan2(q.y - p.y, q.x - p.x) % (Math.PI / 2);
    if (angle > Math.PI / 4) angle -= Math.PI / 2;
    if (angle < -Math.PI / 4) angle += Math.PI / 2;
    const us = hull.map((h) => h.x * Math.cos(angle) + h.y * Math.sin(angle));
    const vs = hull.map((h) => h.y * Math.cos(angle) - h.x * Math.sin(angle));
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const area = (u1 - u0) * (v1 - v0);
    if (area < best.area) best = { area, angle, u0, u1, v0, v1 };
  }
  const w = best.u1 - best.u0;
  const h = best.v1 - best.v0;
  const margin = (w * h * grow) / (2 * (w + h));
  const corner = (u: number, v: number): Point => ({ x: u * Math.cos(best.angle) - v * Math.sin(best.angle), y: u * Math.sin(best.angle) + v * Math.cos(best.angle) });
  const [u0, u1, v0, v1] = [best.u0 - margin, best.u1 + margin, best.v0 - margin, best.v1 + margin];
  return [corner(u0, v0), corner(u1, v0), corner(u1, v1), corner(u0, v1)];
}

function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2) {
        const [a, b] = [out.at(-2)!, out.at(-1)!];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Dreht um 0, 90, 180 oder 270 Grad im Uhrzeigersinn. */
export function rotate(image: Image, degrees: number): Image {
  const turns = (((degrees / 90) % 4) + 4) % 4;
  if (turns === 0) return image;
  const { width: w, height: h } = image;
  const [width, height] = turns === 2 ? [w, h] : [h, w];
  const rgb = new Uint8Array(image.rgb.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [tx, ty] = turns === 1 ? [h - 1 - y, x] : turns === 2 ? [w - 1 - x, h - 1 - y] : [y, w - 1 - x];
      for (let c = 0; c < 3; c++) rgb[(ty! * width + tx!) * 3 + c] = image.rgb[(y * w + x) * 3 + c]!;
    }
  }
  return { width, height, rgb };
}
