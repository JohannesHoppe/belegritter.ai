import { askInBrowser, type OpenPage, type SignInOptions } from '../signIn/askInBrowser.ts';

/**
 * Meldet den Nutzer bei OpenRouter an. Den Schlüssel erstellt OpenRouter dabei selbst, und nur dieser Rechner bekommt ihn.
 * Ablauf nach https://openrouter.ai/docs/guides/overview/auth/oauth, gelesen am 27.12.2026.
 */
export async function signInToOpenRouter(open: OpenPage, { load = fetch, ...options }: SignInOptions = {}): Promise<string> {
  const { code, verifier } = await askInBrowser({
    company: 'OpenRouter', host: 'localhost', refused: 'Der Belegritter bekommt keinen Schlüssel.',
    address: ({ back, state, challenge }) => `https://openrouter.ai/auth?${new URLSearchParams({ callback_url: back, code_challenge: challenge, code_challenge_method: 'S256', state, key_label: 'Belegritter' })}`,
  }, open, options);
  const answer = await load('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST', signal: AbortSignal.timeout(20_000), redirect: 'error', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
  }).catch((error: unknown) => { throw new Error('Ich erreiche OpenRouter nicht. Prüf bitte deine Internetverbindung.', { cause: error }); });
  const { key } = await answer.json().catch(() => ({})) as { key?: unknown };
  if (!answer.ok || typeof key !== 'string' || !key) throw new Error('OpenRouter hat mir keinen Schlüssel gegeben. Versuch die Anmeldung bitte noch einmal.');
  return key;
}
