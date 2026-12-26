import { createAnthropic } from '@ai-sdk/anthropic';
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
/** Länger denkt kein Modell an einer Antwort. Danach ist die Verbindung tot, auch wenn sie niemand beendet hat. */
const longestAnswerMs = 5 * 60_000;

/**
 * Claude, direkt bei Anthropic. Schlüssel und Adresse stehen hier ausdrücklich: Das Paket nähme sonst, was zufällig in der Umgebung steht.
 * Gewartet wird bei jeder einzelnen Anfrage. So denkt der Assistent danach dort weiter, wo er war, und benutzt kein Werkzeug ein zweites Mal.
 */
export function claude(apiKey: string, name: string, overhear?: Overheard, steadily: Steadily = (ask) => ask()) {
  return createAnthropic({
    apiKey, baseURL: 'https://api.anthropic.com/v1',
    fetch: async (input, init) => {
      const asked = json(init?.body), ask = async () => {
        const began = Date.now(), limit = AbortSignal.timeout(longestAnswerMs);
        try {
          const response = await fetch(input, { ...init, redirect: 'error', signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit });
          // Erst mit dem letzten Zeichen ist die Antwort da. Vorher kann die Verbindung noch abbrechen.
          const text = await response.text(), type = response.headers.get('content-type');
          overhear?.({ asked, answered: json(text), status: response.status, ms: Date.now() - began });
          const whole = new Response(text, { status: response.status, headers: type ? { 'content-type': type } : {} });
          if (response.status === 429 || response.status >= 500) throw new Unavailable(whole);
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
