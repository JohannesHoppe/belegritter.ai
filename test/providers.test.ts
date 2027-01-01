import { generateText } from 'ai';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { request } from 'node:http';
import { test } from 'node:test';
import { zstdDecompressSync } from 'node:zlib';
import { assistantWith } from '../src/agent/assistant.ts';
import { localChoices, withRoom } from '../src/agent/localModel.ts';
import { serveLocally } from './fixtures/playedModel.ts';
import { againAt, checkMind, cloudIds, hostOf, providers, thinkingWith, type CloudId, type Mind } from '../src/agent/providers.ts';
import { signInToOpenRouter } from '../src/agent/openRouterSignIn.ts';
import { throughPlan } from '../src/agent/chatGptPlan.ts';
import { isStale, leaveChatGpt, renewChatGpt, signInToChatGpt, SignedOut } from '../src/agent/chatGptSignIn.ts';
import { readerWith } from '../src/agent/readReceipt.ts';
import { NoAnswer, aboutBusiness, gistOf, messagesIn } from '../src/agent/ledger.ts';
import { Aliases } from '../src/core/aliases.ts';
import type { Order } from '../src/core/orders.ts';

/** Das echte, denn die Tests hier ersetzen es. */
const realFetch = globalThis.fetch;
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
interface Answer { call?: { name: string; input: unknown }; text?: string }

