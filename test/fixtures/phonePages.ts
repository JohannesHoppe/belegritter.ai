import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { text } from 'node:stream/consumers';
import type { Page } from 'playwright-core';
import type { PhoneSetup } from '../../src/server/protocol.ts';

const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

/** Liefert die Handy-App aus wie GitHub Pages: /app/belege ist die Datei belege.html. */
export const phonePages = (directory: string, seen: (url: string) => void = () => undefined, finger: (what: string) => void = () => undefined): Server => createServer((req, res) => {
  const { pathname } = new URL(req.url!, 'http://127.0.0.1'), name = pathname.endsWith('/') ? `${pathname}index.html` : extname(pathname) ? pathname : `${pathname}.html`;
  // Was `finger.js` meldet.
  if (pathname.endsWith('/finger')) return void text(req).then(finger, () => undefined).then(() => res.end());
  seen(req.url!);
  readFile(join(directory, name)).then((file) => res.writeHead(200, { 'Content-Type': types[extname(name)] ?? 'application/octet-stream' }).end(file),
    () => res.writeHead(404).end());
});

/** Öffnet einen Server nur für diesen Rechner und nennt seine Adresse. */
export async function listen(one: Server, port = 0): Promise<string> {
  one.listen(port, '127.0.0.1');
  await once(one, 'listening');
  return `http://127.0.0.1:${(one.address() as AddressInfo).port}/`;
}

/** Drückt am Rechner auf Koppeln und nennt die Adresse aus dem QR-Code. Der Server nennt sie nur dieses eine Mal. Gelesen wird sie auf dem Weg zur Seite, denn der Browser hebt eine Antwort nicht verlässlich auf. */
export async function pairingUrl(computer: Page): Promise<string> {
  const path = '**/api/phones', answer = Promise.withResolvers<PhoneSetup>();
  await computer.route(path, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    try {
      const response = await route.fetch(), setup = await response.json().catch(() => { throw new Error('Die Antwort zum Koppeln ist unlesbar.'); }) as PhoneSetup;
      await route.fulfill({ response });
      answer.resolve(setup);
    } catch (error) { answer.reject(error); }
  });
  try {
    const [setup] = await Promise.all([answer.promise, computer.getByTestId('phone-pair').click()]);
    assert.ok('code' in setup && setup.code, 'Der Rechner nennt keinen QR-Code.');
    return setup.code.url;
  } finally { await computer.unroute(path); }
}

/** Öffnet am Handy die Adresse aus dem QR-Code. Scheitert das, nennt die Meldung des Browsers die ganze Adresse samt Geheimnis, und die Protokolle der CI sind öffentlich. */
export async function openCode(phone: Page, url: string): Promise<void> {
  await phone.goto(url).catch(() => { throw new Error('Die Adresse aus dem QR-Code lässt sich nicht öffnen.'); });
}
