// Zeichnet die Bilder für die Installation aus desktop/installer/bilder.html neu: `npm run installer:bilder`.
// Das Fenster auf dem Mac braucht sie in einfacher und doppelter Auflösung, der Assistent unter Windows als BMP.
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(import.meta.dirname, '..'), out = join(root, 'desktop/resources');
const types: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2' };

/** Ein BMP mit 24 Bit, unterste Zeile zuerst. Ein anderes Format nimmt NSIS nicht. */
function bitmap(rgba: number[], width: number, height: number): Buffer {
  const row = Math.ceil(width * 3 / 4) * 4, file = Buffer.alloc(54 + row * height);
  file.write('BM');
  file.writeUInt32LE(file.length, 2);
  file.writeUInt32LE(54, 10);
  file.writeUInt32LE(40, 14);
  file.writeInt32LE(width, 18);
  file.writeInt32LE(height, 22);
  file.writeUInt16LE(1, 26);
  file.writeUInt16LE(24, 28);
  file.writeUInt32LE(row * height, 34);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = ((height - 1 - y) * width + x) * 4;
    for (let c = 0; c < 3; c++) file[54 + y * row + x * 3 + c] = rgba[from + 2 - c]!;
  }
  return file;
}

const server = createServer((req, res) => {
  const path = join(root, decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname));
  if (!path.startsWith(root + sep)) { res.writeHead(404).end(); return; }
  readFile(path).then((file) => res.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' }).end(file), () => res.writeHead(404).end());
});
await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/desktop/installer/bilder.html`, browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const scale of [1, 2]) {
    const page = await browser.newPage({ viewport: { width: 800, height: 800 }, deviceScaleFactor: scale });
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(async () => { await document.fonts.ready; });
    await page.locator('#dmg').screenshot({ path: join(out, scale === 1 ? 'dmg.png' : 'dmg@2x.png') });
    if (scale === 1) {
      const png = (await page.locator('#setup').screenshot()).toString('base64');
      const { data, width, height } = await page.evaluate(async (base64) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }), pen = canvas.getContext('2d')!;
        pen.drawImage(image, 0, 0);
        return { data: [...pen.getImageData(0, 0, image.width, image.height).data], width: image.width, height: image.height };
      }, png);
      await writeFile(join(out, 'setup.bmp'), bitmap(data, width, height));
    }
  }
} finally {
  await browser.close();
  server.close();
}
