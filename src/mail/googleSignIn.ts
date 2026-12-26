import { SourceGone } from '../core/mailSearch.ts';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Der Zugang der Anwendung bei Google. Bei einer Desktop-Anwendung ist auch das zweite Wort kein Geheimnis, Google verlangt es trotzdem. */
export interface GoogleApp { clientId: string; clientSecret?: string }

/** Nur lesen. Verschicken, Löschen und Verschieben sind damit bei Google selbst ausgeschlossen. */
export const readOnly = 'https://www.googleapis.com/auth/gmail.readonly';
const tokenUrl = 'https://oauth2.googleapis.com/token';

/** Die Erlaubnis gilt nicht mehr, etwa nach einem neuen Passwort bei Google. Nur eine neue Anmeldung hilft. */
export class MailSignedOut extends SourceGone {}

/** Ein Satz für den Nutzer statt der Meldung von Node. */
export const unreachable = (): never => { throw new Error('Ich erreiche Google gerade nicht. Prüf bitte deine Internetverbindung.'); };

export interface Tokens { access: string; expiresAt: number; refresh?: string; scope: string }

export async function requestTokens(app: GoogleApp, values: Record<string, string>, load: typeof fetch = fetch): Promise<Tokens> {
  const asked = Date.now();
  const response = await load(tokenUrl, {
    method: 'POST', signal: AbortSignal.timeout(20_000), redirect: 'error',
    body: new URLSearchParams({ client_id: app.clientId, ...(app.clientSecret ? { client_secret: app.clientSecret } : {}), ...values }),
  }).catch(unreachable);
  const answer = await response.json().catch(() => ({})) as { access_token?: unknown; expires_in?: unknown; refresh_token?: unknown; scope?: unknown; error?: unknown };
  if (answer.error === 'invalid_grant') throw new MailSignedOut('Google hat die Erlaubnis für dein Postfach beendet. Melde dich bitte neu an.');
  if (answer.error === 'invalid_client') throw new Error('Google kennt diesen Zugang nicht. Hol dir bitte die neueste Fassung des Belegritters.');
  if (!response.ok || typeof answer.access_token !== 'string') throw new Error('Google antwortet gerade nicht richtig. Versuch es bitte in ein paar Minuten noch einmal.');
  return {
    access: answer.access_token, expiresAt: asked + (typeof answer.expires_in === 'number' ? answer.expires_in : 0) * 1000,
    scope: typeof answer.scope === 'string' ? answer.scope : '', ...(typeof answer.refresh_token === 'string' ? { refresh: answer.refresh_token } : {}),
  };
}

const page = (text: string) => `<!doctype html><html lang="de"><meta charset="utf-8"><title>Belegritter</title><body style="font: 18px system-ui; margin: 4rem auto; max-width: 32rem"><p>${text}</p></body></html>`;

/**
 * Meldet den Nutzer in seinem eigenen Browser bei Google an und gibt zurück, womit Belegritter später wieder lesen darf.
 * Die Antwort kommt über eine Adresse, die nur dieser Rechner erreicht. Das Passwort sieht Belegritter nie.
 */
export async function signInToGoogle(app: GoogleApp, open: (url: string) => Promise<void> | void, { load = fetch, waitMs = 300_000, signal }: { load?: typeof fetch; waitMs?: number; signal?: AbortSignal } = {}): Promise<{ refresh: string }> {
  const state = randomBytes(24).toString('base64url'), verifier = randomBytes(48).toString('base64url');
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  // Scheitert das Öffnen des Browsers, wartet niemand mehr auf die Antwort.
  promise.catch(() => {});
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    // Jede andere Seite im Browser könnte hier anklopfen. Nur Google kennt das Losungswort dieser Anmeldung.
    if (request.method !== 'GET' || url.pathname !== '/' || url.searchParams.get('state') !== state) { response.writeHead(404).end(); return; }
    const code = url.searchParams.get('code');
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'referrer-policy': 'no-referrer', connection: 'close' });
    response.end(page(code ? 'Danke, das war alles. Du kannst dieses Fenster schließen und zum Belegritter zurückkehren.' : 'Du hast nichts erlaubt. Der Belegritter liest dein Postfach nicht. Du kannst dieses Fenster schließen.'), () => {
      if (code) resolve(code); else reject(new Error('Du hast den Zugriff bei Google nicht erlaubt. Dein Postfach bleibt zu.'));
    });
  });
  const late = setTimeout(() => reject(new Error('Die Anmeldung bei Google hat zu lange gedauert. Versuch es bitte noch einmal.')), waitMs);
  const stop = () => reject(new Error('Die Anmeldung bei Google ist abgebrochen.'));
  signal?.addEventListener('abort', stop, { once: true });
  try {
    if (signal?.aborted) stop();
    await new Promise<void>((ready, failed) => { server.once('error', failed).listen(0, '127.0.0.1', ready); });
    const redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await open(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
      client_id: app.clientId, redirect_uri: redirect, response_type: 'code', scope: readOnly, state, code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    })}`);
    const tokens = await requestTokens(app, { grant_type: 'authorization_code', code: await promise, code_verifier: verifier, redirect_uri: redirect }, load);
    // Bei Google lässt sich das Häkchen einzeln abwählen.
    if (!tokens.scope.split(' ').includes(readOnly)) throw new Error('Google hat das Lesen der Mails nicht freigegeben. Setz bei der Anmeldung bitte das Häkchen dafür.');
    if (!tokens.refresh) throw new Error('Google hat nur einen Zugang für eine Stunde gegeben. Versuch die Anmeldung bitte noch einmal.');
    return { refresh: tokens.refresh };
  } finally {
    clearTimeout(late);
    signal?.removeEventListener('abort', stop);
    server.close();
    server.closeAllConnections();
  }
}
