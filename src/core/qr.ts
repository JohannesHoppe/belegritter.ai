/**
 * Zeichnet einen QR-Code nach ISO/IEC 18004: Bytes, Fehlerkorrektur M, Größen 1 bis 13. Das reicht für 331 Zeichen.
 * Selbst gerechnet, weil im Code das Geheimnis zum Koppeln steht und dafür kein fremdes Paket nötig ist.
 */
const eccPerBlock = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22], blockCount = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9];

/** `true` ist ein dunkles Feld. Der helle Rand von vier Feldern gehört nicht dazu, den lässt der Aufrufer frei. */
export function qrCode(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const version = eccPerBlock.findIndex((_, i) => dataBytes(i + 1) * 8 >= 4 + lengthBits(i + 1) + bytes.length * 8) + 1;
  if (version === 0) throw new Error('Das ist zu lang für einen QR-Code.');
  const grid = new Grid(version);
  grid.fill(withCorrection(dataOf(bytes, version), version));
  const masked = Array.from({ length: 8 }, (_, mask) => grid.masked(mask));
  return masked.reduce((best, next) => (penalty(next) < penalty(best) ? next : best));
}

const lengthBits = (version: number) => (version < 10 ? 8 : 16);
/** Wie viele Felder für Daten und Fehlerkorrektur bleiben. */
function rawBits(version: number): number {
  const aligned = version === 1 ? 0 : Math.floor(version / 7) + 2;
  return (16 * version + 128) * version + 64 - (aligned ? (25 * aligned - 10) * aligned - 55 : 0) - (version >= 7 ? 36 : 0);
}
const dataBytes = (version: number) => Math.floor(rawBits(version) / 8) - eccPerBlock[version - 1]! * blockCount[version - 1]!;

function dataOf(bytes: Uint8Array, version: number): number[] {
  const bits: number[] = [], add = (value: number, count: number) => { for (let i = count - 1; i >= 0; i--) bits.push(value >>> i & 1); };
  add(4, 4);
  add(bytes.length, lengthBits(version));
  for (const byte of bytes) add(byte, 8);
  const room = dataBytes(version) * 8;
  add(0, Math.min(4, room - bits.length));
  add(0, (8 - bits.length % 8) % 8);
  for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) add(pad, 8);
  return Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce<number>((sum, bit) => sum << 1 | bit, 0));
}

/** Multipliziert im Körper mit 256 Elementen, auf dem die Fehlerkorrektur rechnet. */
function times(a: number, b: number): number {
  let sum = 0;
  for (let i = 7; i >= 0; i--) sum = sum << 1 ^ (sum >>> 7) * 0x11d ^ (b >>> i & 1) * a;
  return sum;
}

function correction(data: readonly number[], count: number): number[] {
  const divisor = Array.from<unknown, number>({ length: count }, (_, i) => (i === count - 1 ? 1 : 0));
  for (let i = 0, root = 1; i < count; i++, root = times(root, 2)) for (let j = 0; j < count; j++) divisor[j] = times(divisor[j]!, root) ^ (divisor[j + 1] ?? 0);
  const rest = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    divisor.forEach((d, i) => { rest[i] = rest[i]! ^ times(d, factor); });
  }
  return rest;
}

/** Teilt die Daten in Blöcke, hängt jedem seine Fehlerkorrektur an und verschränkt alle, damit ein Fleck nicht einen Block allein trifft. */
function withCorrection(data: readonly number[], version: number): number[] {
  const count = blockCount[version - 1]!, short = Math.floor(data.length / count), longer = data.length % count;
  let at = 0;
  const blocks = Array.from({ length: count }, (_, i) => data.slice(at, at += short + (i >= count - longer ? 1 : 0)));
  const checks = blocks.map((block) => correction(block, eccPerBlock[version - 1]!));
  const woven = (parts: number[][]) => Array.from({ length: Math.max(...parts.map((p) => p.length)) }, (_, i) => parts.flatMap((p) => p[i] ?? [])).flat();
  return [...woven(blocks), ...woven(checks)];
}

class Grid {
  readonly #size: number; readonly #dark: boolean[][]; readonly #fixed: boolean[][];