/** Wie jeder Anbieter dieselbe Antwort verpackt. Jede zählt 1000 Token hinein und 100 heraus. */
const chat = ({ call, text }: Answer) => ({ id: 'c', created: 1, model: 'm', object: 'chat.completion', choices: [{ index: 0, finish_reason: call ? 'tool_calls' : 'stop', message: { role: 'assistant', content: text ?? '', ...(call ? { tool_calls: [{ id: 'rufnummer', type: 'function', function: { name: call.name, arguments: JSON.stringify(call.input) } }] } : {}) } }], usage: { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 } });
const wrapped: Record<CloudId | 'local', (answer: Answer) => unknown> = {
  openai: ({ call, text }) => ({ id: 'r', created_at: 1, model: 'm', output: [call ? { type: 'function_call', id: 'f', call_id: 'rufnummer', name: call.name, arguments: JSON.stringify(call.input) } : { type: 'message', role: 'assistant', id: 'x', content: [{ type: 'output_text', text, annotations: [] }] }], usage: { input_tokens: 1000, output_tokens: 100 } }),
  chatgpt: ({ call, text }) => ({ id: 'r', created_at: 1, model: 'm', output: [call ? { type: 'function_call', id: 'f', call_id: 'rufnummer', name: call.name, arguments: JSON.stringify(call.input) } : { type: 'message', role: 'assistant', id: 'x', content: [{ type: 'output_text', text, annotations: [] }] }], usage: { input_tokens: 1000, output_tokens: 100 } }),
  anthropic: ({ call, text }) => ({ id: 'm', type: 'message', role: 'assistant', model: 'm', content: [call ? { type: 'tool_use', id: 'rufnummer', name: call.name, input: call.input } : { type: 'text', text }], stop_reason: call ? 'tool_use' : 'end_turn', stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 100 } }),
  google: ({ call, text }) => ({ candidates: [{ content: { role: 'model', parts: [call ? { functionCall: { name: call.name, args: call.input }, thoughtSignature: 'xyz' } : { text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100, totalTokenCount: 1100 } }),
  mistral: chat, hetzner: chat, stackit: chat, scaleway: chat, openrouter: chat, local: chat,
};
/** ChatGPT schickt die Antwort in Stücken, alle anderen am Stück. */
const pieces = (...events: unknown[]) => new Response(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
const from = (provider: CloudId, answer: Answer) => (provider === 'chatgpt' ? pieces({ type: 'response.created' }, { type: 'response.completed', response: wrapped.chatgpt(answer) }) : reply(wrapped[provider](answer)));
const pass = (more = {}) => JSON.stringify({ host: 'urn:uuid:1', client: 'oaiapp_1', subject: 's', access: 'mein-schluessel', refresh: 'r1', until: Date.now() + 3_600_000, ...more });
const mindAt = (provider: CloudId): Mind & { provider: CloudId } => ({ provider, key: provider === 'chatgpt' ? pass() : 'mein-schluessel', model: providers[provider].models[0].id });
const minds: Mind[] = [...cloudIds.map(mindAt), { provider: 'local', at: 'http://127.0.0.1:11434/v1', model: 'belegritter-qwen3:8b' }];
const turn = (run: string[]) => ({
  today: '2026-12-26', before: [{ by: 'user' as const, text: 'Wie viel ist offen?' }], aliases: new Aliases(), relearn: async () => {}, run: async (order: Order) => { run.push(order.command); return [{ text: 'Offen sind 20 Belege.', waiting: false }]; }, said: () => '', drafts: async () => ({ drafts: [], more: 0 }), pitfalls: async () => [], categories: async () => ['Porto', 'Telekommunikation'], rules: () => [], search: () => [],
  questions: { left: () => [], list: () => [], book: async () => [], bookUsual: async () => [], tell: async () => [], askAgain: () => 0, show: () => {}, leave: async () => 0, send: async () => [] }, results: () => [], plan: { keep: (steps: string[]) => steps, finish: () => [] }, works: { list: () => [], withdraw: () => '', accept: async () => [], goOn: () => '' }, followUps: { list: () => [], add: () => {}, remove: () => false }, signal: new AbortController().signal,
});

for (const chosen of minds) {
  test(`${chosen.provider}: denkt über mehrere Schritte, benutzt Werkzeuge und führt Protokoll`, async (t) => {
    const answers = [{ call: { name: 'zeigen', input: { was: 'ueberblick', nurNachsehen: false } } }, { text: 'Es sind 20.' }], asked: { url: URL; headers: Headers; body: string }[] = [];
    const at = await serveLocally(t, async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      asked.push({ url: new URL(req.url!, at), headers: new Headers(req.headers as Record<string, string>), body });
      res.setHeader('content-type', 'application/json').end(JSON.stringify(wrapped.local(answers.shift()!)));
    });
    const mind = chosen.provider === 'local' ? { ...chosen, at: `${at}/v1` } : chosen;
    t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => { asked.push({ url: new URL(url), headers: new Headers(init.headers), body: String(init.body) }); return mind.provider === 'local' ? reply(wrapped.local(answers.shift()!)) : from(mind.provider, answers.shift()!); });
    const sent: string[][] = [], costs: number[] = [], run: string[] = [];
    const text = await assistantWith(thinkingWith(mind, { ledger: { begin: (messages) => sent.push(messages), finish: (_id, cost) => { costs.push(cost); } } }))(turn(run));
    assert.deepEqual([text, run], ['Es sind 20.', ['status']]);
    for (const { url, headers, body } of asked) {
      assert.equal(url.hostname, hostOf(mind));
      assert.equal(url.search, '', 'der Schlüssel steht nie in der Adresse');
      assert.equal([...headers.values()].some((v) => v.includes('mein-schluessel')), mind.provider !== 'local');
      assert.match(body, /Du bist der Belegritter/);
      if (mind.provider === 'openai' || mind.provider === 'chatgpt') assert.equal((JSON.parse(body) as { store: unknown }).store, false, 'OpenAI soll nichts aufbewahren');
    }
    assert.match(asked[1]!.body, /Offen sind 20 Belege/, 'das Ergebnis des Werkzeugs geht zurück');
    assert.deepEqual(sent[1], ['Du und der Belegritter: Wie viel ist offen?', 'Assistent: Benutzt „zeigen“: {"was":"ueberblick","nurNachsehen":false}', 'Du und der Belegritter: Ergebnis: {"ergebnis":[{"text":"Offen sind 20 Belege."}]}']);
    const price = mind.provider === 'local' ? { input: 0, output: 0 } : providers[mind.provider].models[0].price;
    assert.deepEqual(costs, Array(2).fill(Math.round(1000 * price.input + 100 * price.output)));
  });
}

for (const provider of cloudIds.filter((id) => 'readsFiles' in providers[id])) {
  test(`${provider}: bekommt einen schwer lesbaren Beleg als PDF`, async (t) => {
    let body = '';
    t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => { body = String(init.body); return from(provider, { text: JSON.stringify({ art: 'rechnung', lieferant: 'Turmfunk', empfaenger: '', belegnummer: '7', datum: '2026-12-01', waehrung: 'EUR', gesamtbetrag: 11.9, ibans: [], preiseMitSteuer: true, empfaengerSchuldetSteuer: false, positionen: [{ text: 'Anschluss', betrag: 11.9, steuersatz: 19 }] }) }); });
    const reading = await readerWith(thinkingWith(mindAt(provider)), 'Testmodell')([new TextEncoder().encode('%PDF-1.7 geheim')], 'Elektro Ritterberg');
    assert.deepEqual([reading.supplier, reading.grossCents, reading.readBy], ['Turmfunk', 1190, 'Testmodell']);
    assert.ok(body.includes(Buffer.from('%PDF-1.7 geheim').toString('base64')));
  });
}

test('schweigt der Anbieter, liegt es an ihm und nicht an Lexware, und nach der Frist des Aufrufers beginnt kein neuer Versuch', async (t) => {
  const late = new DOMException('The operation was aborted due to timeout', 'TimeoutError'), troubles: unknown[] = [];
  const steadily = async <T>(work: () => Promise<T>, troubleOf: (error: unknown) => unknown): Promise<T> => { try { return await work(); } catch (error) { troubles.push(troubleOf(error)); throw error; } };
  t.mock.method(globalThis, 'fetch', async () => { throw late; });
  const model = thinkingWith(mindAt('mistral'), { steadily });
  await assert.rejects(assistantWith(model)(turn([])), (error: unknown) => error instanceof NoAnswer && /^Mistral hat zu lange nicht geantwortet/.test(error.message));
  await assert.rejects(generateText({ model, prompt: 'x', maxRetries: 0, abortSignal: AbortSignal.abort(late) }));
  assert.equal(troubles[0], 'cloud');
  assert.ok(troubles.slice(1).every((trouble) => trouble === undefined));
});

test('bittet der Anbieter um eine Pause, erfährt es, wer wartet', async (t) => {
  const waits: (number | undefined)[] = [];
  for (const [status, header, body = '{}'] of [[429, '40'], [503, new Date(Date.now() + 60_000).toUTCString()], [429, ''], [429, '', '{"error":{"details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"17s"}]}}']] as const) {
    t.mock.method(globalThis, 'fetch', async () => new Response(body, { status, headers: { 'content-type': 'application/json', ...(header ? { 'retry-after': header } : {}) } }));
    await assert.rejects(assistantWith(thinkingWith(mindAt('mistral'), { steadily: async (work, _trouble, waitOf) => { try { return await work(); } catch (error) { waits.push(waitOf?.(error)); throw error; } } }))(turn([])));
  }
  assert.equal(waits[0], 40_000);
  assert.ok(waits[1]! > 55_000 && waits[1]! <= 60_000);
  assert.equal(waits[2], undefined);
  assert.equal(waits[3], 17_000, 'Google nennt die Pause nur im Text');
});

test('jeder Fehler nennt den Anbieter und was zu tun ist, und gegen leeres Guthaben wartet niemand', async (t) => {
  const ask = async (mind: Mind, answer: () => Response, steadily?: Parameters<typeof thinkingWith>[1]) => { t.mock.method(globalThis, 'fetch', async () => answer()); return assistantWith(thinkingWith(mind, steadily))(turn([])); };
  let patient = 0;
  const steadily = async <T>(work: () => Promise<T>): Promise<T> => { try { return await work(); } catch (error) { patient++; throw error; } };
  await assert.rejects(ask(mindAt('openai'), () => reply({ error: { message: 'You exceeded your quota', type: 'insufficient_quota', code: 'insufficient_quota' } }, 429), { steadily }), /Dein Guthaben bei OpenAI ist aufgebraucht/);
  // Ein erreichtes Ausgabenlimit: bei OpenAI steht daneben noch die Art für leeres Guthaben, bei Anthropic sieht es aus wie zu viele Anfragen.
  await assert.rejects(ask(mindAt('openai'), () => reply({ error: { message: 'x', type: 'insufficient_quota', code: 'project_spend_limit_exceeded' } }, 429), { steadily }), /Dein Ausgabenlimit bei OpenAI ist erreicht/);
  for (const error_code of ['enforced_spend_limit_reached', 'contract_spend_limit_reached']) await assert.rejects(ask(mindAt('anthropic'), () => reply({ type: 'error', error: { type: 'rate_limit_error', message: 'x', details: { error_code } } }, 429), { steadily }), /Dein Ausgabenlimit bei Anthropic ist erreicht/);
  await assert.rejects(ask(mindAt('anthropic'), () => reply({ type: 'error', error: { type: 'invalid_request_error', message: 'You have reached your specified API usage limits.' } }, 400), { steadily }), /Dein Ausgabenlimit bei Anthropic ist erreicht\. Heb es dort bitte an, oder warte, bis es neu beginnt\.$/);
  await assert.rejects(ask(mindAt('scaleway'), () => reply({ error: { message: 'Model Locked', code: 423 } }, 423), { steadily }), /Bei Scaleway fehlt Guthaben oder eine Zahlungsart/);
  // Hetzner antwortet teils als bloßer Text und nennt ein verschwundenes Modell genauso wie einen falschen Schlüssel.
  await assert.rejects(ask(mindAt('hetzner'), () => new Response('ResourceExhausted - token limit exceeded', { status: 429 }), { steadily }), /Dein Ausgabenlimit bei Hetzner ist erreicht/);
  await assert.rejects(ask(mindAt('hetzner'), () => new Response('unauthorized', { status: 401 }), { steadily }), /oder es gibt „GLM 5\.3“ dort nicht mehr/);
  // Einen falschen Schlüssel lehnt STACKIT ohne ein Wort ab.
  await assert.rejects(ask(mindAt('stackit'), () => new Response('', { status: 403 }), { steadily }), /STACKIT nimmt deinen Schlüssel nicht mehr an/);
  await assert.rejects(ask(mindAt('hetzner'), () => reply({ error: { message: "This model's maximum context length is 262144 tokens." } }, 400), { steadily }), /zu lang geworden/);
  // So antwortet Mistral ohne Guthaben und am selbst gesetzten Monatslimit.
  await assert.rejects(ask(mindAt('mistral'), () => reply({ message: 'x', code: '2308' }, 402), { steadily }), /Bei Mistral fehlt Guthaben oder eine Zahlungsart, oder dein Limit ist erreicht/);
  await assert.rejects(ask(mindAt('openai'), () => reply({ error: { message: 'Your input exceeds the context window of this model.', code: 'context_length_exceeded' } }, 400), { steadily }), /zu lang geworden/);
  await assert.rejects(ask(mindAt('anthropic'), () => reply({ type: 'error', error: { type: 'invalid_request_error', message: 'prompt is too long: 210000 tokens > 200000 maximum' } }, 400), { steadily }), /zu lang geworden/);
  assert.equal(patient, 0);
  await assert.rejects(ask(mindAt('mistral'), () => reply({ message: 'busy' }, 503), { steadily }), /Mistral ist gerade überlastet/);
  assert.equal(patient, 1);
  await assert.rejects(ask(mindAt('google'), () => reply({ error: { code: 403, message: 'x', status: 'PERMISSION_DENIED' } }, 403)), /Google nimmt deinen Schlüssel nicht mehr an/);
  await assert.rejects(ask({ provider: 'local', at: 'http://127.0.0.1:9/v1', model: 'belegritter-qwen3:8b' }, () => reply({})), /auf deinem Rechner antwortet nicht\. Starte bitte das Programm, in dem „qwen3:8b“ läuft/);
});

test('nennt der Anbieter, wann sein Limit neu beginnt, erfährt es der Nutzer, bei einer kurzen Pause nicht', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 29, 13, 0) });
  const ask = (id: CloudId, status: number, body: unknown, headers: Record<string, string> = {}) => { t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })); return assistantWith(thinkingWith(mindAt(id), { steadily: (work) => work() }))(turn([])); };
  const back = new Date(2027, 0, 1, 1, 0).toISOString(), busy = { error: { message: 'x' } };
  await assert.rejects(ask('anthropic', 400, { type: 'error', error: { type: 'invalid_request_error', message: `You have reached your specified API usage limits. You will regain access on ${back.slice(0, 10)} at ${back.slice(11, 16)} UTC.` } }), /Dein Ausgabenlimit bei Anthropic ist erreicht\. Heb es dort bitte an\. Weiter geht es am 01\.01\.2027 um 1:00 Uhr\.$/);
  await assert.rejects(ask('google', 429, { error: { message: 'Quota exceeded. Please retry in 5h18m24s.' } }), /Bei Google ist gerade dein Limit erreicht\. Weiter geht es um 18:19 Uhr\. Sofort weiter geht es mit einem anderen Anbieter\.$/);
  await assert.rejects(ask('google', 429, { error: { details: [{ retryDelay: '39600s' }] } }), /Weiter geht es morgen um 0:00 Uhr/);
  for (const headers of [{ 'retry-after': '7200' }, { 'retry-after-ms': '7200000' }, { 'retry-after': new Date(2026, 11, 29, 15, 0).toUTCString() }] as Record<string, string>[]) await assert.rejects(ask('openai', 429, busy, headers), /Bei OpenAI ist gerade dein Limit erreicht\. Weiter geht es um 15:00 Uhr/);
  await assert.rejects(ask('mistral', 402, { message: 'x' }, { 'retry-after': '7200' }), /Sieh dort bitte nach\. Weiter geht es um 15:00 Uhr\.$/);
  await assert.rejects(ask('openai', 429, busy, { 'retry-after': '20' }), /Versuch es bitte in ein paar Minuten noch einmal\.$/);
});

