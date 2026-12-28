import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface SignInOptions { load?: typeof fetch; waitMs?: number; signal?: AbortSignal | undefined }
/** Öffnet die Adresse im Browser des Nutzers oder zeigt sie ihm. */
export type OpenPage = (url: string) => Promise<void> | void;

interface Asking {
  company: string;
  /** Unter diesem Namen erreicht der Browser diesen Rechner. Welchen ein Anbieter annimmt, steht in seiner Anleitung. */
  host: '127.0.0.1' | 'localhost';
  /** Wohin der Browser zurückkommt, wenn der Anbieter dafür einen festen Pfad will. */
  path?: `/${string}`;
  /** Was es heißt, wenn der Nutzer Nein sagt. */
  refused: string;
  /** Die Seite des Anbieters. */
  address: (asked: { back: string; state: string; challenge: string }) => string;
}

const page = (text: string) => `<!doctype html><html lang="de"><meta charset="utf-8"><title>belegritter.ai</title><body style="font: 18px system-ui; margin: 4rem auto; max-width: 32rem"><p>${text}</p></body></html>`;

/**
 * Lässt den Nutzer in seinem eigenen Browser bei einem Anbieter zustimmen (OAuth mit PKCE) und gibt den Code zurück, der sich einmal eintauschen lässt.
 * Die Antwort kommt über eine Adresse, die nur dieser Rechner erreicht. Das Passwort sieht Belegritter nie.
 */
export async function askInBrowser({ company, host, path = '/', refused, address }: Asking, open: OpenPage, { waitMs = 300_000, signal }: SignInOptions = {}): Promise<{ code: string; verifier: string; back: string; /** Alles, was der Anbieter mitgeschickt hat. */ given: URLSearchParams }> {
  const state = randomBytes(24).toString('base64url'), verifier = randomBytes(48).toString('base64url');
  const { promise, resolve, reject } = Promise.withResolvers<{ code: string; given: URLSearchParams }>();
  // Scheitert das Öffnen des Browsers, wartet niemand mehr auf die Antwort.
  promise.catch(() => {});
  const no = `Du hast nichts erlaubt. ${refused} Du kannst dieses Fenster schließen.`;
  const server = createServer((request, response) => {
    // Eine kaputte Adresse wie „//“ darf den Belegritter nicht beenden.
    const url = URL.parse(request.url ?? '/', 'http://127.0.0.1');
    if (!url) { response.writeHead(404).end(); return; }
    const given = url.searchParams.get('state'), code = url.searchParams.get('code');
    // Manche Anbieter schicken nach einem Nein nur zurück. Beenden darf das die Anmeldung nicht, denn hier könnte jede Seite im Browser anklopfen.
    const bare = given === null && code === null;
    // Nur der Anbieter kennt das Losungswort dieser Anmeldung.
    if (request.method !== 'GET' || url.pathname !== path || (given !== state && !bare)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'referrer-policy': 'no-referrer', connection: 'close' });
    response.end(page(code ? 'Danke, das war alles. Du kannst dieses Fenster schließen und zum Belegritter zurückkehren.' : no), () => {
      if (code) resolve({ code, given: url.searchParams }); else if (!bare) reject(new Error(`Du hast den Zugriff bei ${company} nicht erlaubt. ${refused}`));
    });
  });
  const late = setTimeout(() => reject(new Error(`Die Anmeldung bei ${company} hat zu lange gedauert. Versuch es bitte noch einmal.`)), waitMs);
  const stop = () => reject(new Error(`Die Anmeldung bei ${company} ist abgebrochen.`));
  signal?.addEventListener('abort', stop, { once: true });
  try {
    if (signal?.aborted) stop();
    await new Promise<void>((ready, failed) => { server.once('error', failed).listen(0, '127.0.0.1', ready); });
    const back = `http://${host}:${(server.address() as AddressInfo).port}${path === '/' ? '' : path}`;
    await open(address({ back, state, challenge: createHash('sha256').update(verifier).digest('base64url') }));
    return { ...await promise, verifier, back };
  } finally {
    clearTimeout(late);
    signal?.removeEventListener('abort', stop);
    server.close();
    server.closeAllConnections();
  }
}
