/**
 * Macht aus der gebauten Oberfläche (`npm --prefix app run build`) die Fassung für das Handy: als App installierbar und mit der Adresse des Vermittlers.
 * Sie liegt bei GitHub Pages, getrennt vom Vermittler. Wer den einen betreibt, kommt so nicht an die andere.
 * Aufruf: npm run handy -- <Zielordner>
 */
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const built = join(import.meta.dirname, '..', 'app', 'dist', 'browser');

/** GitHub Pages lässt keine eigenen Kopfzeilen zu, deshalb steht die Erlaubnisliste in der Seite: Skripte nur von hier, Verbindungen nur zum Vermittler. */
const policy = (relay: string) => `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; manifest-src 'self'; connect-src 'self' ${new URL(relay).origin}; base-uri 'self'; form-action 'none'`;

const manifest = {
  id: '/', name: 'belegritter.ai', short_name: 'Belegritter', lang: 'de', start_url: '/', scope: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#ffffff',
  icons: [192, 512].map((size) => ({ src: `handy/symbol-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' })),
};

export async function buildPhoneApp(to: string, { relay, domain }: { relay: string; domain?: string }): Promise<void> {
  await rm(to, { recursive: true, force: true });
  await cp(built, to, { recursive: true });
  const page = (await readFile(join(to, 'index.html'), 'utf8'))
    .replace('<html ', `<html data-handy="${new URL(relay).href}" `)
    .replace(/<meta charset="utf-8"\s*\/?>/, (charset) => `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy(relay)}"/>\n    <meta name="referrer" content="no-referrer"/>\n    <link rel="manifest" href="app.webmanifest"/>\n    <link rel="apple-touch-icon" href="handy/symbol-192.png"/>`);
  if (!page.includes('data-handy=') || !page.includes('Content-Security-Policy')) throw new Error('Die gebaute Seite sieht anders aus als erwartet.');
  await writeFile(join(to, 'index.html'), page);
  // Für jede Adresse, die keine Datei ist, liefert GitHub Pages diese Seite. So lässt sich auch /belege neu laden.
  await writeFile(join(to, '404.html'), page);
  await writeFile(join(to, 'app.webmanifest'), JSON.stringify(manifest));
  await writeFile(join(to, '.nojekyll'), '');
  if (domain) await writeFile(join(to, 'CNAME'), `${domain}\n`);
}

if (import.meta.main) {
  const to = process.argv[2];
  if (!to) throw new Error('Wohin? Aufruf: npm run handy -- <Zielordner>');
  await buildPhoneApp(resolve(to), { relay: 'https://handy.belegritter.ai/', domain: 'app.belegritter.ai' });
}