test('Schlüssel und Modell werden geprüft, ohne dass ein Wort des Nutzers hinausgeht', async () => {
  for (const id of cloudIds) {
    const mind = mindAt(id), seen: [URL, RequestInit][] = [], answer = (status: number, body: unknown = id === 'chatgpt' ? { models: [{ slug: mind.model, visibility: 'list' }] } : { data: [{ id: mind.model }] }): typeof fetch => async (url, init) => { seen.push([new URL(String(url)), init!]); return reply(body, status); };
    await checkMind(mind, answer(200));
    const [url, init] = seen[0]!;
    assert.deepEqual([url.hostname, url.search, init.body, init.redirect], [hostOf(mind), '', undefined, 'error']);
    assert.ok([...new Headers(init.headers).values()].some((v) => v.includes('mein-schluessel')));
    for (const [status, why] of [[401, /kennt diesen Schlüssel nicht/], [404, /gibt es für deinen Schlüssel/], [529, /nicht richtig/]] as const) await assert.rejects(checkMind(mind, answer(status)), why);
    await assert.rejects(checkMind(mind, async () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'ENOTFOUND' }) }); }), /Internetverbindung/);
  }
  await assert.rejects(checkMind({ ...mindAt('scaleway'), model: 'erfunden' }, async () => reply({ data: [{ id: 'glm-5.3' }] })), /„erfunden“ gibt es für deinen Schlüssel/);
});

