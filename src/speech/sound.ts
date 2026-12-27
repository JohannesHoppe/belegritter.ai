/** Bereitet Ton so auf, wie Cohere Transcribe ihn gelernt hat: 128 Tonhöhen je Hundertstelsekunde, auf gleiche Lautstärke gebracht. */
export const sampleRate = 16_000;
export const pitches = 128;
const size = 512, hop = 160, windowLength = 400, bins = size / 2 + 1;

const toMel = (hertz: number) => (hertz < 1000 ? (3 * hertz) / 200 : 15 + (Math.log(hertz / 1000) * 27) / Math.log(6.4));
const toHertz = (mel: number) => (mel < 15 ? (200 * mel) / 3 : 1000 * Math.exp((Math.log(6.4) / 27) * (mel - 15)));
const corners = Array.from({ length: pitches + 2 }, (_, i) => toHertz((toMel(sampleRate / 2) * i) / (pitches + 1)));
const filters = Array.from({ length: pitches }, (_, p) => {
  const [low, middle, high] = [corners[p]!, corners[p + 1]!, corners[p + 2]!];
  return Float64Array.from({ length: bins }, (_, k) => {
    const hertz = (k * sampleRate) / size;
    return (Math.max(0, Math.min((hertz - low) / (middle - low), (high - hertz) / (high - middle))) * 2) / (high - low);
  });
});
const fade = new Float64Array(size);
for (let i = 0; i < windowLength; i++) fade[(size - windowLength) / 2 + i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (windowLength - 1));
const cosine = Float64Array.from({ length: size }, (_, i) => Math.cos((2 * Math.PI * i) / size));
const sine = Float64Array.from({ length: size }, (_, i) => Math.sin((2 * Math.PI * i) / size));

/** Schnelle Fourier-Transformation an Ort und Stelle. */
function transform(re: Float64Array, im: Float64Array): void {
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j]!, re[i]!];
  }
  for (let length = 2; length <= size; length <<= 1) {
    for (let start = 0; start < size; start += length) {
      for (let k = 0; k < length / 2; k++) {
        const c = cosine[(k * size) / length]!, s = -sine[(k * size) / length]!, a = start + k, b = a + length / 2;
        const x = re[b]! * c - im[b]! * s, y = re[b]! * s + im[b]! * c;
        re[b] = re[a]! - x; im[b] = im[a]! - y; re[a]! += x; im[a]! += y;
      }
    }
  }
}

export function features(sound: Float32Array): { frames: number; data: Float32Array } {
  const sharp = new Float64Array(sound);
  for (let i = sharp.length - 1; i > 0; i--) sharp[i]! -= 0.97 * sharp[i - 1]!;
  const spoken = Math.floor(sound.length / hop), frames = spoken + 1, data = new Float32Array(frames * pitches);
  for (let t = 0; t < spoken; t++) {
    const re = new Float64Array(size), im = new Float64Array(size);
    for (let i = 0; i < size; i++) re[i] = (sharp[t * hop + i - size / 2] ?? 0) * fade[i]!;
    transform(re, im);
    for (const [p, filter] of filters.entries()) {
      let sum = 0;
      for (let k = 0; k < bins; k++) if (filter[k]) sum += filter[k]! * (re[k]! ** 2 + im[k]! ** 2);
      data[t * pitches + p] = Math.log(sum + 2 ** -24);
    }
  }
  for (let p = 0; p < pitches; p++) {
    let mean = 0, spread = 0;
    for (let t = 0; t < spoken; t++) mean += data[t * pitches + p]! / spoken;
    for (let t = 0; t < spoken; t++) spread += (data[t * pitches + p]! - mean) ** 2;
    const deviation = Math.sqrt(spread / Math.max(1, spoken - 1)) + 1e-5;
    for (let t = 0; t < spoken; t++) data[t * pitches + p] = (data[t * pitches + p]! - mean) / deviation;
  }
  return { frames, data };
}

/** Mehr als 35 Sekunden am Stück nimmt das Modell nicht. Geteilt wird an der leisesten Stelle der letzten fünf, damit kein Wort zerreißt. */
export function pieces(sound: Float32Array, longest = 35 * sampleRate, search = 5 * sampleRate, step = 1600): Float32Array[] {
  const found: Float32Array[] = [];
  let start = 0;
  while (sound.length - start > longest) {
    let quietest = Infinity, cut = start + longest;
    for (let at = start + longest - search; at + step <= start + longest; at += step) {
      let energy = 0;
      for (let i = at; i < at + step; i++) energy += sound[i]! ** 2;
      if (energy < quietest) [quietest, cut] = [energy, at + step / 2];
    }
    found.push(sound.subarray(start, cut));
    start = cut;
  }
  found.push(sound.subarray(start));
  // Unter einer Zehntelsekunde ist nichts gesagt.
  return found.filter((piece) => piece.length >= step);
}

/** Den Namen der Buchhaltung kennt das Modell nicht und schreibt „Lexwell Office“ oder „Indexware Office“. */
export const withProductName = (text: string): string => text.replace(/(?:Let's Wear|[\p{L}]*(?:lex|ex(?:ware|well))\p{L}*)[- ]Office/giu, 'Lexware Office');
