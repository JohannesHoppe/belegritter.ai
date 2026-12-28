import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { NotSent, PublicApi, type PublicApiOptions } from '../src/lexware/publicApi.ts';

async function start(t: TestContext, handler: (req: IncomingMessage, res: ServerResponse) => void, pace: PublicApiOptions = { pauseMs: 5, backoffMs: 5 }): Promise<PublicApi> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return new PublicApi('erfunden', { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, ...pace });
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

/** Merkt sich, wann die Anfragen ankamen, und nennt die Abstände in Millisekunden. */
function arrivals() {
  const at: number[] = [];
  return { note: () => { at.push(performance.now()); }, gaps: () => at.slice(1).map((time, i) => time - at[i]!) };
}
// Eine Uhr darf eine Spur zu früh gehen.
const slack = 5;

test('höchstens zwei Anfragen je Sekunde, ohne dass jemand etwas einstellt, auch nach einem Fehler', async (t) => {
  const { note, gaps } = arrivals();
  const api = await start(t, (req, res) => { note(); res.statusCode = req.url === '/fehler' ? 404 : 200; res.end('{}'); }, {});
  await Promise.all([api.get('/a'), assert.rejects(api.get('/fehler'), /404/), api.get('/b')]);
  assert.equal(gaps().length, 2);
  for (const gap of gaps()) assert.ok(gap >= 500 - slack, `nur ${gap} ms Abstand`);
});

test('nach 429 wartet er jedes Mal doppelt so lange und gibt nach vier Versuchen auf', async (t) => {
  const { note, gaps } = arrivals();
  const api = await start(t, (_, res) => { note(); res.statusCode = 429; res.end('{}'); }, { pauseMs: 0, backoffMs: 40 });
  await assert.rejects(api.get('/immer'), /überlastet.*429/);
  assert.equal(gaps().length, 3);
  for (const [i, wait] of [40, 80, 160].entries()) assert.ok(gaps()[i]! >= wait - slack, `Versuch ${i + 2} schon nach ${gaps()[i]} ms`);
});

test('die Angaben zu prüfen rät er nur, wenn Lexware sie ablehnt', async (t) => {
  let status = 406;
  const api = await start(t, (_, res) => { res.statusCode = status; res.end('{}'); });
  await assert.rejects(api.get('/x'), /\(Fehler 406\)\. Prüf bitte die Angaben/);
  for (status of [401, 404, 500]) await assert.rejects(api.get('/x'), (error: Error) => !/Angaben/.test(error.message));
});

test('ein Stopp beendet auch die Pause nach 429', async (t) => {
  const stop = new AbortController(), api = await start(t, (_, res) => { res.statusCode = 429; res.end('{}'); setTimeout(() => { stop.abort(new Error('Angehalten.')); }, 50); }, { pauseMs: 0, backoffMs: 30_000, signal: () => stop.signal });
  await assert.rejects(api.get('/immer'), NotSent);
});

test('einer Umleitung folgt er nicht, denn der Schlüssel gehört nur zu Lexware', async (t) => {
  const asked: (string | undefined)[] = [];
  const api = await start(t, (req, res) => { asked.push(req.url); if (req.url === '/hier') { res.statusCode = 302; res.setHeader('location', '/woanders'); } res.end('{}'); });
  await assert.rejects(api.get('/hier'));
  assert.deepEqual(asked, ['/hier']);
});

test('eine Datei kommt immer als Original, gleich ob PDF oder XML', async (t) => {
  const asked: [string | undefined, string | undefined][] = [];
  const api = await start(t, (req, res) => { asked.push([req.url, req.headers.accept]); res.end('<xml/>'); });
  assert.equal(Buffer.from(await api.download('d1')).toString(), '<xml/>');
  await api.download('r1', 'invoices');
  assert.deepEqual(asked, [['/files/d1', '*/*'], ['/invoices/r1/file', '*/*']]);
});

test('wartet bei 429 und versucht es erneut, gibt aber irgendwann auf', async (t) => {
  let count = 0;
  const api = await start(t, (req, res) => { count++; res.statusCode = req.url === '/immer' || count < 3 ? 429 : 200; res.end('{"ok":true}'); });
  assert.deepEqual(await api.put('/x', { a: 1 }), { ok: true });
  assert.equal(count, 3);
  await assert.rejects(api.get('/immer'), /überlastet.*429/);
});

test('eine Ablehnung nennt das Feld, an dem es lag', async (t) => {
  const api = await start(t, (_, res) => { res.statusCode = 406; res.end('{"IssueList":[{"i18nKey":"missing_entity","source":"voucherNumber","type":"validation_failure"}]}'); });
  await assert.rejects(api.put('/vouchers/1', {}), /nimmt das so nicht an \(Fehler 406\)\. Abgelehnt wegen voucherNumber \(missing_entity\)\./);
});

test('ein Serverfehler beim Schreiben wird nicht wiederholt und verrät keinen Inhalt', async (t) => {
  let count = 0;
  const api = await start(t, (_, res) => { count++; res.statusCode = count === 1 ? 500 : 200; res.end('{"geheim":"Lieferant"}'); });
  await assert.rejects(api.put('/vouchers/1?x=geheim', {}), (e: Error) => /selbst eine Störung.*500/.test(e.message) && !/geheim|vouchers/.test(e.message));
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
  await assert.rejects(api.get('/invoices/1'), /Schlüssel fehlt dafür vermutlich die Berechtigung.*403/);
  assert.equal(count, 1);
});

test('fehlt am Kunden die Rechnungsadresse, sagt er das auf Deutsch', async (t) => {
  const api = await start(t, (_, res) => { res.statusCode = 406; res.end('{"message":"Referenced contact needs to have exactly one billing address, but 0 addresses were found."}'); });
  await assert.rejects(api.post('/invoices', {}), /genau eine Rechnungsadresse/);
});