test('auf diesem Rechner stehen nur Modelle zur Wahl, die Werkzeuge benutzen können und wirklich hier laufen', async () => {
  const asked: [string, unknown][] = [];
  const load: typeof fetch = async (input, init) => {
    const { port, pathname } = new URL(String(input)), body = init?.body ? JSON.parse(String(init.body)) as { model: string } : undefined;
    asked.push([pathname, body]);
    if (port === '9') throw new TypeError('fetch failed');
    if (port === '1234') return pathname === '/api/v1/models' ? reply({ models: [{ type: 'llm', key: 'openai/gpt-oss-20b', display_name: 'GPT-OSS 20B', capabilities: { trained_for_tool_use: true } }, { type: 'embedding', key: 'e' }] }) : reply({}, 404);
    if (pathname === '/api/tags') return reply({ models: ['qwen3:8b', 'gemma3:latest', 'gross:cloud', 'belegritter-qwen3:8b', 'umbenannt'].map((name) => ({ name })).concat({ name: 'kopie', remote_host: 'https://ollama.example', remote_model: 'gross' } as { name: string }) });
    if (pathname === '/api/show') return reply({ ...(body!.model === 'umbenannt' ? { remote_host: 'https://ollama.example' } : {}), capabilities: body!.model === 'gemma3:latest' ? ['completion'] : ['completion', 'tools'], model_info: { 'qwen3.context_length': 40_960 } });
    return pathname === '/api/create' ? reply({ status: 'success' }) : reply({}, 404);
  };
  const [ollama, studio] = ['http://127.0.0.1:11434/v1', 'http://127.0.0.1:1234/v1'];
  const choices = await localChoices([ollama!, studio!, 'http://127.0.0.1:9/v1'], load);
  assert.deepEqual(choices, [{ id: 'qwen3:8b', name: 'qwen3:8b', at: ollama }, { id: 'openai/gpt-oss-20b', name: 'GPT-OSS 20B', at: studio }]);
  assert.equal(await withRoom(choices[0]!, load), 'belegritter-qwen3:8b');
  assert.deepEqual(asked.at(-1), ['/api/create', { model: 'belegritter-qwen3:8b', from: 'qwen3:8b', parameters: { num_ctx: 32_768 }, stream: false }]);
  assert.equal(await withRoom(choices[1]!, load), 'openai/gpt-oss-20b', 'LM Studio stellt der Nutzer selbst ein');
});

test('aus früheren Runden gehen an Anthropic keine Gedanken mit, innerhalb einer Runde bleiben sie', async (t) => {
  const sent: { messages: { role: string; content: string | { type: string; thinking?: string }[] }[] }[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    const answer = wrapped.anthropic(sent.length === 1 ? { call: { name: 'zeigen', input: { was: 'ueberblick' } } } : { text: 'Zwanzig.' }) as { content: unknown[] };
    return reply({ ...answer, content: [...(sent.length === 1 ? [{ type: 'thinking', thinking: 'neu', signature: 'n' }] : []), ...answer.content] });
  });
  const early = [
    { role: 'assistant' as const, content: [{ type: 'reasoning' as const, text: 'alt', providerOptions: { anthropic: { signature: 'a' } } }, { type: 'tool-call' as const, toolCallId: 'a', toolName: 'zeigen', input: { was: 'ueberblick' } }] },
    { role: 'tool' as const, content: [{ type: 'tool-result' as const, toolCallId: 'a', toolName: 'zeigen', output: { type: 'json' as const, value: { offen: 20 } } }] },
    { role: 'assistant' as const, content: [{ type: 'reasoning' as const, text: 'nur gedacht', providerOptions: { anthropic: { signature: 'b' } } }] },
  ];
  await assistantWith(thinkingWith(mindAt('anthropic')))({ ...turn([]), before: [{ by: 'user', text: 'Was ist offen?' }, { steps: early }, { by: 'user', text: 'Und jetzt?' }] });
  const thoughts = sent.map(({ messages }) => messages.flatMap((m) => (typeof m.content === 'string' ? [] : m.content.flatMap((c) => c.thinking ?? []))));
  assert.deepEqual(thoughts, [[], ['neu']]);
  assert.ok(sent.every(({ messages }) => messages.every((m) => m.content.length > 0)), 'Leere Nachrichten nimmt Anthropic nicht an.');
});