  constructor(version: number) {
    const size = this.#size = version * 4 + 17, empty = () => Array.from({ length: size }, () => Array<boolean>(size).fill(false));
    this.#dark = empty(); this.#fixed = empty();
    for (let i = 0; i < size; i++) { this.#set(6, i, i % 2 === 0); this.#set(i, 6, i % 2 === 0); }
    for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      if (x + dx >= 0 && x + dx < size && y + dy >= 0 && y + dy < size) this.#set(x + dx, y + dy, ring !== 2 && ring !== 4);
    }
    const spots = alignment(version);
    spots.forEach((x, i) => { spots.forEach((y, j) => {
      const corner = (i === 0 && j === 0) || (i === 0 && j === spots.length - 1) || (i === spots.length - 1 && j === 0);
      if (!corner) for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) this.#set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }); });
    this.#format(0);
    if (version >= 7) {
      const bits = version << 12 | remainder(version, 12, 0x1f25);
      for (let i = 0; i < 18; i++) { const a = size - 11 + i % 3, b = Math.floor(i / 3), dark = (bits >>> i & 1) === 1; this.#set(a, b, dark); this.#set(b, a, dark); }
    }
  }

  /** Von rechts unten im Zickzack nach links, je zwei Spalten breit. */
  fill(bytes: readonly number[]): void {
    let at = 0;
    for (let right = this.#size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < this.#size; step++) for (const x of [right, right - 1]) {
        const y = (right + 1 & 2) === 0 ? this.#size - 1 - step : step;
        if (!this.#fixed[y]![x]) { this.#dark[y]![x] = ((bytes[at >>> 3] ?? 0) >>> 7 - (at & 7) & 1) === 1; at++; }
      }
    }
  }

  masked(mask: number): boolean[][] {
    this.#format(mask);
    return this.#dark.map((row, y) => row.map((dark, x) => (this.#fixed[y]![x] ? dark : dark !== flips(mask, x, y))));
  }

  /** Welche Maske gilt, steht zweimal neben den großen Ecken. Stufe M hat die Kennung 0. */
  #format(mask: number): void {
    const bits = (mask << 10 | remainder(mask, 10, 0x537)) ^ 0x5412, bit = (i: number) => (bits >>> i & 1) === 1, size = this.#size;
    for (let i = 0; i <= 5; i++) this.#set(8, i, bit(i));
    this.#set(8, 7, bit(6)); this.#set(8, 8, bit(7)); this.#set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) this.#set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) this.#set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) this.#set(8, size - 15 + i, bit(i));
    this.#set(8, size - 8, true);
  }

  #set(x: number, y: number, dark: boolean): void { this.#dark[y]![x] = dark; this.#fixed[y]![x] = true; }
}

function remainder(value: number, bits: number, divisor: number): number {
  let rest = value;
  for (let i = 0; i < bits; i++) rest = rest << 1 ^ (rest >>> bits - 1) * divisor;
  return rest;
}

function alignment(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2, last = version * 4 + 10, step = Math.ceil((last - 6) / (count - 1) / 2) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => last - (count - 2 - i) * step)];
}

function flips(mask: number, x: number, y: number): boolean {
  const product = x * y;
  return [(x + y) % 2, y % 2, x % 3, (x + y) % 3, (Math.floor(x / 3) + Math.floor(y / 2)) % 2, product % 2 + product % 3, (product % 2 + product % 3) % 2, ((x + y) % 2 + product % 3) % 2][mask] === 0;
}

/** Bewertet, wie schwer ein Muster zu lesen ist: lange Streifen, Quadrate, Verwechslung mit den Ecken, viel mehr Dunkel als Hell. */
function penalty(grid: readonly (readonly boolean[])[]): number {
  const size = grid.length, lines = [...grid.map((row) => row.map(Number).join('')), ...grid.map((_, x) => grid.map((row) => Number(row[x])).join(''))];
  let sum = 0;
  for (const line of lines) {
    for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) sum += run.length - 2;
    sum += 40 * [...line.matchAll(/(?=00001011101|10111010000)/g)].length;
  }
  for (let y = 1; y < size; y++) for (let x = 1; x < size; x++) if (new Set([grid[y]![x], grid[y - 1]![x], grid[y]![x - 1], grid[y - 1]![x - 1]]).size === 1) sum += 3;
  const dark = grid.flat().filter(Boolean).length / size ** 2;
  return sum + 10 * Math.floor(Math.abs(dark - 0.5) * 20);
}
