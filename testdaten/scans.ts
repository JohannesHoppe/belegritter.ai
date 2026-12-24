/** Macht aus den erfundenen Belegen Bilder, wie sie eine Scan-App liefert: ohne Textebene, schief, unscharf, verrauscht. */
import { chromium, type Page } from 'playwright-core';
import { receipts, type Receipt } from './belege.ts';
import { html } from './erzeugen.ts';

const levels = {
  sauber: { degrees: 0, noise: 8, blur: 0, contrast: 1 },
  schief: { degrees: 2.5, noise: 25, blur: 0.6, contrast: 0.85 },
  schlecht: { degrees: 4, noise: 55, blur: 1.4, contrast: 0.6 },
};
export type Level = keyof typeof levels;
export interface Scan { receipt: Receipt; level: Level; jpeg: Uint8Array<ArrayBuffer> }

/** Selten nimmt Chrome eine frisch gefüllte Seite falsch auf, etwa viermal nebeneinander. Deshalb zählt ein Bild erst, wenn das nächste genauso aussieht. */
export async function photograph(page: Pick<Page, 'screenshot'>, type: 'png' | 'jpeg'): Promise<Buffer> {
  let last = await page.screenshot({ type });
  for (let i = 0; i < 5; i++) {
    const next = await page.screenshot({ type });
    if (next.equals(last)) return next;
    last = next;
  }
  throw new Error('Chrome nimmt die Seite jedes Mal anders auf.');
}

/** Derselbe `seed` ergibt dasselbe Rauschen. Lexware erkennt gleiche Dateien wieder, ein neuer `seed` macht daraus neue Belege. */
export async function createScans(wanted: { receipt: Receipt; level: Level }[] = receipts.flatMap((receipt) => (Object.keys(levels) as Level[]).map((level) => ({ receipt, level }))), seed = 1): Promise<Scan[]> {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    // A4 bei 96 dpi, verdoppelt: rund 200 dpi wie ein gewöhnlicher Scan.
    const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
    const scans: Scan[] = [];
    for (const [i, { receipt, level }] of wanted.entries()) {
      await page.setContent(html(receipt));
      const source = (await photograph(page, 'png')).toString('base64');
      const jpeg = await page.evaluate(async ({ source, degrees, noise, blur, contrast, seed }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${source}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d')!;
        context.fillStyle = '#eee';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.translate(canvas.width / 2, canvas.height / 2);
        context.rotate((degrees * Math.PI) / 180);
        context.translate(-canvas.width / 2, -canvas.height / 2);
        context.filter = `blur(${blur}px) contrast(${contrast})`;
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        let state = seed;
        const random = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
        for (let p = 0; p < pixels.data.length; p += 4) {
          const change = (random() + random() - 1) * noise;
          for (let channel = 0; channel < 3; channel++) pixels.data[p + channel] = pixels.data[p + channel]! + change;
        }
        context.putImageData(pixels, 0, 0);
        return canvas.toDataURL('image/jpeg', 0.6).split(',')[1]!;
      }, { source, ...levels[level], seed: seed + i });
      scans.push({ receipt, level, jpeg: new Uint8Array(Buffer.from(jpeg, 'base64')) });
    }
    return scans;
  } finally {
    await browser.close();
  }
}

/** Entpackt JPEGs zu Bildpunkten in RGB. */
export async function decodeJpegs(jpegs: Uint8Array[]): Promise<{ width: number; height: number; rgb: Uint8Array }[]> {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    const images = [];
    for (const jpeg of jpegs) {
      const { width, height, data } = await page.evaluate(async (source) => {
        const image = new Image();
        image.src = `data:image/jpeg;base64,${source}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
        const rgb = new Uint8Array(canvas.width * canvas.height * 3);
        for (let from = 0, to = 0; from < rgba.length; from += 4) for (let c = 0; c < 3; c++) rgb[to++] = rgba[from + c]!;
        let binary = '';
        for (let i = 0; i < rgb.length; i += 32768) binary += String.fromCharCode(...rgb.subarray(i, i + 32768));
        return { width: canvas.width, height: canvas.height, data: btoa(binary) };
      }, Buffer.from(jpeg).toString('base64'));
      images.push({ width, height, rgb: new Uint8Array(Buffer.from(data, 'base64')) });
    }
    return images;
  } finally {
    await browser.close();
  }
}
