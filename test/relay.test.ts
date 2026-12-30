import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { request, type IncomingMessage, type OutgoingHttpHeaders } from 'node:http';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { randomText } from '../src/remote/channel.ts';
import { lineOf, relay, roomOf, type Limits } from '../vermittler/server.ts';

async function setUp(t: TestContext, tools: { origin?: string; beat?: number; addressHeader?: string; limits?: Partial<Limits> } = {}) {
  const server = relay({ beat: 20, ...tools }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo, open = new Set<{ destroy(): void }>();
  t.after(() => { for (const one of open) one.destroy(); server.close(); server.closeAllConnections(); });
  const ask = async (method: string, path: string, headers: OutgoingHttpHeaders = {}, body?: string) => {
    const req = request({ port, host: '127.0.0.1', method, path: `/r/${path}`, headers, agent: false });
    open.add(req);
    req.on('error', () => undefined);
    req.end(body);
    const [res] = await once(req, 'response') as [IncomingMessage];
    res.on('error', () => undefined).resume();
    return res;
  };
  /** Öffnet einen Strom und nimmt dann nichts mehr ab. */
  const deaf = async (path: string, token?: string): Promise<Socket> => {
    const socket = connect(port, '127.0.0.1');
    open.add(socket);
    socket.on('error', () => undefined).write(`GET /r/${path} HTTP/1.1\r\nHost: x\r\n${token ? `Authorization: Bearer ${token}\r\n` : ''}\r\n`);
    await once(socket, 'data');
    socket.pause();
    return socket;
  };
  /** Kündigt ein Paket an und schickt es nie. */
  const announced = (path: string, headers: OutgoingHttpHeaders) => {
    const req = request({ port, host: '127.0.0.1', method: 'POST', path: `/r/${path}`, headers: { ...headers, 'Content-Length': packet.length, Expect: '100-continue' }, agent: false });
    open.add(req);
    req.on('error', () => undefined).flushHeaders();
    return req;
  };
  /** Kehrt zurück, sobald der Vermittler den Platz dafür vergeben hat. */
  const announce = async (path: string, headers: OutgoingHttpHeaders = {}) => { await once(announced(path, headers), 'continue'); };
  /** Die Antwort auf ein Paket, das er schon bei der Ankündigung abweist. */
  const refusal = async (path: string, headers: OutgoingHttpHeaders = {}) => { const [res] = await once(announced(path, headers), 'response') as [IncomingMessage]; return res.statusCode; };
  const token = randomText(), room = roomOf(token), session = randomText(16), auth = { Authorization: `Bearer ${token}` };
  return { server, port, ask, deaf, announce, refusal, token, room, session, auth, open };
}
const packet = 'a'.repeat(390_000);
/** Wiederholt, bis es stimmt, aber nie endlos. */
async function until(what: string, done: () => Promise<boolean>) { for (const end = Date.now() + 15_000; !await done();) { assert.ok(Date.now() < end, what); await sleep(5); } }

test('ein Handy, das nichts abnimmt und abgewiesen wird, stört niemanden sonst', async (t) => {
  const { ask, deaf, room, session, auth, server } = await setUp(t);
  await ask('GET', room, auth);
  await deaf(`${room}/${session}`);
  for (let i = 0; i < 12; i++) void ask('POST', `${room}/${session}`, auth, packet).catch(() => undefined);
  await sleep(200);
  assert.equal((await ask('DELETE', `${room}/${session}`, auth)).statusCode, 204);
  // Ein paar Lebenszeichen lang: Keines darf in den beendeten Strom gehen.
  await sleep(200);
  assert.ok(server.listening);
  assert.equal((await ask('GET', `${room}/${randomText(16)}`)).statusCode, 200);
});

test('verbindet sich ein Rechner neu, der nichts abnimmt, endet die alte Verbindung ohne Schaden', async (t) => {
  const { ask, deaf, room, session, auth, token } = await setUp(t);
  await deaf(room, token);
  await ask('GET', `${room}/${session}`);
  for (let i = 0; i < 12; i++) void ask('POST', `${room}/${session}`, {}, packet).catch(() => undefined);
  await sleep(200);
  assert.equal((await ask('GET', room, auth)).statusCode, 200);
  await sleep(200);
  assert.equal((await ask('GET', `${room}/${session}`)).statusCode, 200);
});

test('für einen Empfänger warten nur wenige Pakete, der Rest wird abgewiesen', async (t) => {
  const { ask, announce, refusal, room, session, auth } = await setUp(t);
  await ask('GET', room, auth);
  await ask('GET', `${room}/${session}`);
  for (let i = 0; i < 8; i++) await announce(`${room}/${session}`);
  assert.equal(await refusal(`${room}/${session}`), 429, 'an den Rechner');
  for (let i = 0; i < 2; i++) await announce(`${room}/${session}`, auth);
  assert.equal(await refusal(`${room}/${session}`, auth), 429, 'an das Handy');
});

test('auch alle Räume zusammen halten nicht mehr als die Grenze, und ein abgebrochenes Paket macht Platz', async (t) => {
  const { ask, announce, refusal, room, session, auth, open } = await setUp(t, { limits: { held: 1_000_000 } });
  await ask('GET', room, auth);
  await ask('GET', `${room}/${session}`);
  await announce(`${room}/${session}`);
  await announce(`${room}/${session}`);
  assert.equal(await refusal(`${room}/${session}`), 503);
  for (const one of [...open].slice(2, 4)) one.destroy();
  // Weist er ein Paket ab, legt er auf, während es noch unterwegs ist.
  const send = () => ask('POST', `${room}/${session}`, {}, packet).then((r) => r.statusCode, () => undefined);
  await until('Es wird nicht wieder frei.', async () => await send() === 204);
});

test('ein Anschluss belegt nur seinen Anteil, auch mit Paketen, die er ankündigt und nie schickt', async (t) => {
  // Ohne eigene Grenzen: So läuft er auch im Netz.
  const { ask, announce, refusal } = await setUp(t, { addressHeader: 'CF-Connecting-IP' });
  const occupy = async (ip: string, wanted: number) => {
    const from = { 'CF-Connecting-IP': ip }, paths: string[] = [];
    await Promise.all([1, 2, 3].map(async () => {
      const token = randomText(), room = roomOf(token);
      await ask('GET', room, { ...from, Authorization: `Bearer ${token}` });
      await Promise.all(Array.from({ length: 8 }, async () => { const path = `${room}/${randomText(16)}`; await ask('GET', path, from); paths.push(path); }));
    }));
    await Promise.all(paths.slice(0, wanted).map((path) => announce(path, from)));
    return { free: paths[wanted]!, from };
  };
  // 20 Pakete zu 390 000 Byte sind knapp 8 MB, 82 knapp 32 MB.
  const greedy = await occupy('192.0.2.1', 20);
  assert.equal(await refusal(greedy.free, greedy.from), 429);
  const next = await occupy('192.0.2.2', 0);
  assert.equal((await ask('POST', next.free, next.from, packet)).statusCode, 204, 'die anderen merken nichts davon');
  await Promise.all(Array.from({ length: 3 }, (_, i) => occupy(`192.0.2.${i + 10}`, 20)));
  await occupy('192.0.2.30', 2);
  assert.equal(await refusal(next.free, next.from), 503);
});

test('wer sich trennt, während sein Paket noch läuft, fängt nicht wieder bei null an', async (t) => {
  const { ask, announce, refusal, room, session, auth } = await setUp(t, { addressHeader: 'CF-Connecting-IP', limits: { heldEach: 500_000 } });
  await ask('GET', room, { ...auth, 'CF-Connecting-IP': '192.0.2.1' });
  const from = { 'CF-Connecting-IP': '192.0.2.2' }, line = await ask('GET', `${room}/${session}`, from), other = `${room}/${randomText(16)}`;
  await announce(`${room}/${session}`, from);
  line.destroy();
  await until('Es ist immer noch verbunden.', async () => (await ask('POST', `${room}/${session}`, from, 'a')).statusCode === 404);
  await ask('GET', other, from);
  assert.equal(await refusal(other, from), 429);
});

test('mehr Verbindungen als erlaubt nimmt er nicht an', async (t) => {
  const { ask, deaf, token, room } = await setUp(t, { limits: { connections: 1 } });
  await deaf(room, token);
  await assert.rejects(ask('GET', 'nichts'));
});

test('wer zu lange nichts abnimmt, wird getrennt', async (t) => {
  const { ask, deaf, room, session, auth } = await setUp(t, { limits: { stuckMs: 100 } });
  await ask('GET', room, auth);
  await deaf(`${room}/${session}`);
  // Zuerst füllen sich die Puffer des Systems, dann stockt ein Paket, dann ist das Handy weg.
  await until('Es ist immer noch verbunden.', async () => {
    await ask('POST', `${room}/${session}`, auth, packet).catch(() => undefined);
    return (await ask('GET', `${room}/${session}`)).statusCode !== 409;
  });
});

test('ein zu großes Paket liest er nicht zu Ende', async (t) => {
  const { ask, port, refusal, room, session, auth, open } = await setUp(t, { limits: { packet: 1000 } });
  await ask('GET', room, auth);
  await ask('GET', `${room}/${session}`);
  assert.equal(await refusal(`${room}/${session}`), 413);
  // Einmal mit angekündigter Größe, einmal ohne. Der Absender hört nie auf. Legt der Vermittler auf, geht seine Antwort dabei manchmal verloren.
  for (const size of ['Content-Length: 900000000', 'Transfer-Encoding: chunked']) {
    const socket = connect(port, '127.0.0.1');
    open.add(socket);
    let answer = '';
    socket.on('error', () => undefined).on('data', (d: Buffer) => { answer += d.toString(); });
    socket.write(`POST /r/${room}/${session} HTTP/1.1\r\nHost: x\r\n${size}\r\n\r\n`);
    const more = setInterval(() => { if (!socket.destroyed) socket.write(size.startsWith('T') ? `400\r\n${'a'.repeat(1024)}\r\n` : 'a'.repeat(1024)); }, 5);
    t.after(() => { clearInterval(more); });
    // Auch wenn der Vermittler die Verbindung hart abreißt, hat er aufgelegt. `once` hielte das für einen Fehler.
    const closed = await Promise.race([new Promise<true>((resolve) => { socket.once('close', () => { resolve(true); }); }), sleep(3000, false)]);
    clearInterval(more);
    assert.ok(closed, `${size}: liest weiter`);
    if (answer) assert.match(answer, /^HTTP\/1\.1 413/, size);
  }
});

test('je Anschluss und insgesamt gibt es nur begrenzt viele Räume und Ströme, und Geschlossenes zählt nicht mit', async (t) => {
  const { ask } = await setUp(t, { addressHeader: 'CF-Connecting-IP', limits: { roomsEach: 2, streamsEach: 3, streams: 5 } });
  const from = (ip: string, token = randomText()) => ask('GET', roomOf(token), { Authorization: `Bearer ${token}`, 'CF-Connecting-IP': ip });
  const mine = randomText(), first = await from('2001:db8:1:2::1', mine);
  assert.equal(first.statusCode, 200);
  assert.equal((await from('2001:db8:1:2:ffff::9')).statusCode, 200);
  assert.equal((await from('2001:db8:1:2::3')).statusCode, 429, 'dasselbe /64');
  // Derselbe Rechner verbindet sich neu, das ist kein dritter Raum.
  assert.equal((await from('2001:db8:1:2::1', mine)).statusCode, 200);
  assert.equal((await ask('GET', `${roomOf(mine)}/${randomText(16)}`, { 'CF-Connecting-IP': '2001:db8:1:2::1' })).statusCode, 200);
  assert.equal((await ask('GET', `${roomOf(mine)}/${randomText(16)}`, { 'CF-Connecting-IP': '2001:db8:1:2::1' })).statusCode, 429);
  assert.equal((await from('192.0.2.1')).statusCode, 200);
  assert.equal((await from('192.0.2.2')).statusCode, 200);
  assert.equal((await from('192.0.2.3')).statusCode, 429, 'insgesamt voll');
  first.destroy();
});

test('ohne vorgeschalteten Dienst zählt die echte Adresse, nicht die behauptete', async (t) => {
  const { ask } = await setUp(t, { limits: { roomsEach: 1 } });
  const from = (ip: string) => { const token = randomText(); return ask('GET', roomOf(token), { Authorization: `Bearer ${token}`, 'CF-Connecting-IP': ip }); };
  assert.equal((await from('192.0.2.1')).statusCode, 200);
  assert.equal((await from('192.0.2.2')).statusCode, 429);
});

test('erkennt einen Anschluss an der Adresse', () => {
  assert.deepEqual(['192.0.2.7', '::ffff:192.0.2.7', '2001:db8::1', '2001:0db8:0:0:9::1', '2001:db8:0:1::', '::1', 'quatsch', ''].map(lineOf), ['192.0.2.7', '192.0.2.7', '2001:db8:0:0', '2001:db8:0:0', '2001:db8:0:1', '0:0:0:0', '', '']);
});

test('jede Antwort verlangt künftig eine verschlüsselte Verbindung', async (t) => {
  const { ask } = await setUp(t);
  assert.equal((await ask('GET', 'nichts')).headers['strict-transport-security'], 'max-age=31536000');
});

test('außer dem Vermitteln gibt es hier nichts', async (t) => {
  const { ask } = await setUp(t);
  for (const path of ['', '../', '../index.html', '../main.js', '../vermittler/server.ts', '../%2e%2e/package.json', '../%']) assert.equal((await ask('GET', path)).statusCode, 404, path);
});

test('nur die eigene Oberfläche darf im Browser mitlesen, was er antwortet', async (t) => {
  const origin = 'https://app.example', { ask, room, session, auth } = await setUp(t, { origin });
  await ask('GET', room, auth);
  const allowed = async (method: string, path: string, headers: OutgoingHttpHeaders) => { const { headers: h } = await ask(method, path, headers); assert.equal(h.vary, 'Origin'); return h['access-control-allow-origin']; };
  assert.equal(await allowed('GET', `${room}/${session}`, { Origin: origin }), origin);
  assert.equal(await allowed('POST', `${room}/${session}`, { Origin: origin }), origin);
  for (const headers of [{}, { Origin: 'https://fremd.example' }, { Origin: 'null' }, { Origin: `${origin}.fremd.example` }]) assert.equal(await allowed('GET', `${room}/${randomText(16)}`, headers), undefined);
  // Die Oberfläche stellt nur Anfragen, die keine Vorabfrage brauchen. Eine solche bekommt deshalb nie ein Ja.
  const asked = await ask('OPTIONS', `${room}/${session}`, { Origin: origin, 'Access-Control-Request-Method': 'DELETE', 'Access-Control-Request-Headers': 'authorization' });
  assert.deepEqual([asked.statusCode, asked.headers['access-control-allow-methods'], asked.headers['access-control-allow-headers']], [405, undefined, undefined]);
});

const folder = join(import.meta.dirname, '..', 'vermittler');
/** Startet ihn wie im Betrieb: lesen darf er nur seinen eigenen Ordner, schreiben und Programme starten gar nicht. */
function start(t: TestContext, env: NodeJS.ProcessEnv, port?: number) {
  const child = spawn(process.execPath, ['--permission', `--allow-fs-read=${folder}/*`, join(folder, 'server.ts')], { env: { PATH: process.env.PATH, ...env }, stdio: ['ignore', 'ignore', 'pipe', ...(port === undefined ? [] : [port])] });
  t.after(() => { child.kill(); });
  return child;
}

test('ohne hereingereichten Port startet er nicht, statt selbst einen zu öffnen', async (t) => {
  for (const env of [{}, { PORT: '0' }, { LISTEN_FDS: '1', LISTEN_PID: '1' }]) {
    const child = start(t, env);
    let said = '';
    child.stderr!.on('data', (d: Buffer) => { said += d.toString(); });
    const [code] = await once(child, 'close') as [number];
    assert.equal(code, 1);
    assert.match(said, /kein Port hereingereicht/);
  }
});

test('mit hereingereichtem Port vermittelt er, ohne weitere Rechte', { skip: process.platform === 'win32' && 'Der Vermittler läuft nur unter Linux.' }, async (t) => {
  const listening = createServer().listen(0, '127.0.0.1');
  await once(listening, 'listening');
  t.after(() => { listening.close(); });
  const { port } = listening.address() as AddressInfo, child = start(t, { LISTEN_FDS: '1' }, (listening as unknown as { _handle: { fd: number } })._handle.fd);
  let said = '';
  child.stderr!.on('data', (d: Buffer) => { said += d.toString(); });
  // Der Port gehört jetzt dem Vermittler allein.
  listening.close();
  const token = randomText(), at = `http://127.0.0.1:${port}/r/${roomOf(token)}`, session = randomText(16), headers = { Authorization: `Bearer ${token}` };
  const computer = await fetch(at, { headers }), phone = await fetch(`${at}/${session}`);
  assert.equal((await fetch(`${at}/${session}`, { method: 'POST', body: 'QUJD' })).status, 204);
  assert.equal((await fetch(`${at}/${session}`, { method: 'POST', body: 'REVG', headers })).status, 204);
  const heard = async ({ body }: Response, wanted: string) => { let text = ''; for await (const part of body!) { text += Buffer.from(part).toString(); if (text.includes(wanted)) return true; } return false; };
  assert.ok(await heard(computer, 'QUJD') && await heard(phone, 'REVG'));
  assert.equal(said, '');
});
