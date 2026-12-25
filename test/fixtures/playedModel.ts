import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { TestContext } from 'node:test';
import { localModel } from '../../src/agent/localModel.ts';

/** Startet einen Server nur für diesen Rechner und nur für diesen Test. */
export async function serveLocally(t: TestContext, listener: RequestListener): Promise<string> {
  const server = createServer(listener);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** Alles, was eine Anfrage an das Modell enthält. Kommt eine Angabe oder Nachricht dazu, scheitert der Test. */
export function sentTo(request: string): { instructions: string; prompt: string } {
  const body = JSON.parse(request) as { messages: { role: string; content: string }[] };
  assert.deepEqual(Object.keys(body).sort(), ['messages', 'model', 'response_format', 'temperature']);
  assert.deepEqual(body.messages.map((m) => [Object.keys(m).sort().join(), m.role]), [['content,role', 'system'], ['content,role', 'user']]);
  return { instructions: body.messages[0]!.content, prompt: body.messages[1]!.content };
}

/** Ein gespieltes Modell auf diesem Rechner: antwortet, was der Test vorgibt, und merkt sich jede Anfrage. */
export async function playedModel(t: TestContext, answer: (request: number) => object) {
  const requests: string[] = [];
  const address = await serveLocally(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(body);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: '1', object: 'chat.completion', created: 0, model: 'gespielt', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(answer(requests.length)) } }] }));
  });
  return { requests, address, model: localModel(`${address}/v1`, 'gespielt') };
}
