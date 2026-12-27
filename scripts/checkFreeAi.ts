import { openRouterModels } from '../src/agent/openRouterModels.ts';

/**
 * Sieht nach, ob die KI noch da ist, mit der neue Nutzer kostenlos anfangen. Läuft stündlich auf GitHub (`.github/workflows/free-ai.yml`).
 * Ohne Schlüssel sagt nur OpenRouter selbst, ob es das Modell gibt und ob es läuft. Mit Schlüssel stellt das Skript ihm eine erfundene Frage.
 */
const base = 'https://openrouter.ai/api/v1';
interface Endpoint { supported_parameters?: string[]; uptime_last_30m?: number | null; pricing?: { prompt?: string; completion?: string } }

const inTime = () => AbortSignal.timeout(60_000);
async function read(at: string, load: typeof fetch): Promise<unknown> {
  const answer = await load(`${base}${at}`, { signal: inTime() });
  if (!answer.ok) throw new Error(`OpenRouter antwortet auf ${at} mit ${answer.status}.`);
  return answer.json();
}

/** Was nicht stimmt, je Fund ein Satz. */
export async function troubles(key: string | undefined, load: typeof fetch = fetch): Promise<string[]> {
  const { free, instead, paid } = openRouterModels, found: string[] = [];
  const { data } = await read('/models', load) as { data: { id: string }[] }, known = new Set(data.map((m) => m.id));
  for (const id of [free, ...instead, ...Object.values(paid)]) if (!known.has(id)) found.push(`„${id}“ gibt es bei OpenRouter nicht mehr.`);
  if (!known.has(free)) return found;

  const { data: { endpoints } } = await read(`/models/${free}/endpoints`, load) as { data: { endpoints: Endpoint[] } };
  const able = endpoints.filter((e) => e.supported_parameters?.includes('tools'));
  if (able.length === 0) found.push(`„${free}“ kann keine Werkzeuge mehr benutzen.`);
  if (able.some((e) => Number(e.pricing?.prompt) > 0 || Number(e.pricing?.completion) > 0)) found.push(`„${free}“ kostet jetzt etwas.`);
  // Ohne Angabe weiß OpenRouter es selbst nicht. Das ist kein Ausfall.
  const up = able.map((e) => e.uptime_last_30m ?? 100);
  if (up.length > 0 && Math.max(...up) < 50) found.push(`„${free}“ hat in der letzten halben Stunde nur ${Math.round(Math.max(...up))} von 100 Anfragen beantwortet.`);
  if (key) found.push(...await asked(key, free, load));
  return found;
}

/** Eine Frage, auf die nur der Aufruf des Werkzeugs passt. */
async function asked(key: string, model: string, load: typeof fetch): Promise<string[]> {
  const answer = await load(`${base}/chat/completions`, {
    method: 'POST', signal: inTime(), headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model, models: [model, ...openRouterModels.instead], messages: [{ role: 'user', content: 'Wie viele Belege sind noch offen? Sieh bitte nach.' }],
      tools: [{ type: 'function', function: { name: 'belege_zaehlen', description: 'Zählt die offenen Belege.', parameters: { type: 'object', properties: {} } } }],
    }),
  });
  // Sind alle kostenlosen Modelle überlaufen, kommt auch kein neuer Nutzer durch. Sonst ist nur das Tageslimit dieses einen Kontos erreicht.
  if (answer.status === 429) return /rate-limited upstream|upstream_provider/.test(await answer.text()) ? ['Die kostenlosen Modelle sind überlaufen.'] : [];
  if (!answer.ok) return [`„${model}“ antwortet mit ${answer.status}.`];
  const { choices } = await answer.json() as { choices?: { message?: { tool_calls?: { function?: { name?: string } }[] } }[] };
  return choices?.[0]?.message?.tool_calls?.some((c) => c.function?.name === 'belege_zaehlen') ? [] : [`„${model}“ antwortet, benutzt aber das Werkzeug nicht.`];
}

/** Ein kurzer Aussetzer ist kein Ausfall. Gemeldet wird, was auch beim letzten Versuch nicht stimmt. */
export async function lasting(look: () => Promise<string[]>, tries = 3, pauseMs = 60_000): Promise<string[]> {
  for (let left = tries - 1; ; left--) {
    const found = await look().catch((error: unknown) => [`OpenRouter ist nicht erreichbar: ${error instanceof Error ? error.message : String(error)}`]);
    if (found.length === 0 || left <= 0) return found;
    await new Promise((done) => setTimeout(done, pauseMs));
  }
}

if (import.meta.main) {
  const key = process.env.OPENROUTER_KEY || undefined, found = await lasting(() => troubles(key));
  console.log(found.length > 0 ? found.map((f) => `- ${f}`).join('\n') : `Alles in Ordnung${key ? ', auch die Antwort' : ', gefragt wurde ohne Schlüssel nichts'}.`);
  if (found.length > 0) process.exitCode = 1;
}
