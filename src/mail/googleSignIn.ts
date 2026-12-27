import { SourceGone } from '../core/mailSearch.ts';
import { askInBrowser, type OpenPage, type SignInOptions } from '../signIn/askInBrowser.ts';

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

/** Meldet den Nutzer bei Google an und gibt zurück, womit Belegritter später wieder lesen darf. */
export async function signInToGoogle(app: GoogleApp, open: OpenPage, { load = fetch, ...options }: SignInOptions = {}): Promise<{ refresh: string }> {
  const { code, verifier, back } = await askInBrowser({
    company: 'Google', host: '127.0.0.1', refused: 'Der Belegritter liest dein Postfach nicht.',
    address: ({ back, state, challenge }) => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: app.clientId, redirect_uri: back, response_type: 'code', scope: readOnly, state, code_challenge_method: 'S256', code_challenge: challenge })}`,
  }, open, options);
  const tokens = await requestTokens(app, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: back }, load);
  // Bei Google lässt sich das Häkchen einzeln abwählen.
  if (!tokens.scope.split(' ').includes(readOnly)) throw new Error('Google hat das Lesen der Mails nicht freigegeben. Setz bei der Anmeldung bitte das Häkchen dafür.');
  if (!tokens.refresh) throw new Error('Google hat nur einen Zugang für eine Stunde gegeben. Versuch die Anmeldung bitte noch einmal.');
  return { refresh: tokens.refresh };
}
