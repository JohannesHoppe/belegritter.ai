import { createAnthropic } from '@ai-sdk/anthropic';
import { APICallError, RetryError } from 'ai';
import { explain } from '../core/words.ts';
import { troubleIn, type Trouble } from '../lexware/publicApi.ts';
import { json, type Overheard } from './localModel.ts';

/** Der Anbieter ist überlastet oder gestört. Die Antwort bleibt dabei, falls auch Warten nicht hilft. */
class Unavailable extends Error {
  readonly response: Response;
  constructor(response: Response) { super(`Antwort ${response.status}`); this.response = response; }
}
/** Fragt so lange, bis eine Antwort kommt oder die Geduld endet. */
export type Steadily = <T>(ask: () => Promise<T>, troubleOf: (error: unknown) => Trouble | undefined) => Promise<T>;

const troubleOf = (error: unknown): Trouble | undefined => (error instanceof Unavailable ? 'cloud' : troubleIn(error) === 'offline' ? 'offline' : troubleIn(error) && 'cloud');
/** Hält fest, was hinausgeht und was es kostet. `begin` wirft, wenn nichts mehr hinausgehen darf. */
export interface Ledger { begin(asked: unknown): number; finish(id: number, answered: unknown): void }
const home = 'https://api.anthropic.com/v1';

/** Fragt Anthropic nur nach dem Modell. Das kostet nichts, verrät nichts und zeigt, ob der Schlüssel gilt. */
export async function checkClaude(apiKey: string, name: string, load: typeof fetch = fetch): Promise<void> {
  const { status } = await load(`${home}/models/${name}`, { headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }, redirect: 'error', signal: AbortSignal.timeout(20_000) }).catch((error: unknown) => {
    throw new Error(troubleIn(error) || error instanceof DOMException ? 'Ich erreiche Anthropic nicht. Prüf bitte deine Internetverbindung.' : explain(error), { cause: error });
  });
  if (status === 401 || status === 403) throw new Error('Anthropic kennt diesen Schlüssel nicht. Kopiere ihn bitte noch einmal vollständig, oder erstelle einen neuen.');
  if (status === 404) throw new Error('Mit diesem Schlüssel darf ich das Modell nicht benutzen, das der Assistent braucht.');
  if (status !== 200) throw new Error('Anthropic antwortet gerade nicht richtig. Versuch es bitte in ein paar Minuten noch einmal.');
}

/** Länger denkt kein Modell an einer Antwort. Danach ist die Verbindung tot, auch wenn sie niemand beendet hat. */
const longestAnswerMs = 5 * 60_000;

/**
 * Claude, direkt bei Anthropic. Schlüssel und Adresse stehen hier ausdrücklich: Das Paket nähme sonst, was zufällig in der Umgebung steht.
 * Gewartet wird bei jeder einzelnen Anfrage. So denkt der Assistent danach dort weiter, wo er war, und benutzt kein Werkzeug ein zweites Mal.
 */
export function claude(apiKey: string, name: string, overhear?: Overheard, steadily: Steadily = (ask) => ask(), ledger?: Ledger) {
  return createAnthropic({
    apiKey, baseURL: home,
    fetch: async (input, init) => {
      const asked = json(init?.body), entry = ledger?.begin(asked), ask = async () => {
        const began = Date.now(), limit = AbortSignal.timeout(longestAnswerMs);
        try {
          const response = await fetch(input, { ...init, redirect: 'error', signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit });
          // Erst mit dem letzten Zeichen ist die Antwort da. Vorher kann die Verbindung noch abbrechen.
          const text = await response.text(), type = response.headers.get('content-type');
          overhear?.({ asked, answered: json(text), status: response.status, ms: Date.now() - began });
          const whole = new Response(text, { status: response.status, headers: type ? { 'content-type': type } : {} });
          if (response.status === 429 || response.status >= 500) throw new Unavailable(whole);
          if (entry !== undefined) ledger?.finish(entry, json(text));
          return whole;
        } catch (error) {
          if (!(error instanceof Unavailable)) overhear?.({ asked, answered: error, ms: Date.now() - began });
          throw error;
        }
      };
      try { return await steadily(ask, troubleOf); } catch (error) {
        if (error instanceof Unavailable) return error.response;
        throw error;
      }
    },
  })(name);
}

/** Macht aus einem Fehler des Anbieters einen Satz für den Nutzer. */
export function explained(error: unknown): never {
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  if (!APICallError.isInstance(cause)) throw error;
  const why = cause.statusCode === undefined ? 'Ich erreiche Anthropic nicht. Prüf bitte deine Internetverbindung.' : cause.statusCode === 401 || cause.statusCode === 403 ? 'Anthropic nimmt deinen Schlüssel nicht mehr an. Trenn den Assistenten in der Übersicht und richte ihn mit einem neuen Schlüssel ein.'
    : cause.statusCode === 429 ? 'Bei Anthropic ist gerade dein Limit erreicht. Versuch es bitte in ein paar Minuten noch einmal.' : cause.statusCode >= 500 ? 'Anthropic ist gerade überlastet. Versuch es bitte gleich noch einmal.' : 'Anthropic hat die Anfrage abgelehnt. Sieh dort bitte nach Guthaben und Schlüssel.';
  throw new Error(why, { cause });
}