test('schaltet Anthropic die Kennung für Sonnet und Opus ab, fragt er einmal ohne sie und ohne frühere Gedanken', async (t) => {
  const sent: { beta: string | null; body: { thinking?: unknown; messages: { role: string; content: { type: string }[] }[] } }[] = [];
  let stubborn = false;
  let refusal: string | undefined = 'Unexpected value(s) `thinking-binding-controls-2026-08-01` for the `anthropic-beta` header.';
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    sent.push({ beta: new Headers(init.headers).get('anthropic-beta'), body: JSON.parse(String(init.body)) });
    return refusal !== undefined && (stubborn || sent.length === 1 || !refusal.includes('thinking-binding')) ? reply({ type: 'error', error: { type: 'invalid_request_error', message: refusal } }, 400) : reply(wrapped.anthropic({ text: 'Gern.' }));
  });
  const messages = [
    { role: 'user' as const, content: 'Was ist offen?' },
    { role: 'assistant' as const, content: [{ type: 'reasoning' as const, text: '', providerOptions: { anthropic: { signature: 'x' } } }, { type: 'tool-call' as const, toolCallId: 'a', toolName: 'zeigen', input: {} }] },
    { role: 'tool' as const, content: [{ type: 'tool-result' as const, toolCallId: 'a', toolName: 'zeigen', output: { type: 'text' as const, value: '3' } }] },
  ];
  const ask = () => generateText({ model: thinkingWith({ provider: 'anthropic', model: 'claude-sonnet-5-6', key: 'k' }), messages, maxRetries: 0 });
  assert.equal((await ask()).text, 'Gern.');
  assert.equal(sent.length, 2);
  assert.deepEqual(sent.map(({ body }) => body.messages[1]!.content.map((c) => c.type)), [['thinking', 'tool_use'], ['tool_use']]);
  assert.match(sent[0]!.beta ?? '', /thinking-binding-controls/);
  assert.doesNotMatch(sent[1]!.beta ?? '', /thinking-binding-controls/);
  assert.deepEqual(sent[1]!.body.thinking, { type: 'adaptive' });
  // Auch ein abgelehnter Gedanke nennt die Kennung.
  sent.length = 0;
  refusal = 'messages.1.content.0: Invalid `signature` in `thinking` block. The block is bound to a different conversation. That setting requires the `thinking-binding-controls-2026-08-01` value in the `anthropic-beta` header.';
  assert.equal((await ask()).text, 'Gern.');
  assert.deepEqual(sent.map(({ body }) => body.messages[1]!.content.map((c) => c.type)), [['thinking', 'tool_use'], ['tool_use']]);
  // Hilft es nicht, bleibt es bei dem einen Versuch.
  sent.length = 0;
  stubborn = true;
  await assert.rejects(ask(), /Anthropic hat die Anfrage abgelehnt/);
  assert.equal(sent.length, 2);
  // Jede andere Ablehnung bleibt eine.
  for (refusal of ['max_tokens: Field required', 'Unexpected value(s) `files-api` for the `anthropic-beta` header.']) {
    sent.length = 0;
    await assert.rejects(ask(), /Anthropic hat die Anfrage abgelehnt/);
    assert.equal(sent.length, 1, refusal);
  }
});

test('wer mitten im Gespräch zu Mistral wechselt, bringt Aufrufe mit Kennungen mit, die Mistral annimmt', async (t) => {
  let body = '';
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => { body = String(init.body); return reply(wrapped.mistral({ text: 'Gern.' })); });
  const call = (toolCallId: string) => [
    { role: 'assistant' as const, content: [{ type: 'tool-call' as const, toolCallId, toolName: 'zeigen', input: { was: 'ueberblick' } }] },
    { role: 'tool' as const, content: [{ type: 'tool-result' as const, toolCallId, toolName: 'zeigen', output: { type: 'json' as const, value: { offen: 20 } } }] },
  ];
  const before = [{ by: 'user' as const, text: 'Wie viel ist offen?' }, { steps: [...call('toolu_01AbCdEfGh'), ...call('a1B2c3D4e')] }, { by: 'user' as const, text: 'Danke' }];
  await assistantWith(thinkingWith(mindAt('mistral')))({ ...turn([]), before });
  const { messages } = JSON.parse(body) as { messages: { tool_calls?: { id: string }[]; tool_call_id?: string }[] };
  const calls = messages.flatMap((m) => m.tool_calls?.map((c) => c.id) ?? []), results = messages.flatMap((m) => m.tool_call_id ?? []);
  assert.deepEqual(results, calls);
  assert.match(calls[0]!, /^[A-Za-z0-9]{9}$/);
  assert.equal(calls[1], 'a1B2c3D4e', 'die eigenen Kennungen von Mistral bleiben');
});

test('wann es nach dem Tageslimit weitergeht, sagt er in der Uhrzeit dieses Rechners', () => {
  const late = new Date(2026, 11, 28, 23, 9, 8);
  assert.equal(againAt(110 * 60_000 + 52_000, late), 'Weiter geht es morgen um 1:00 Uhr.');
  assert.equal(againAt(30_000, late), 'Weiter geht es um 23:10 Uhr.');
  assert.equal(againAt(4 * 24 * 3_600_000, late), 'Weiter geht es am 01.01.2027 um 23:10 Uhr.');
  for (const unknown of [undefined, 90 * 24 * 3_600_000]) assert.equal(againAt(unknown, late), undefined);
});

