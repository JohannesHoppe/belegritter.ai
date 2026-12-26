import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

/** Frage und Antwort im Wortlaut, für den Mitschnitt bei der Entwicklung. */
export type Overheard = (talk: { asked: unknown; answered: unknown; status?: number; ms: number }) => void;

/** Ein Modell auf diesem Rechner, etwa in Ollama oder LM Studio. Beide sprechen dieselbe Schnittstelle, die OpenAI bekannt gemacht hat; mit OpenAI selbst hat die Verbindung nichts zu tun. */
export function localModel(baseURL: string, name: string, overhear?: Overheard) {
  const { hostname } = new URL(baseURL);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(hostname)) throw new Error(`${hostname} liegt nicht auf diesem Rechner.`);
  // Ollama reicht Modelle mit dieser Endung an einen fremden Server weiter.
  if (/[:-]cloud$/i.test(name)) throw new Error(`${name} läuft nicht auf diesem Rechner, sondern in der Cloud.`);
  const provider = createOpenAICompatible({
    name: 'lokal', baseURL, supportsStructuredOutputs: true,
    fetch: async (input, init) => {
      const began = Date.now();
      const asked = json(init?.body);
      try {
        const response = await fetch(input, { ...init, redirect: 'error' });
        overhear?.({ asked, answered: json(await response.clone().text()), status: response.status, ms: Date.now() - began });
        return response;
      } catch (error) {
        overhear?.({ asked, answered: error, ms: Date.now() - began });
        throw error;
      }
    },
  });
  return provider(name);
}

export function json(text: unknown): unknown {
  try { return JSON.parse(String(text)); } catch { return text; }
}
