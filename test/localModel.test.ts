import { generateText } from 'ai';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localModel } from '../src/agent/localModel.ts';
import { playedModel, serveLocally } from './fixtures/playedModel.ts';

test('als lokal gilt nur, was auf diesem Rechner läuft', () => {
  for (const url of ['https://api.openai.com/v1', 'http://127.0.0.1.example.com/v1', 'http://192.168.1.5:11434/v1']) assert.throws(() => localModel(url, 'x'), /nicht auf diesem Rechner/);
  for (const name of ['gpt-oss:120b-cloud', 'glm-5:cloud', 'glm-5:Cloud']) assert.throws(() => localModel('http://localhost:11434/v1', name), /in der Cloud/);
});

test('einer Weiterleitung folgt die Anfrage nicht, auch nicht zu einem Modell, das antworten würde', async (t) => {
  const { address, requests } = await playedModel(t, () => ({}));
  let asked = 0;
  const forwarding = await serveLocally(t, (req, res) => { asked++; res.writeHead(307, { location: address + req.url }).end(); });
  await assert.rejects(generateText({ model: localModel(`${forwarding}/v1`, 'x'), prompt: 'Turmfunk ist Porto', maxRetries: 0 }));
  assert.deepEqual([asked, requests], [1, []]);
});
