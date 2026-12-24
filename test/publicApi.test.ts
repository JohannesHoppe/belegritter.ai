import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { PublicApi } from '../src/lexware/publicApi.ts';

async function start(t: TestContext, handler: (req: IncomingMessage, res: ServerResponse) => void): Promise<PublicApi> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return new PublicApi('erfunden', { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, pauseMs: 5, backoffMs: 5 });
}

test('sendet eine Anfrage nach der anderen, mit Schlüssel', async (t) => {
  let running = 0;
  let most = 0;
  const api = await start(t, (req, res) => {
    most = Math.max(most, ++running);
    setTimeout(() => { running--; res.end(JSON.stringify({ path: req.url, auth: req.headers.authorization })); }, 10);
  });
  const answers = await Promise.all(['/a', '/b', '/c'].map((p) => api.get<object>(p)));
  assert.deepEqual(answers, ['/a', '/b', '/c'].map((path) => ({ path, auth: 'Bearer erfunden' })));
  assert.equal(most, 1);
});

test('wartet bei 429 und versucht es erneut, gibt aber irgendwann auf', async (t) => {
  let count = 0;
  const api = await start(t, (req, res) => { count++; res.statusCode = req.url === '/immer' || count < 3 ? 429 : 200; res.end('{"ok":true}'); });
  assert.deepEqual(await api.put('/x', { a: 1 }), { ok: true });
  assert.equal(count, 3);
  await assert.rejects(api.get('/immer'), /mit 429/);
});

test('eine Ablehnung nennt das Feld, an dem es lag', async (t) => {
  const api = await start(t, (_, res) => { res.statusCode = 406; res.end('{"IssueList":[{"i18nKey":"missing_entity","source":"voucherNumber","type":"validation_failure"}]}'); });
  await assert.rejects(api.put('/vouchers/1', {}), /mit 406\. Abgelehnt wegen voucherNumber \(missing_entity\)\./);
});

test('ein Serverfehler beim Schreiben wird nicht wiederholt und verrät keinen Inhalt', async (t) => {
  let count = 0;
  const api = await start(t, (_, res) => { count++; res.statusCode = count === 1 ? 500 : 200; res.end('{"geheim":"Lieferant"}'); });
  await assert.rejects(api.put('/vouchers/1?x=geheim', {}), (e: Error) => e.message === 'Lexware antwortet auf PUT /vouchers/1 mit 500.');
  assert.equal(count, 1);
  await api.get('/danach');
});

test('lädt eine Datei als Beleg hoch', async (t) => {
  const api = await start(t, async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks).toString();
    const complete = req.url === '/files' && /name="type"\r\n\r\nvoucher/.test(body) && /filename="a\.jpg"\r\nContent-Type: image\/jpeg\r\n\r\nBILD/.test(body);
    res.end(JSON.stringify({ id: 'datei', voucherId: complete ? 'beleg' : 'unvollständig' }));
  });
  assert.equal((await api.upload(new Uint8Array(Buffer.from('BILD')), 'a.jpg', 'image/jpeg')).voucherId, 'beleg');
});

test('fehlende Berechtigung wird verständlich gemeldet und nicht wiederholt', async (t) => {
  let count = 0;
  const api = await start(t, (_, res) => { count++; res.statusCode = 403; res.end('{}'); });
  await assert.rejects(api.get('/invoices/1'), /403\. Dem API-Schlüssel fehlt vermutlich die Berechtigung/);
  assert.equal(count, 1);
});
