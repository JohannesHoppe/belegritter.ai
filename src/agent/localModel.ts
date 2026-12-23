import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

/** Ein Modell auf diesem Rechner, etwa in Ollama oder LM Studio. Beide sprechen dieselbe Schnittstelle, die OpenAI bekannt gemacht hat; mit OpenAI selbst hat die Verbindung nichts zu tun. */
export function localModel(baseURL: string, name: string) {
  const { hostname } = new URL(baseURL);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(hostname)) throw new Error(`${hostname} liegt nicht auf diesem Rechner.`);
  // Ollama reicht Modelle mit dieser Endung an einen fremden Server weiter.
  if (/[:-]cloud$/.test(name)) throw new Error(`${name} läuft nicht auf diesem Rechner, sondern in der Cloud.`);
  const provider = createOpenAICompatible({
    name: 'lokal', baseURL, supportsStructuredOutputs: true,
    fetch: (input, init) => fetch(input, { ...init, redirect: 'error' }),
  });
  return provider(name);
}
