import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { newPair } from '../src/remote/channel.ts';
import { phonePath, newPhoneAccess, PhoneHost, type Local, type PhoneAccess } from '../src/remote/host.ts';
import { PhoneLine, readCode } from '../src/remote/phone.ts';
import { relay } from '../vermittler/server.ts';

async function until(done: () => boolean) { for (let i = 0; i < 300 && !done(); i++) await sleep(10); assert.ok(done(), 'nicht rechtzeitig'); }

async function setUp(t: TestContext, local: Local = () => Promise.resolve(Response.json({ ok: true }))) {
  const server = relay({ beat: 50 }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, passed: string[] = [];
  let access = await newPhoneAccess();
  const listening = (get: PhoneAccess) => new PhoneHost({ relay: address, access: get, keep: (a) => { access = a; return Promise.resolve(); }, local, today: () => '2026-12-29', retryMs: 20 });
  const host = listening(access);
  void host.run();
  t.after(() => { host.close(); server.close(); server.closeAllConnections(); });
  await until(() => host.online);
  /** Was der Vermittler zu sehen bekommt. */
  const spy: typeof fetch = async (url, init) => { if (typeof init?.body === 'string') passed.push(init.body); return fetch(url, init); };
  const own = await newPair();
  const connect = (code?: string, pair = own) => {
    const { secret, ...computer } = readCode(code ?? host.pair())!;
    return PhoneLine.open({ relay: address, computer, own: pair, name: 'Mein Handy', fetch: spy, ...(secret ? { secret } : {}) });
  };
  const again = (pair = own) => { const [room, shared] = host.pair().split('.'); return PhoneLine.open({ relay: address, computer: { room: room!, shared: shared! }, own: pair, name: 'Mein Handy' }); };
  return { host, address, passed, connect, again, server, access: () => access };
}

test('koppeln, fragen, neu verbinden: Der Rechner antwortet, und unterwegs steht nichts lesbar', async (t) => {
  const asked: string[] = [];
  const { host, passed, connect, again, access } = await setUp(t, async ({ method, path, body }) => { asked.push(`${method} ${path} ${new TextDecoder().decode(body)}`); return Response.json({ text: 'Bäckerei, 12,40 €' }, { status: 201 }); });
  const line = await connect();
  const answer = await line.request('/api/chat', { method: 'POST', type: 'application/json', body: new TextEncoder().encode('{"text":"Buche Telefon"}') });
  assert.deepEqual([answer.status, await answer.json()], [201, { text: 'Bäckerei, 12,40 €' }]);
  assert.deepEqual(asked, ['POST /api/chat {"text":"Buche Telefon"}']);
  assert.deepEqual(host.phones.map(({ name, since, connected }) => ({ name, since, connected })), [{ name: 'Mein Handy', since: '2026-12-29', connected: true }]);
  assert.equal(access().phones.length, 1);
  for (const packet of passed) assert.doesNotMatch(Buffer.from(packet, 'base64url').toString('latin1'), /Telefon|chat|Mein Handy/);
  line.close();
  await until(() => !host.phones[0]!.connected);
  const second = await again();
  assert.equal((await second.request('/api/chat')).status, 201);
});

test('große Inhalte kommen vollständig an, in beide Richtungen und nebeneinander', async (t) => {
  const { connect } = await setUp(t, ({ body }) => Promise.resolve(new Response(body ?? 'klein')));
  const line = await connect(), large = crypto.getRandomValues(new Uint8Array(60_000)), file = new Uint8Array(2_400_000).map((_, i) => large[i % 60_000]!);
  const [back, small] = await Promise.all([line.request('/api/inbox?name=a.pdf', { method: 'POST', body: file }).then((r) => r.bytes()), line.request('/api/chat').then((r) => r.text())]);
  assert.ok(Buffer.from(back).equals(file));
  assert.equal(small, 'klein');
});

test('zu Großes lehnt der Rechner ab, und die Verbindung bleibt', async (t) => {
  const { connect } = await setUp(t);
  const line = await connect(), answer = await line.request('/api/inbox?name=a.pdf', { method: 'POST', body: new Uint8Array(6_100_000) });
  assert.equal(answer.status, 413);
  assert.match((await answer.json() as { message: string }).message, /größer als 5 MB/);
  assert.equal((await line.request('/api/chat')).status, 200);
});

test('ein Strom von Ereignissen kommt laufend an und endet am Rechner, wenn das Handy ihn schließt', async (t) => {
  let ended = false;
  const { connect } = await setUp(t, ({ signal }) => {
    signal.addEventListener('abort', () => { ended = true; });
    return Promise.resolve(new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: 1\n\n')); setTimeout(() => { c.enqueue(new TextEncoder().encode('data: 2\n\n')); }, 30); } })));
  });
  const reader = (await (await connect()).request('/api/events')).body!.getReader(), text = new TextDecoder();
  assert.equal(text.decode((await reader.read()).value), 'data: 1\n\n');
  assert.equal(text.decode((await reader.read()).value), 'data: 2\n\n');
  await reader.cancel();
  await until(() => ended);
});

test('ein QR-Code gilt einmal, ein fremdes Handy kommt nicht hinein, ein gestrichenes nie wieder', async (t) => {
  const { host, connect, again } = await setUp(t), code = host.pair();
  const line = await connect(code);
  await assert.rejects(connect(code, await newPair()), /neuen QR-Code/);
  await assert.rejects(again(await newPair()), /nicht angenommen/);
  // Ein alter Code nach einem neuen und ein Code mit falschem Geheimnis.
  const old = host.pair();
  host.pair();
  await assert.rejects(connect(old, await newPair()), /neuen QR-Code/);
  await host.remove(host.phones[0]!.shared);
  await assert.rejects(line.request('/api/chat').then((r) => r.text()));
  await assert.rejects(again(), /nicht angenommen/);
  assert.deepEqual(host.phones, []);
});

test('nach fünf falschen Versuchen gilt auch der richtige Code nicht mehr', async (t) => {
  const { host, connect } = await setUp(t), code = host.pair(), wrong = `${code.slice(0, -43)}${'A'.repeat(43)}`;
  for (let i = 0; i < 5; i++) await assert.rejects(connect(wrong, await newPair()));
  await assert.rejects(connect(code), /neuen QR-Code/);
});

test('vom Handy geht nur, was man unterwegs braucht', async (t) => {
  for (const [method, path] of [['GET', '/api/questions'], ['POST', '/api/questions/12'], ['POST', '/api/chat'], ['GET', '/api/documents/ab-1?file=0'], ['POST', '/api/inbox?name=Beleg.jpg'], ['GET', '/api/events'], ['POST', '/api/stop?work=3']] as const) assert.ok(phonePath(method, path), path);
  for (const [method, path] of [['POST', '/api/setup'], ['POST', '/api/mode'], ['POST', '/api/assistant'], ['DELETE', '/api/assistant'], ['GET', '/api/prompt'], ['GET', '/api/requests'], ['GET', '/start?key=x'], ['GET', '/api/chat/../prompt'], ['GET', '/api/chat/%2e%2e/prompt'], ['GET', '//fremd.example/api/chat'], ['GET', 'http://fremd.example/api/chat'], ['DELETE', '/api/mail'], ['POST', '/api/mail'], ['POST', '/api/phones'], ['GET', '/api/documents/..%2Fprompt'], ['GET', '/api/documents/..%5cprompt'], ['GET', 'http://[']] as const) assert.ok(!phonePath(method, path), path);
  const asked: string[] = [], { connect } = await setUp(t, ({ path }) => { asked.push(path); return Promise.resolve(new Response()); });
  const answer = await (await connect()).request('/api/mode', { method: 'POST', body: new Uint8Array(1) });
  assert.deepEqual([answer.status, (await answer.json() as { message: string }).message, asked], [403, 'Das geht nur am Rechner.', []]);
});

test('der Vermittler: Nur der Rechner selbst öffnet seinen Raum, und ohne ihn kommt kein Handy durch', async (t) => {
  const { host, address, connect, access, server } = await setUp(t), room = host.pair().split('.')[0]!, session = 'A'.repeat(22);
  const status = async (path: string, init?: RequestInit) => { const abort = new AbortController(), r = await fetch(`${address}r/${path}`, { ...init, signal: abort.signal }); abort.abort(); return r.status; };
  assert.equal(await status(room), 403);
  assert.equal(await status(room, { headers: { Authorization: `Bearer ${'B'.repeat(43)}` } }), 403);
  assert.equal(await status(`${'C'.repeat(43)}/${session}`), 404);
  assert.equal(await status(`${room}/${session}`, { method: 'POST', body: 'abc' }), 404);
  assert.equal(await status('irgendwas'), 404);
  const line = await connect();
  let ended = false;
  host.close();
  await until(() => { void line.request('/api/chat').catch(() => { ended = true; }); return ended; });
  await assert.rejects(connect(`${room}.${access().shared}.${'A'.repeat(43)}`), /nicht erreichbar/);
  assert.ok(server.listening);
});

test('bricht die Verbindung zum Vermittler ab, meldet sich der Rechner von selbst wieder', async (t) => {
  const { host, server, connect, again } = await setUp(t);
  (await connect()).close();
  server.closeAllConnections();
  await until(() => !host.online);
  await until(() => host.online);
  assert.equal((await (await again()).request('/api/chat')).status, 200);
});

test('der Vermittler liefert dem Handy die gekennzeichnete Oberfläche, sonst nichts von seinem Rechner', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'oberflaeche-')), assets = join(folder, 'browser');
  await mkdir(assets);
  await writeFile(join(assets, 'index.html'), '<!doctype html><html lang="de"></html>');
  await writeFile(join(assets, 'main.js'), 'los()');
  await writeFile(join(folder, 'geheim.txt'), 'geheim');
  const server = relay({ assets }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { server.close(); server.closeAllConnections(); await rm(folder, { recursive: true }); });
  const { port } = server.address() as AddressInfo;
  // `fetch` räumt `..` vorher weg, ein Angreifer nicht.
  const get = async (path: string) => { const [res] = await once(request({ port, path, host: '127.0.0.1' }).end(), 'response') as [IncomingMessage]; return { status: res.statusCode, policy: String(res.headers['content-security-policy']), text: Buffer.concat(await res.toArray()).toString() }; };
  const page = await get('/belege');
  assert.match(page.text, /<html data-handy lang="de">/);
  assert.match(page.policy, /connect-src 'self'/);
  // Gelesen wird nur beim Start. So kosten auch viele Abrufe zugleich keinen Speicher.
  await rm(join(assets, 'main.js'));
  assert.equal((await get('/main.js')).text, 'los()');
  assert.match((await get('/%')).text, /data-handy/);
  for (const path of ['/../geheim.txt', '/%2e%2e/geheim.txt', '/..%2fgeheim.txt', '/%00.txt', '//x/geheim.txt', '/fehlt.js']) {
    const { status, text } = await get(path);
    assert.deepEqual([status, text], [404, ''], path);
  }
});
