import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lasting, troubles } from '../scripts/checkFreeAi.ts';
import { openRouterModels } from '../src/agent/openRouterModels.ts';

const { free, instead, paid } = openRouterModels, all = [free, ...instead, ...Object.values(paid)];
const good = { supported_parameters: ['tools'], uptime_last_30m: 99, pricing: { prompt: '0', completion: '0' } };
const router = ({ ids = all as string[], endpoint = good as object, answer = { tool_calls: [{ function: { name: 'belege_zaehlen' } }] } as object, status = 200, error = undefined as object | undefined } = {}, asked: string[] = []): typeof fetch => async (url, init) => {
  const { pathname } = new URL(String(url));
  if (init?.method === 'POST') { asked.push(String(init.body)); return Response.json({ choices: [{ message: answer }], error }, { status }); }
  return Response.json(pathname.endsWith('/models') ? { data: ids.map((id) => ({ id })) } : { data: { endpoints: [endpoint] } });
};

test('die kostenlose KI: gemeldet wird, was neuen Nutzern den Anfang verdirbt', async () => {
  const asked: string[] = [];
  assert.deepEqual(await troubles(undefined, router({}, asked)), []);
  assert.equal(asked.length, 0, 'ohne Schlüssel keine Frage');
  assert.deepEqual(await troubles('k', router({}, asked)), []);
  assert.equal(asked.length, 1);
  assert.match((await troubles(undefined, router({ ids: all.slice(1) }))).join(), /gibt es bei OpenRouter nicht mehr/);
  assert.match((await troubles(undefined, router({ endpoint: { ...good, supported_parameters: [] } }))).join(), /keine Werkzeuge/);
  assert.match((await troubles(undefined, router({ endpoint: { ...good, pricing: { prompt: '0.000001', completion: '0' } } }))).join(), /kostet jetzt/);
  assert.match((await troubles(undefined, router({ endpoint: { ...good, uptime_last_30m: 3 } }))).join(), /nur 3 von 100/);
  assert.deepEqual(await troubles(undefined, router({ endpoint: { ...good, uptime_last_30m: null } })), []);
  assert.match((await troubles('k', router({ answer: { content: 'Keine Ahnung.' } }))).join(), /benutzt aber das Werkzeug nicht/);
  assert.match((await troubles('k', router({ status: 502 }))).join(), /antwortet mit 502/);
  assert.deepEqual(await troubles('k', router({ status: 429 })), [], 'das eigene Tageslimit ist kein Ausfall');
  assert.match((await troubles('k', router({ status: 429, error: { metadata: { limit_source: 'upstream_provider_shared_pool' } } }))).join(), /überlaufen/);
});

test('die kostenlose KI: ein kurzer Aussetzer wird nicht gemeldet, ein bleibender schon', async () => {
  const answers = [['weg'], []];
  assert.deepEqual(await lasting(async () => answers.shift()!, 3, 1), []);
  assert.deepEqual(await lasting(async () => { throw new Error('fetch failed'); }, 2, 1), ['OpenRouter ist nicht erreichbar: fetch failed']);
});