test('OpenRouter: Bezahlte Modelle laufen nur bei Firmen, die nichts sammeln, und ein aufgebrauchtes Tageslimit wartet niemand ab', async (t) => {
  const bodies: { provider?: unknown; models?: string[] }[] = [], free = mindAt('openrouter'), waits: (number | undefined)[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body)) as object); return reply(chat({ text: 'Gern.' })); });
  for (const model of [free.model, 'openai/gpt-6.2-sol']) await assistantWith(thinkingWith({ ...free, model }))(turn([]));
  assert.deepEqual(bodies.map((b) => b.provider), [undefined, { data_collection: 'deny' }]);
  assert.equal(bodies[0]!.models?.[0], free.model);
  assert.equal(bodies[0]!.models.length, 3, 'mehr nimmt OpenRouter nicht an');
  assert.ok(bodies[0]!.models.every((m) => m.endsWith(':free')), 'nie weicht es auf ein bezahltes aus');
  assert.equal(bodies[1]!.models, undefined);
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 429, headers: { 'content-type': 'application/json', 'x-ratelimit-reset': String(Date.now() + 3_600_000) } }));
  await assert.rejects(assistantWith(thinkingWith(free, { steadily: async (work, _trouble, waitOf) => { try { return await work(); } catch (error) { waits.push(waitOf?.(error)); throw error; } } }))(turn([])), /kostenlosen Anfragen gerade aufgebraucht\. Weiter geht es (?:morgen )?um \d{1,2}:\d\d Uhr\./);
  assert.ok(waits[0]! > 3_500_000);
  t.mock.method(globalThis, 'fetch', async () => reply({ error: { message: 'Provider returned error', code: 429, metadata: { raw: 'x is temporarily rate-limited upstream.', limit_source: 'upstream_provider_shared_pool' } } }, 429));
  await assert.rejects(assistantWith(thinkingWith(free))(turn([])), /gerade überlaufen/);
});

test('OpenRouter: Die Liste sieht jeder, deshalb gilt der Schlüssel erst nach der Frage nach ihm', async () => {
  const mind = mindAt('openrouter'), seen: string[] = [];
  const load = (status: number): typeof fetch => async (url) => { const { pathname } = new URL(String(url)); seen.push(pathname); return pathname.endsWith('/key') ? reply({ data: {} }, status) : reply({ data: [{ id: mind.model }] }); };
  await checkMind(mind, load(200));
  assert.deepEqual(seen, ['/api/v1/key', '/api/v1/models']);
  await assert.rejects(checkMind(mind, load(401)), /kennt diesen Schlüssel nicht/);
});

test('OpenRouter: Anmelden im Browser bringt den Schlüssel, ein Nein bringt keinen', async () => {
  let asked: URL | undefined, sent: Record<string, string> = {};
  const browser = (values: (state: string) => Record<string, string>) => (address: string) => { asked = new URL(address); const back = new URL(asked.searchParams.get('callback_url')!); assert.equal(back.hostname, 'localhost'); void realFetch(`http://127.0.0.1:${back.port}/?${new URLSearchParams(values(asked.searchParams.get('state')!))}`).then((r) => r.text()); };
  const load: typeof fetch = async (_url, init) => { sent = JSON.parse(String(init!.body)) as Record<string, string>; return reply({ key: 'sk-or-1' }); };
  assert.equal(await signInToOpenRouter(browser((state) => ({ state, code: 'c1' })), { load }), 'sk-or-1');
  assert.equal(createHash('sha256').update(sent.code_verifier!).digest('base64url'), asked!.searchParams.get('code_challenge'));
  assert.equal(sent.code, 'c1');
  // Eine kaputte Adresse, wie sie jedes Programm auf dem Rechner schicken kann, beendet weder die Anmeldung noch den Belegritter.
  const knocking = (address: string) => {
    const back = new URL(new URL(address).searchParams.get('callback_url')!), state = back.searchParams.get('state') ?? new URL(address).searchParams.get('state');
    const knock = request({ host: '127.0.0.1', port: back.port, path: '//' }, (answer) => { answer.resume(); assert.equal(answer.statusCode, 404); void realFetch(`http://127.0.0.1:${back.port}/?${new URLSearchParams({ ...(state ? { state } : {}), code: 'c2' })}`); });
    knock.end();
  };
  assert.equal(await signInToOpenRouter(knocking, { load }), 'sk-or-1');
  const never: typeof fetch = async () => assert.fail('ohne Erlaubnis wird nichts eingetauscht');
  await assert.rejects(signInToOpenRouter(browser(() => ({})), { load: never, waitMs: 200 }), /zu lange/, 'eine Rückkehr ohne Losungswort beendet nichts');
  await assert.rejects(signInToOpenRouter(browser((state) => ({ state, error: 'access_denied' })), { load: never }), /nicht erlaubt/);
  await assert.rejects(signInToOpenRouter(browser((state) => ({ state, code: 'c1' })), { load: async () => reply({ error: 'x' }, 403) }), /keinen Schlüssel gegeben/);
});

