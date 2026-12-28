/**
 * Was OpenAI verlangt, wenn eine Anfrage über das ChatGPT-Abo läuft, und wie die Antwort dann aussieht.
 * Nach https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations, …/models-and-inference und …/errors-and-recovery, gelesen am 28.12.2026.
 */
type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

const refused = ['background', 'conversation', 'max_output_tokens', 'max_tool_calls', 'metadata', 'moderation', 'multi_agent', 'previous_response_id', 'prompt', 'prompt_cache_retention', 'safety_identifier', 'temperature', 'top_logprobs', 'top_p', 'truncation', 'user'];
/** Einzelne Werkzeuge nimmt OpenAI hier nur in einer Gruppe an. */
const group = 'belegritter';

export function asPlanTakes(body: Fields): Fields {
  const { tools, input, ...rest } = Object.fromEntries(Object.entries(body).filter(([name]) => !refused.includes(name)));
  const own = Array.isArray(tools) ? tools.filter((t) => isFields(t) && t.type === 'function') : [], others = Array.isArray(tools) ? tools.filter((t) => !own.includes(t)) : [];
  return {
    ...rest, store: false, stream: true,
    input: Array.isArray(input) ? input.map((item: unknown) => (!isFields(item) ? item : item.role === 'system' ? { ...item, role: 'developer' } : item.type === 'function_call' ? { ...item, namespace: group } : item)) : input,
    ...(own.length > 0 ? { tools: [{ type: 'namespace', name: group, description: 'Die Werkzeuge des Belegritters für die Buchhaltung.', tools: own }, ...others] } : others.length > 0 ? { tools: others } : {}),
  };
}

/** Misslingt eine Anfrage erst unterwegs, steht der Fehler im Text. Das ist der Status, der dazu gehört hätte. */
const statusOf = (code: string): number => (/usage_limit_exceeded|rate_limit/.test(code) ? 429 : /unavailable/.test(code) ? 503 : /not_eligible|not_authorized|invalid_authorization/.test(code) ? 403 : /invalid_user/.test(code) ? 401 : /unsupported|context_length|invalid/.test(code) ? 400 : 502);

/** Die Antwort kommt in kleinen Stücken. Fertig ist sie erst mit dem Ereignis, das sie abschließt. */
export function wholeAnswer(stream: string): Response {
  const items = new Map<number, unknown>();
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  for (const block of stream.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
    if (!data || data === '[DONE]') continue;
    let event: unknown;
    // Reißt die Verbindung ab, endet der Text mitten in einem Stück. Dann fehlt auch der Abschluss.
    try { event = JSON.parse(data); } catch { break; }
    if (!isFields(event)) continue;
    if (event.type === 'response.output_item.done') items.set(Number(event.output_index), event.item);
    const response = isFields(event.response) ? event.response : {};
    if (event.type === 'response.completed' || event.type === 'response.incomplete') {
      const output = Array.isArray(response.output) && response.output.length > 0 ? response.output : [...items].sort(([a], [b]) => a - b).map(([, item]) => item);
      return reply({ ...response, output });
    }
    if (event.type === 'response.failed' || event.type === 'error') {
      const error = isFields(response.error) ? response.error : isFields(event.error) ? event.error : event, code = String(error.code ?? 'unknown');
      return reply({ error: { message: String(error.message ?? code), type: 'error', code } }, statusOf(code));
    }
  }
  return reply({ error: { message: 'Die Antwort ist abgerissen.', type: 'error', code: 'interrupted' } }, 502);
}

/** Schickt Anfragen über das Abo. `access` ist der Zugang, der gerade gilt. */
export const throughPlan = (load: typeof fetch, access: () => Promise<string>): typeof fetch => async (address, init) => {
  const headers = new Headers(init?.headers);
  headers.set('authorization', `Bearer ${await access()}`);
  const response = await load(address, { ...init, headers, body: JSON.stringify(asPlanTakes(JSON.parse(String(init?.body)) as Fields)) });
  return response.ok ? wholeAnswer(await response.text()) : response;
};

/** Die Modelle, die OpenAI diesem Konto anbietet, in seiner Reihenfolge. */
export const offeredIn = (list: unknown): string[] => (isFields(list) && Array.isArray(list.models) ? list.models.flatMap((m: unknown) => (isFields(m) && m.visibility === 'list' && typeof m.slug === 'string' ? [m.slug] : [])) : []);
