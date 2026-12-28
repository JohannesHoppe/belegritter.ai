import { request } from 'node:http';
import { buffer } from 'node:stream/consumers';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

/** Frage und Antwort im Wortlaut, für den Mitschnitt bei der Entwicklung. */
export type Overheard = (talk: { asked: unknown; answered: unknown; status?: number; ms: number }) => void;

/** Fragt ein Programm auf diesem Rechner und wartet, bis es fertig ist. `fetch` gäbe nach fünf Minuten auf, so lange denkt ein Modell ohne Grafikkarte manchmal schon an der ersten Antwort. Anhalten kann der Nutzer jederzeit. Umleitungen folgt es nicht. */
const askPatiently = (url: string, { method = 'GET', headers, body, signal }: RequestInit = {}): Promise<Response> => new Promise((resolve, reject) => {
  const asked = request(url, { method, headers: Object.fromEntries(new Headers(headers)), ...(signal ? { signal } : {}) }, (answer) => {
    buffer(answer).then((text) => { resolve(new Response(new Uint8Array(text), { status: answer.statusCode ?? 500, headers: { 'content-type': answer.headers['content-type'] ?? 'application/json' } })); }, reject);
  });
  // So erkennt das AI SDK, dass niemand antwortet.
  asked.on('error', (error) => { reject(signal?.aborted ? signal.reason as Error : new TypeError('fetch failed', { cause: error })); });
  asked.end(body);
});

const inCloud = /[:-]cloud$/i;
/** Ein Modell auf diesem Rechner, etwa in Ollama oder LM Studio. Beide sprechen dieselbe Schnittstelle, die OpenAI bekannt gemacht hat; mit OpenAI selbst hat die Verbindung nichts zu tun. */
export function localModel(baseURL: string, name: string, overhear?: Overheard) {
  const { hostname } = new URL(baseURL);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(hostname)) throw new Error(`${hostname} liegt nicht auf diesem Rechner.`);
  // Ollama reicht Modelle mit dieser Endung an einen fremden Server weiter.
  if (inCloud.test(name)) throw new Error(`${name} läuft nicht auf diesem Rechner, sondern in der Cloud.`);
  const provider = createOpenAICompatible({
    name: 'lokal', baseURL, supportsStructuredOutputs: true,
    fetch: async (input, init) => {
      const began = Date.now();
      const asked = json(init?.body);
      try {
        const response = await askPatiently(String(input), init);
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

/** Hier warten Ollama und LM Studio, wenn der Nutzer nichts umgestellt hat. */
export const usualServers = ['http://127.0.0.1:11434/v1', 'http://127.0.0.1:1234/v1'];
/** So viel muss sich ein Modell merken können, damit Anleitung, Werkzeuge und Gespräch hineinpassen. */
const neededTokens = 32_768;
const enlarged = 'belegritter-';
export interface LocalChoice { id: string; name: string; /** Die Adresse auf diesem Rechner. */ at: string }

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const listIn = (value: unknown, name: string): Record<string, unknown>[] => (isObject(value) && Array.isArray(value[name]) ? value[name].filter(isObject) : []);

/** Ollama nennt zu einem Modell, das es an einen fremden Server weiterreicht, dessen Namen und Adresse (`api/types.go` in github.com/ollama/ollama, gelesen am 28.12.2026). Den eigenen Namen kann der Nutzer geändert haben. */
const isRemote = ({ remote_model: model, remote_host: host }: Record<string, unknown>): boolean => Boolean(model) || Boolean(host);

/** Fragt ein Programm auf diesem Rechner. Läuft es nicht oder kennt es die Frage nicht, gibt es nichts zu wählen. */
async function askLocal(at: string, path: string, load: typeof fetch, body?: object, ms = 5000): Promise<unknown> {
  const answer = await load(new URL(path, at), { ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), redirect: 'error', signal: AbortSignal.timeout(ms) }).catch(() => undefined);
  return answer?.ok ? answer.json().catch(() => undefined) : undefined;
}

/** Die Modelle auf diesem Rechner, mit denen der Assistent arbeiten kann. Dafür müssen sie mit Werkzeugen umgehen können. */
export async function localChoices(servers: string[], load: typeof fetch = fetch): Promise<LocalChoice[]> {
  const found = await Promise.all(servers.map(async (at): Promise<LocalChoice[]> => {
    const [ollama, studio] = await Promise.all([askLocal(at, '/api/tags', load), askLocal(at, '/api/v1/models', load)]);
    const names = listIn(ollama, 'models').filter((m) => !isRemote(m)).map((m) => String(m.name)).filter((n) => !n.startsWith(enlarged) && !inCloud.test(n));
    const able = await Promise.all(names.map(async (model) => { const about = await askLocal(at, '/api/show', load, { model }); return isObject(about) && !isRemote(about) && Array.isArray(about.capabilities) && about.capabilities.includes('tools'); }));
    return [
      ...names.filter((_, i) => able[i]).map((id) => ({ id, name: id.replace(/:latest$/, ''), at })),
      ...listIn(studio, 'models').filter((m) => isObject(m.capabilities) && m.capabilities.trained_for_tool_use === true).map((m) => ({ id: String(m.key), name: String(m.display_name ?? m.key), at })),
    ];
  }));
  return found.flat();
}

/**
 * Ollama gibt einem Modell oft nur 4096 Token und schneidet stillschweigend ab, was nicht hineinpasst. Über diese Schnittstelle lässt sich das nur mit einer eigenen Fassung des Modells ändern
 * (https://docs.ollama.com/api/openai-compatibility, gelesen am 26.12.2026). Sie teilt sich die Daten mit dem Original und braucht keinen weiteren Platz.
 */
export async function withRoom({ id, at }: LocalChoice, load: typeof fetch = fetch): Promise<string> {
  const about = await askLocal(at, '/api/show', load, { model: id });
  if (!isObject(about) || !isObject(about.model_info)) return id;
  const most = Object.entries(about.model_info).find(([name]) => name.endsWith('.context_length'))?.[1];
  const made = await askLocal(at, '/api/create', load, { model: enlarged + id, from: id, parameters: { num_ctx: Math.min(typeof most === 'number' ? most : neededTokens, neededTokens) }, stream: false }, 60_000);
  if (!isObject(made) || made.status !== 'success') throw new Error(`Ollama konnte „${id}“ nicht vorbereiten. Aktualisiere Ollama bitte und versuch es noch einmal.`);
  return enlarged + id;
}

export function json(text: unknown): unknown {
  try { return JSON.parse(String(text)); } catch { return text; }
}
