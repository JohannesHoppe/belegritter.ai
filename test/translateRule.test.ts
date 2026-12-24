import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { localModel } from '../src/agent/localModel.ts';
import { translateRule } from '../src/agent/translateRule.ts';

const categories = ['Telekommunikation', 'Privatentnahmen', 'Porto'];
const base = { wish: '', kind: 'kategorie', title: 'Regel', suppliers: [], fuelStation: false, words: [], amountIs: 'egal', amountEuro: 0, category: '', dueDay: 0 };

/** Ein gespieltes Modell auf diesem Rechner: antwortet, was der Test vorgibt, und merkt sich jede Anfrage. */
async function played(t: TestContext, answer: object, second: object = {}) {
  const requests: string[] = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(body);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: '1', object: 'chat.completion', created: 0, model: 'gespielt', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(requests.length === 1 ? { ...base, ...answer } : second) } }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return { requests, model: localModel(`http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, 'gespielt') };
}

test('die vier Beispielsätze werden zu Regeln', async (t) => {
  const cases: [string, object, object][] = [
    ['Neue Regel: Rechnungen von der Telekom sind immer Telekommunikation.', { suppliers: ['Telekom'], category: 'Telekommunikation' },
      { type: 'book', when: { suppliers: ['Telekom'] }, category: 'Telekommunikation', autonomous: false }],
    ['Amazon über 100 € nicht automatisch buchen, sondern mir vorlegen.', { kind: 'vorlegen', suppliers: ['Amazon'], amountIs: 'ueber', amountEuro: 100 },
      { type: 'ask', when: { suppliers: ['Amazon'], fromCents: 10001 } }],
    ['Das Finanzamt muss spätestens am 10. des Monats überwiesen sein.', { kind: 'frist', suppliers: ['Finanzamt'], dueDay: 10 }, { type: 'expect', payees: ['Finanzamt'], dueDay: 10 }],
  ];
  for (const [sentence, answer, expected] of cases) {
    const { model, requests } = await played(t, answer);
    const text = sentence.replace('Neue Regel: ', '');
    assert.deepEqual(await translateRule(sentence, categories, model), { name: 'Regel', text, ...expected });
    assert.equal(requests.length, 1);
    const sent = JSON.parse(requests[0]!);
    assert.equal(sent.messages.length, 2, 'nur Anleitung und Satz');
    assert.equal(sent.messages[1].content, text);
  }
  const post = await played(t, { suppliers: ['Deutsche Post'], category: 'Porto' });
  const inflected = await translateRule('Belege von der Deutschen Post sind Porto', categories, post.model);
  assert.ok(inflected.type === 'book' && inflected.when.suppliers?.[0] === 'Deutsche Post');
  const { model } = await played(t, { fuelStation: true, words: ['Tankquittung'], amountIs: 'unter', amountEuro: 10, category: 'privat' });
  const rule = await translateRule('Tankquittung unter 10 € immer als privat buchen', categories, model);
  assert.ok(rule.type === 'book' && rule.when.suppliers?.includes('Aral') && rule.when.toCents === 999 && rule.when.words === undefined && rule.category === 'Privatentnahmen');
  const narrow = await played(t, { suppliers: ['Deutsche Post'], words: ['Belege', 'Porto', 'Briefmarken'], category: 'Porto' });
  const post2 = await translateRule('Belege von der Deutschen Post für Briefmarken sind Porto', categories, narrow.model);
  assert.deepEqual(post2.type === 'book' && post2.when.words, ['Briefmarken'], 'Belegart und Kategorie sind keine Bedingung');
});

test('eine umschriebene Kategorie sucht ein zweiter Aufruf, nur mit diesen Worten', async (t) => {
  const { model, requests } = await played(t, { suppliers: ['Turmfunk'], category: 'Handy' }, { category: 'Telekommunikation' });
  const rule = await translateRule('Turmfunk ist mein Handy', categories, model);
  assert.ok(rule.type === 'book' && rule.category === 'Telekommunikation');
  const [first, second] = requests.map((r) => JSON.parse(r).messages);
  assert.ok(!first[0].content.includes('Privatentnahmen'), 'der erste Aufruf kennt die Liste nicht');
  assert.equal(second[1].content, 'Handy');
  const invented = await played(t, { suppliers: ['Turmfunk'], category: 'Porto' }, { category: 'Telekommunikation' });
  const corrected = await translateRule('Turmfunk ist mein Handy', categories, invented.model);
  assert.ok(corrected.type === 'book' && corrected.category === 'Telekommunikation', 'eine erfundene Kategorie zählt nicht');
  assert.equal(JSON.parse(invented.requests[1]!).messages[1].content, 'ist mein Handy');
  const none = await played(t, { suppliers: ['Turmfunk'], category: 'Handy' }, { category: 'keine davon' });
  await assert.rejects(translateRule('Turmfunk ist mein Handy', categories, none.model), /keine passende Kategorie/);
});

test('ein wörtlicher Teil des Namens genügt, wenn er eindeutig ist', async (t) => {
  const { model, requests } = await played(t, { suppliers: ['Burgdruck'], words: ['Visitenkarten'], category: '' }, { category: 'Miete/Pacht' });
  const rule = await translateRule('Rechnungen von Burgdruck sind Visitenkarten', ['Geschäftspapier/Visitenkarten', 'Miete/Pacht', 'Miete, Garage'], model);
  assert.ok(rule.type === 'book' && rule.category === 'Geschäftspapier/Visitenkarten' && rule.when.words === undefined);
  assert.equal(requests.length, 1);
  const rent = await played(t, { suppliers: ['Burgdruck'], category: 'Miete' }, { category: 'Miete/Pacht' });
  await translateRule('Burgdruck ist Miete', ['Miete/Pacht', 'Miete, Garage'], rent.model);
  assert.equal(rent.requests.length, 2, 'bei zweien wählt das Modell');
});

test('was das Modell erfindet oder vergisst, wird abgelehnt', async (t) => {
  const cases: [string, object, RegExp][] = [
    ['Hallo', { kind: 'unklar' }, /weder eine Kategorie/],
    ['Rechnungen von Turmfunk sind Porto', { suppliers: ['Telekom'], category: 'Porto' }, /„Telekom“ steht nicht/],
    ['Turmfunk über 100 € vorlegen', { kind: 'vorlegen', suppliers: ['Turmfunk'], amountIs: 'ueber', amountEuro: 1000 }, /Betrag steht nicht/],
    ['Turmfunk über 100 € vorlegen', { kind: 'vorlegen', suppliers: ['Turmfunk'] }, /nennt einen Betrag/],
    ['Turmfunk ist Hosting', { suppliers: ['Turmfunk'], category: 'Hosting' }, /schema|keine passende/i],
    ['Turmfunk ist Hosting', { suppliers: ['Turmfunk'], category: 'Porto' }, /schema|keine passende/i],
    ['Turmfunk', { suppliers: ['Turmfunk'] }, /sagt nicht, was/],
    ['Finanzamt pünktlich', { kind: 'frist', suppliers: ['Finanzamt'], dueDay: 10 }, /Tag im Monat/],
    ['Alles ist Porto', { category: 'Porto' }, /jeden Beleg/],
  ];
  for (const [sentence, answer, message] of cases) await assert.rejects(translateRule(sentence, categories, (await played(t, answer)).model), message);
});

test('als lokal gilt nur, was auf diesem Rechner läuft', () => {
  for (const url of ['https://api.openai.com/v1', 'http://127.0.0.1.example.com/v1', 'http://192.168.1.5:11434/v1']) assert.throws(() => localModel(url, 'x'), /nicht auf diesem Rechner/);
  for (const name of ['gpt-oss:120b-cloud', 'glm-5:cloud']) assert.throws(() => localModel('http://localhost:11434/v1', name), /in der Cloud/);
});
