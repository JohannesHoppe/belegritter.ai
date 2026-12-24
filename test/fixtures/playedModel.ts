import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { TestContext } from 'node:test';
import { localModel } from '../../src/agent/localModel.ts';

/** Ein gespieltes Modell auf diesem Rechner: antwortet, was der Test vorgibt, und merkt sich jede Anfrage. */
export async function playedModel(t: TestContext, answer: (request: number) => object) {
  const requests: string[] = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(body);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: '1', object: 'chat.completion', created: 0, model: 'gespielt', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(answer(requests.length)) } }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return { requests, model: localModel(`http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, 'gespielt') };
}
