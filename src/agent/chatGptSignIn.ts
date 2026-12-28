import { createPublicKey, randomBytes, randomUUID, verify, type JsonWebKey } from 'node:crypto';
import { askInBrowser, type OpenPage, type SignInOptions } from '../signIn/askInBrowser.ts';

/**
 * Meldet den Nutzer mit seinem ChatGPT-Konto an, damit der Belegritter das Abo benutzen darf, das er schon bezahlt.
 * Ablauf nach https://developers.openai.com/siwc/token-sharing-open-source/sign-in und …/profiles-and-sessions, gelesen am 28.12.2026.
 *
 * VORBILD, BITTE NICHT ENTFERNEN. Wir haben kein eigenes ChatGPT-Abo. Geht etwas nicht mehr, zuerst dort nachsehen, was sich geändert hat:
 * - https://github.com/anomalyco/opencode/blob/71b3473cb3/packages/core/src/plugin/provider/chatgpt.ts
 * - https://github.com/earendil-works/pi/blob/d5c6ac060b/packages/ai/src/auth/oauth/openai-chatgpt.ts
 * Beide werden täglich mit echten Abos benutzt. Angesehen am 28.12.2026.
 */

/** Woran OpenAI diese Installation und dieses Konto wiedererkennt. Das bleibt auch nach dem Abmelden, sonst entstünde dort jedes Mal ein neuer Eintrag. Ein Zugang ist es nicht. */
export interface KnownToOpenAi { host: string; client?: string; subject?: string }
/** Der Zugang. `until` ist der Zeitpunkt in Millisekunden, bis zu dem `access` gilt. */
interface Pass extends Required<KnownToOpenAi> { access: string; refresh: string; until: number }

const issuer = 'https://auth.openai.com', resource = 'https://api.openai.com/v1', company = 'ChatGPT';
const planScope = 'chatgpt.tokens.use.direct';
const again = 'Versuch die Anmeldung bitte noch einmal.';
/** So lange vor dem Ablauf holt er schon einen neuen, damit keine Anfrage mit einem alten unterwegs ist. */
const earlyMs = 5 * 60_000;

/** Die Anmeldung gilt nicht mehr, etwa weil der Nutzer sie in ChatGPT getrennt hat. */
export class SignedOut extends Error {}

/** Gespeichert wird der Zugang wie ein Schlüssel, also als Text. */
function passIn(key: string): Pass {
  let pass: Partial<Record<keyof Pass, unknown>> | undefined;
  try { pass = JSON.parse(key) as typeof pass; } catch { /* Darunter steht, was dann gilt. */ }
  if (!pass || typeof pass.until !== 'number' || ![pass.host, pass.client, pass.subject, pass.access, pass.refresh].every((v) => typeof v === 'string' && v)) throw new SignedOut('Deine Anmeldung bei ChatGPT kann ich nicht mehr lesen. Melde dich bitte neu an.');
  return pass as Pass;
}
export const accessIn = (key: string): string => passIn(key).access;
export const knownIn = (key: string): KnownToOpenAi => { const { host, client, subject } = passIn(key); return { host, client, subject }; };
export const isStale = (key: string, now = Date.now()): boolean => passIn(key).until - earlyMs <= now;

