import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';

const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

/** Liefert die Handy-App aus wie GitHub Pages: /app/belege ist die Datei belege.html. */
export const phonePages = (directory: string, seen: (url: string) => void = () => undefined): Server => createServer((req, res) => {
  const { pathname } = new URL(req.url!, 'http://127.0.0.1'), name = pathname.endsWith('/') ? `${pathname}index.html` : extname(pathname) ? pathname : `${pathname}.html`;
  seen(req.url!);
  readFile(join(directory, name)).then((file) => res.writeHead(200, { 'Content-Type': types[extname(name)] ?? 'application/octet-stream' }).end(file),
    () => res.writeHead(404).end());
});

/** Öffnet einen Server nur für diesen Rechner und nennt seine Adresse. */
export async function listen(one: Server): Promise<string> {
  one.listen(0, '127.0.0.1');
  await once(one, 'listening');
  return `http://127.0.0.1:${(one.address() as AddressInfo).port}/`;
}