test('ChatGPT: Die Anfrage hat die Form, die OpenAI für ein Abo verlangt, und die Antwort gilt erst, wenn sie vollständig ist', async (t) => {
  type Body = { store: unknown; stream: unknown; max_output_tokens?: unknown; input: { role?: string; type?: string; namespace?: string }[]; tools: { type: string; name: string; tools: { type: string; name: string }[] }[] };
  const bodies: Body[] = [], mind = mindAt('chatgpt'), parts = (answer: Answer) => (wrapped.chatgpt(answer) as { output: unknown[] }).output;
  const answers = [{ call: { name: 'zeigen', input: { was: 'ueberblick', nurNachsehen: false } } }, { text: 'Es sind 20.' }];
  // Manchmal stehen die Teile nur einzeln da, und der Abschluss ist leer.
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body)) as Body); const answer = answers.shift()!; return pieces({ type: 'response.output_item.done', output_index: 0, item: parts(answer)[0] }, { type: 'response.completed', response: { ...wrapped.chatgpt(answer) as object, output: [] } }); });
  assert.equal(await assistantWith(thinkingWith(mind, { ledger: { begin: () => 1, finish: () => {}, key: async () => pass({ access: 'neu' }) } }))(turn([])), 'Es sind 20.');
  for (const { store, stream, input, tools } of bodies) {
    assert.deepEqual([store, stream, tools.length, tools[0]!.type], [false, true, 1, 'namespace']);
    assert.ok(tools[0]!.tools.some((tool) => tool.type === 'function' && tool.name === 'zeigen'));
    assert.equal(input.some((item) => item.role === 'system'), false);
  }
  assert.equal(bodies[1]!.input.find((item) => item.type === 'function_call')!.namespace, bodies[1]!.tools[0]!.name, 'der Aufruf findet zu seiner Gruppe zurück');
  await generateText({ model: thinkingWith(mind), prompt: 'x', maxOutputTokens: 5 }).catch(() => {});
  assert.equal(bodies.at(-1)!.max_output_tokens, undefined);

  const fails = (code: string) => { let tries = 0; t.mock.method(globalThis, 'fetch', async () => pieces({ type: 'response.failed', response: { error: { code, message: 'x' } } })); return { tries: () => tries, ask: () => assistantWith(thinkingWith(mind, { steadily: async (work) => { try { return await work(); } catch (error) { tries++; throw error; } } }))(turn([])) }; };
  const empty = fails('subscription_sharing_usage_limit_exceeded'), busy = fails('subscription_sharing_usage_unavailable');
  await assert.rejects(busy.ask(), /überlastet/);
  assert.equal(busy.tries(), 1, 'das kann bald wieder gehen');
  fails('subscription_sharing_usage_limit_exceeded');
  await assert.rejects(empty.ask(), /Abo bei ChatGPT gibt gerade nicht mehr her\. Unter chatgpt\.com\/settings\/usage/);
  assert.equal(empty.tries(), 0, 'gegen ein verbrauchtes Abo hilft kein Warten');
  await assert.rejects(fails('subscription_sharing_user_not_eligible').ask(), /darf ich hier nicht benutzen/);
  t.mock.method(globalThis, 'fetch', async () => pieces({ type: 'response.output_item.done', output_index: 0, item: parts({ text: 'Halb' })[0] }));
  await assert.rejects(assistantWith(thinkingWith(mind))(turn([])), /überlastet/, 'eine abgerissene Antwort ist keine');
});

test('ChatGPT: Jede Anfrage eines Gesprächs trägt dieselbe Kennung, große gehen gepackt hinaus, und zu große werden nicht wiederholt', async () => {
  const sent: { headers: Headers; body: unknown }[] = [];
  let status = 200;
  const send = throughPlan(async (_url, init) => { sent.push({ headers: new Headers(init!.headers), body: init!.body }); return status === 200 ? pieces({ type: 'response.completed', response: { output: [{}] } }) : new Response('upstream connect error', { status }); }, async () => 'a');
  const ask = (text: string) => send('https://api.openai.com/v1/responses', { method: 'POST', body: JSON.stringify({ input: text }) });
  await ask('kurz');
  const long = 'Beleg '.repeat(200_000);
  await ask(long);
  const [small, big] = sent, session = small!.headers.get('session-id');
  assert.ok(session);
  for (const { headers } of sent) assert.deepEqual(['session-id', 'thread-id', 'x-client-request-id'].map((name) => headers.get(name)), [session, session, session]);
  assert.deepEqual([small!.headers.get('content-encoding'), big!.headers.get('content-encoding')], [null, 'zstd']);
  const { input, prompt_cache_key } = JSON.parse(zstdDecompressSync(big!.body as Uint8Array).toString('utf8')) as { input: string; prompt_cache_key: string };
  assert.deepEqual([input, prompt_cache_key], [long, session]);
  status = 503;
  assert.equal((await ask(long)).status, 503, 'gepackt war sie klein genug, dann ist OpenAI überlastet');
  const { status: tooBig } = await ask(randomBytes(1_200_000).toString('base64'));
  assert.equal(tooBig, 413);
});

test('ChatGPT: Enthält das Abo das gewählte Modell nicht, nimmt er das erste, das OpenAI anbietet', async () => {
  const load: typeof fetch = async () => reply({ models: [{ slug: 'intern', visibility: 'hide' }, { slug: 'nur-dort', visibility: 'list', supported_in_api: false }, { slug: 'gpt-6-luna', visibility: 'list' }] });
  assert.equal(await checkMind(mindAt('chatgpt'), load), 'gpt-6-luna');
  await assert.rejects(checkMind(mindAt('chatgpt'), async () => reply({ models: [] })), /kein Modell/);
});