type Load = typeof fetch;
const asForm = (fields: Record<string, string>): RequestInit => ({ method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
const reach = (load: Load, path: string, init: RequestInit) => load(`${issuer}${path}`, init).catch((error: unknown) => { throw new Error('Ich erreiche OpenAI nicht. Prüf bitte deine Internetverbindung.', { cause: error }); });

interface Tokens { access_token?: unknown; refresh_token?: unknown; id_token?: unknown; expires_in?: unknown; scope?: unknown; error?: unknown }
const text = (value: unknown): value is string => typeof value === 'string' && value !== '';
const parsed = (part: string | undefined): Record<string, unknown> => JSON.parse(Buffer.from(part ?? '', 'base64url').toString('utf8')) as Record<string, unknown>;

/** Prüft, dass die Angaben zum Konto wirklich von OpenAI kommen und zu genau dieser Anmeldung gehören. Zurück kommt die Kennung des Kontos. */
async function subjectOf(idToken: string, client: string, nonce: string, load: Load): Promise<string> {
  const [head, body, signature] = idToken.split('.');
  const { alg, kid } = parsed(head), claims = parsed(body);
  const { keys = [] } = await (await reach(load, '/.well-known/jwks.json', { redirect: 'error', signal: AbortSignal.timeout(20_000) })).json() as { keys?: (JsonWebKey & { kid?: string })[] };
  const key = keys.find((k) => k.kid === kid);
  const real = alg === 'RS256' && key && verify('RSA-SHA256', Buffer.from(`${head}.${body}`), createPublicKey({ key, format: 'jwk' }), Buffer.from(signature ?? '', 'base64url'));
  const meant = Array.isArray(claims.aud) ? claims.aud.length === 1 && claims.aud[0] === client : claims.aud === client;
  if (!real || claims.iss !== issuer || !meant || claims.nonce !== nonce || !(Number(claims.exp) * 1000 > Date.now()) || !text(claims.sub)) throw new Error(`Die Antwort von OpenAI passt nicht zu dieser Anmeldung. ${again}`);
  return claims.sub;
}

export async function signInToChatGpt(open: OpenPage, { load = fetch, known, ...options }: SignInOptions & { known?: KnownToOpenAi | undefined } = {}): Promise<string> {
  const host = known?.host ?? `urn:uuid:${randomUUID()}`, before = known?.client, nonce = randomBytes(24).toString('base64url');
  const { code, verifier, back, given } = await askInBrowser({
    company, host: '127.0.0.1', path: '/auth/callback', refused: 'Der Belegritter kann dein Abo dann nicht benutzen.',
    address: ({ back: redirect_uri, state, challenge }) => `${issuer}/api/accounts/authorize?${new URLSearchParams({
      // Beim ersten Mal trägt OpenAI den Belegritter für dieses Konto ein und nennt ihm danach seine Kennung.
      ...(before ? { client_id: before } : { client_id: 'dynamic_agent_client', agent_name_hint: 'Belegritter' }), ext_agent_host_id: host,
      response_type: 'code', redirect_uri, scope: `openid profile email offline_access resource.invoke ${planScope}`, resource, state, nonce, code_challenge: challenge, code_challenge_method: 'S256',
    })}`,
  }, open, options);
  const client = given.get('client_id') ?? before;
  if (!client || client === 'dynamic_agent_client' || (before && client !== before)) throw new Error(`OpenAI hat den Belegritter nicht eingetragen. ${again}`);
  const answer = await reach(load, '/api/accounts/oauth/token', asForm({ grant_type: 'authorization_code', client_id: client, code, code_verifier: verifier, redirect_uri: back, resource }));
  const tokens = await answer.json().catch(() => ({})) as Tokens;
  if (!answer.ok || !text(tokens.access_token) || !text(tokens.refresh_token) || !text(tokens.id_token)) throw new Error(`OpenAI hat mir keinen Zugang gegeben. ${again}`);
  const subject = await subjectOf(tokens.id_token, client, nonce, load);
  if (known?.subject && known.subject !== subject) throw new Error(`Das ist ein anderes ChatGPT-Konto als beim letzten Mal. ${again}`);
  // Anmelden und das Abo freigeben sind bei OpenAI zwei verschiedene Dinge.
  if (!String(tokens.scope ?? '').split(' ').includes(planScope)) throw new Error('Du bist angemeldet, aber dein ChatGPT-Abo darf ich noch nicht benutzen. Melde dich bitte noch einmal an und erlaube es dort. Bei einem Firmenkonto muss es vielleicht erst dein Administrator freigeben.');
  return JSON.stringify({ host, client, subject, access: tokens.access_token, refresh: tokens.refresh_token, until: Date.now() + (Number(tokens.expires_in) || 3600) * 1000 } satisfies Pass);
}

/** Der Zugang gilt nur eine Stunde. Danach gibt es für den alten genau einen neuen, deshalb darf das nie zweimal gleichzeitig laufen. */
export async function renewChatGpt(key: string, load: Load = fetch): Promise<string> {
  const pass = passIn(key);
  // Ein Fehler der Verbindung geht unverändert weiter: Er heißt nur, dass es später noch einmal versucht wird.
  const answer = await load(`${issuer}/api/accounts/oauth/token`, asForm({ grant_type: 'refresh_token', client_id: pass.client, refresh_token: pass.refresh, resource }));
  const tokens = await answer.json().catch(() => ({})) as Tokens;
  if (answer.status >= 500 || answer.status === 429) throw new TypeError('fetch failed', { cause: new Error(`Antwort ${answer.status}`) });
  if (!answer.ok || !text(tokens.access_token)) throw new SignedOut('ChatGPT lässt mich nicht mehr hinein. Wähl es in der Übersicht unter „Modell wechseln“ bitte noch einmal, dann kannst du dich neu anmelden.');
  return JSON.stringify({ ...pass, access: tokens.access_token, refresh: text(tokens.refresh_token) ? tokens.refresh_token : pass.refresh, until: Date.now() + (Number(tokens.expires_in) || 3600) * 1000 } satisfies Pass);
}

/** Macht den Zugang bei OpenAI ungültig. Wirft, wenn sich das nicht bestätigen lässt. */
export async function leaveChatGpt(key: string, load: Load = fetch): Promise<void> {
  const { client, refresh } = passIn(key);
  const answer = await reach(load, '/api/accounts/oauth/revoke', asForm({ token: refresh, token_type_hint: 'refresh_token', client_id: client }));
  if (!answer.ok) throw new Error(`Antwort ${answer.status}`);
}
