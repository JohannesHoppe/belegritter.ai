import { createAnthropic } from '@ai-sdk/anthropic';
import { json, type Overheard } from './localModel.ts';

/** Claude, direkt bei Anthropic. Schlüssel und Adresse stehen hier ausdrücklich: Das Paket nähme sonst, was zufällig in der Umgebung steht. */
export function claude(apiKey: string, name: string, overhear?: Overheard) {
  return createAnthropic({
    apiKey, baseURL: 'https://api.anthropic.com/v1',
    fetch: async (input, init) => {
      const began = Date.now(), asked = json(init?.body);
      try {
        const response = await fetch(input, { ...init, redirect: 'error' });
        overhear?.({ asked, answered: json(await response.clone().text()), status: response.status, ms: Date.now() - began });
        return response;
      } catch (error) {
        overhear?.({ asked, answered: error, ms: Date.now() - began });
        throw error;
      }
    },
  })(name);
}
