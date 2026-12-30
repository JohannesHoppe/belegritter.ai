/**
 * Macht aus der gebauten Oberfläche (`npm --prefix app run build`) die Fassung für das Handy: als App installierbar und mit der Adresse des Vermittlers.
 * Sie liegt neben der Landingpage bei GitHub Pages, getrennt vom Vermittler. Wer ihn betreibt, kommt so nicht an die Oberfläche.
 * Bereitgestellt wird der Commit, der in `.github/handy-app.txt` steht (`.github/workflows/website.yml`).
 * Aufruf: npm run handy -- <Zielordner>
 */
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { ourAddresses } from '../src/server/phones.ts';

const app = join(import.meta.dirname, '..', 'app'), built = join(app, 'dist', 'browser');
/** Der Ordner unter belegritter.ai. */
const base = '/app/';

/** GitHub Pages lässt keine eigenen Kopfzeilen zu, deshalb steht die Erlaubnisliste in der Seite: Skripte nur von hier, Verbindungen nur zum Vermittler. */
const policy = (relay: string) => `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; manifest-src 'self'; worker-src 'self'; connect-src 'self' ${new URL(relay).origin}; base-uri 'self'; form-action 'none'`;

/** Steht da, bis die Oberfläche geladen ist, denn auf einem langsamen Handy dauert das. Angular ersetzt es beim Start. */
const starting = '<div style="display:grid;place-content:center;justify-items:center;gap:16px;min-height:90vh;font:500 18px system-ui,sans-serif;color:#17161c"><img src="handy/symbol-192.png" alt="" width="96" height="96"/><p role="status">Ich bin gleich da.</p></div>';

const manifest = {
  id: base, name: 'belegritter.ai', short_name: 'Belegritter', lang: 'de', start_url: base, scope: base, display: 'standalone', background_color: '#ffffff', theme_color: '#ffffff',
  icons: [192, 512].map((size) => ({ src: `handy/symbol-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' })),
};

export async function buildPhoneApp(to: string, { relay, from = built }: { relay: string; /** Nur Tests stellen hier eine zweite Fassung bereit. */ from?: string }): Promise<void> {
  await rm(to, { recursive: true, force: true });
  await cp(from, to, { recursive: true });
  const page = (await readFile(join(to, 'index.html'), 'utf8'))
    .replace('<html ', `<html data-handy="${new URL(relay).href}" `)
    .replace(/<meta charset="utf-8"\s*\/?>/, (charset) => `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy(relay)}"/>\n    <meta name="referrer" content="no-referrer"/>\n    <meta name="robots" content="noindex"/>\n    <link rel="manifest" href="iphone.webmanifest"/>\n    <link rel="apple-touch-icon" href="handy/symbol-192.png"/>`)
    .replace(/<base href="\/"\s*\/?>/, `<base href="${base}"/>`)
    .replace('<app-root></app-root>', `<app-root>${starting}</app-root>`);
  if (!page.includes(starting) || !page.includes('data-handy=') || !page.includes('Content-Security-Policy') || !page.includes(`<base href="${base}"`)) throw new Error('Die gebaute Seite sieht anders aus als erwartet.');
  await writeFile(join(to, 'index.html'), page);
  // GitHub Pages liefert für /app/belege die Datei belege.html. So lässt sich jede Seite neu laden.
  const routes = [...(await readFile(join(app, 'src/app/app.routes.ts'), 'utf8')).matchAll(/path: '([a-z]+)'/g)].map(([, name]) => name!);
  if (!routes.length) throw new Error('Die Seiten der App sind nicht zu finden.');
  for (const route of routes) await writeFile(join(to, `${route}.html`), page);
  await writeFile(join(to, 'app.webmanifest'), JSON.stringify(manifest));
  // Mit einer festen Startadresse öffnet das iPhone die App ohne den Teil hinter dem #, und darin steckt der Code zum Koppeln. Es merkt sich die Angaben beim Laden der Seite, deshalb steht diese Fassung von Anfang an darin. Auf anderen Geräten tauscht `phone-link.ts` sie aus.
  const { id: _id, start_url: _start, ...anywhere } = manifest;
  await writeFile(join(to, 'iphone.webmanifest'), JSON.stringify(anywhere));
  await cp(join(import.meta.dirname, 'phonePush.js'), join(to, 'push.js'));
}

if (import.meta.main) {
  const to = process.argv[2];
  if (!to) throw new Error('Wohin? Aufruf: npm run handy -- <Zielordner>');
  await buildPhoneApp(resolve(to), { relay: ourAddresses.relay });
}