test('ChatGPT: Die Anmeldung zählt nur, wenn die Antwort echt ist und das Abo freigegeben wurde', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const scope = 'openid resource.invoke chatgpt.tokens.use.direct';
  let asked = new URLSearchParams(), sent = new URLSearchParams();
  const open = (more: Record<string, string> = { client_id: 'oaiapp_1' }) => (address: string) => { const url = new URL(address); assert.equal(url.origin + url.pathname, 'https://auth.openai.com/api/accounts/authorize'); asked = url.searchParams; void realFetch(`${asked.get('redirect_uri')!}?${new URLSearchParams({ state: asked.get('state')!, code: 'c1', ...more })}`).then((r) => r.text()); };
  const load = (claims: object = {}, tokens: object = {}): typeof fetch => async (url, init) => {
    if (String(url).endsWith('/jwks.json')) return reply({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k' }] });
    sent = new URLSearchParams(String(init!.body));
    const signed = `${encode({ alg: 'RS256', kid: 'k' })}.${encode({ iss: 'https://auth.openai.com', aud: 'oaiapp_1', sub: 'user-1', nonce: asked.get('nonce'), exp: Date.now() / 1000 + 60, ...claims })}`;
    return reply({ access_token: 'a1', refresh_token: 'r1', id_token: `${signed}.${sign('RSA-SHA256', Buffer.from(signed), privateKey).toString('base64url')}`, expires_in: 3600, scope, ...tokens });
  };
  const key = await signInToChatGpt(open(), { load: load() });
  const { until, host, ...rest } = JSON.parse(key) as { until: number; host: string };
  assert.deepEqual(rest, { client: 'oaiapp_1', subject: 'user-1', access: 'a1', refresh: 'r1' });
  assert.ok(until > Date.now() + 3_500_000);
  assert.deepEqual([asked.get('client_id'), asked.get('agent_name_hint'), asked.get('ext_agent_host_id'), new URL(asked.get('redirect_uri')!).pathname], ['dynamic_agent_client', 'Belegritter', host, '/auth/callback']);
  assert.deepEqual([sent.get('client_id'), sent.get('redirect_uri'), createHash('sha256').update(sent.get('code_verifier')!).digest('base64url')], ['oaiapp_1', asked.get('redirect_uri'), asked.get('code_challenge')]);
  // Beim nächsten Mal kennt OpenAI den Belegritter schon.
  const known = { host, client: 'oaiapp_1', subject: 'user-1' };
  await signInToChatGpt(open({}), { load: load(), known });
  assert.deepEqual([asked.get('client_id'), asked.get('agent_name_hint'), asked.get('ext_agent_host_id')], ['oaiapp_1', null, host]);
  await assert.rejects(signInToChatGpt(open({ client_id: 'oaiapp_2' }), { load: load(), known }), /nicht eingetragen/);
  await assert.rejects(signInToChatGpt(open({}), { load: load({ sub: 'user-2' }), known }), /anderes ChatGPT-Konto/);
  await assert.rejects(signInToChatGpt(open({}), { load: load() }), /nicht eingetragen/);
  for (const claims of [{ nonce: 'fremd' }, { aud: 'anderer' }, { iss: 'https://example.com' }, { exp: 1 }]) await assert.rejects(signInToChatGpt(open(), { load: load(claims) }), /passt nicht zu dieser Anmeldung/);
  await assert.rejects(signInToChatGpt(open(), { load: load({}, { id_token: `${encode({ alg: 'none' })}.${encode({ sub: 'user-1' })}.` }) }), /passt nicht zu dieser Anmeldung/);
  await assert.rejects(signInToChatGpt(open(), { load: load({}, { scope: 'openid' }) }), /Abo darf ich noch nicht benutzen/);
});

test('ChatGPT: Der Zugang wird erneuert, eine Störung ist kein Abmelden, und beim Trennen wird er ungültig', async () => {
  let sent = new URLSearchParams(), at = '';
  const load = (body: unknown, status = 200): typeof fetch => async (url, init) => { at = new URL(String(url)).pathname; sent = new URLSearchParams(String(init!.body)); return reply(body, status); };
  assert.deepEqual([isStale(pass()), isStale(pass({ until: Date.now() + 60_000 }))], [false, true]);
  const { access, refresh, client } = JSON.parse(await renewChatGpt(pass(), load({ access_token: 'a2', refresh_token: 'r2', expires_in: 3600 }))) as Record<string, unknown>;
  assert.deepEqual([access, refresh, client, sent.get('refresh_token'), sent.get('client_id')], ['a2', 'r2', 'oaiapp_1', 'r1', 'oaiapp_1']);
  await assert.rejects(renewChatGpt(pass(), load({ error: 'invalid_grant' }, 400)), SignedOut);
  await assert.rejects(renewChatGpt(pass(), load({}, 503)), (error: unknown) => !(error instanceof SignedOut));
  await assert.rejects(renewChatGpt('kaputt', load({})), SignedOut);
  await leaveChatGpt(pass(), load(''));
  assert.deepEqual([at, sent.get('token')], ['/api/accounts/oauth/revoke', 'r1']);
});

test('trennt der Nutzer den Anbieter, geht auch die Anfrage nicht mehr hinaus, die auf den nächsten Versuch wartet', async (t) => {
  let sent = 0;
  const off = new AbortController(), offline = async (_url: unknown, init?: RequestInit) => { init?.signal?.throwIfAborted(); sent++; return reply({ error: { message: 'überlastet' } }, 503); };
  t.mock.method(globalThis, 'fetch', offline);
  const twice: Parameters<typeof thinkingWith>[1] = { ledger: { begin: () => 1, finish: () => {}, signal: off.signal }, steadily: async (ask) => { try { return await ask(); } catch { off.abort(new Error('Der Assistent ist ausgeschaltet.')); return ask(); } } };
  await assert.rejects(assistantWith(thinkingWith(mindAt('mistral'), twice))(turn([])), /ausgeschaltet/);
  assert.equal(sent, 1);
});

test('ein fremdes Programm auf demselben Port nimmt niemandem die Auswahl', async (t) => {
  const at = await serveLocally(t, (_req, res) => { res.setHeader('content-type', 'text/html').end('<!doctype html><title>Etwas anderes</title>'); });
  assert.deepEqual(await localChoices([`${at}/v1`], realFetch), []);
});

test('was über den Betrieb in der Anleitung steht, zeigt auch das Protokoll', () => {
  const user = { role: 'user' as const, content: [{ type: 'text' as const, text: 'Hallo' }] };
  const sent = messagesIn([{ role: 'system', content: `Du bist der Belegritter.${aboutBusiness}Ich bin Hebamme.` }, user]);
  assert.deepEqual(sent, ['Über deinen Betrieb: Ich bin Hebamme.', 'Du und der Belegritter: Hallo']);
  assert.equal(gistOf(sent.join('\n\n')), 'Hallo');
  assert.equal(messagesIn([{ role: 'system', content: 'Du bist der Belegritter.' }, user]).length, 1);
});
