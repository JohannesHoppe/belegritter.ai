import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Channel, newPair, randomText, toBytes, toText, type Pair } from '../src/remote/channel.ts';
import { phonePath, newPhoneAccess, PhoneHost, type HostTools, type Local, type PhoneAccess } from '../src/remote/host.ts';
import { Outdated, PhoneLine, away, readCode, refused } from '../src/remote/phone.ts';
import { eventReader, version } from '../src/remote/wire.ts';
import { relay } from '../vermittler/server.ts';

async function until(done: () => boolean) { for (let i = 0; i < 300 && !done(); i++) await sleep(10); assert.ok(done(), 'nicht rechtzeitig'); }

async function setUp(t: TestContext, local: Local = () => Promise.resolve(Response.json({ ok: true })), tools: Partial<HostTools> = {}) {
  const server = relay({ beat: 50 }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, passed: string[] = [];
  let access = await newPhoneAccess();
  // In `tools` selbst, damit ein Test dem Rechner später eine andere Fassung geben kann.
  const listening = (get: PhoneAccess) => new PhoneHost(Object.assign<Partial<HostTools>, HostTools>(tools, { relay: address, access: get, keep: (next, saved) => { access = next(); saved(); return Promise.resolve(); }, forget: (rest) => { access = rest(); }, local, today: () => '2026-12-29', retryMs: 20, ...tools }));
  const host = listening(access);
  void host.run();
  t.after(() => { host.close(); server.close(); server.closeAllConnections(); });
  await until(() => host.online);
  /** Was der Vermittler zu sehen bekommt. */
  const spy: typeof fetch = async (url, init) => { if (typeof init?.body === 'string') passed.push(init.body); return fetch(url, init); };
  const own = await newPair();
  const connect = (code?: string, pair = own) => {
    const { secret, moving, ...computer } = readCode(code ?? host.pair())!;
    // Der Nutzer bestätigt am Rechner die Zahl, die das Handy zeigt. Stimmt sie dort nicht, kommt niemand herein.
    const compare = (number: string) => { void until(() => !!host.asking).then(() => host.confirm(number)).catch(() => undefined); };
    return PhoneLine.open({ relay: address, computer, own: pair, name: 'Mein Handy', fetch: spy, compare, secret, ...(moving ? { moving } : {}) });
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

test('wird das Handy entfernt, während seine Anfrage gerade aufgeht, führt der Rechner sie nicht mehr aus', async (t) => {
  const asked: string[] = [];
  const { host, connect } = await setUp(t, ({ path }) => { asked.push(path); return Promise.resolve(new Response()); });
  const line = await connect(), unseal = Channel.prototype.unseal;
  await line.request('/api/chat');
  let removed = false;
  t.mock.method(Channel.prototype, 'unseal', async function (this: Channel, packet: Parameters<Channel['unseal']>[0]) {
    const text = await unseal.call(this, packet);
    if (text.includes('/api/questions')) { await host.remove(host.phones[0]!.shared); removed = true; }
    return text;
  });
  await assert.rejects(line.request('/api/questions'));
  await until(() => removed);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual([asked, host.phones], [['/api/chat'], []]);
});

test('sprechen Handy und Rechner verschiedene Fassungen, sagt das Handy, welches älter ist, und fragt nichts ab', async (t) => {
  const older = /an deinem Rechner ist älter/, newer = /auf dem Handy ist älter/;
  // Die ersten Rechner nennen gar keine Nummer.
  for (const [phone, computer, says] of [[2, undefined, older], [2, 1, older], [1, 2, newer], [version, version - 1, older], [version, version + 1, newer]] as const) {
    const asked: string[] = [], tools: Partial<HostTools> = {};
    const { host, address, access } = await setUp(t, ({ path }) => { asked.push(path); return Promise.resolve(Response.json({ ok: true })); }, tools);
    const fits = (error: unknown) => error instanceof Outdated && says.test(error.message);
    const open = (code: string, own: Pair, extra: { secret?: string; moving?: true; version?: number }) => { const { room, shared } = readCode(code)!; return PhoneLine.open({ relay: address, computer: { room, shared }, own, name: 'Mein Handy', compare: (number) => { void until(() => !!host.asking).then(() => host.confirm(number)); }, ...extra }); };
    const [own, app] = [await newPair(), await newPair()];

    // Zum Vergleich mit derselben Fassung: Koppeln klappt, und danach gibt es einen Code für den Umzug.
    const first = host.pair(), line = await open(first, own, { secret: readCode(first)!.secret, version });
    const move = (await (await line.request('/api/move', { method: 'POST' })).json() as { code: string }).code, before = access().phones;
    asked.length = 0;

    tools.version = computer;
    await assert.rejects(open(move, own, { version: phone }), fits, 'gekoppelt');
    await assert.rejects(open(move, app, { secret: readCode(move)!.secret, moving: true, version: phone }), fits, 'beim Umzug');
    const code = host.pair();
    await assert.rejects(open(code, await newPair(), { secret: readCode(code)!.secret, version: phone }), fits, 'beim ersten Koppeln');
    assert.deepEqual([asked, host.asking, access().phones], [[], undefined, before]);
  }
});

test('ändert sich, was Handy und Rechner austauschen, fällt es hier auf', async () => {
  // Kommentare und Leerraum zählen nicht mit.
  const text = (await Promise.all(['../src/server/protocol.ts', '../src/remote/wire.ts'].map((file) => readFile(new URL(file, import.meta.url), 'utf8')))).join('\n').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '').replace(/\s+/g, ' ');
  assert.deepEqual({ version, sum: createHash('sha256').update(text).digest('hex').slice(0, 16) }, { version: 2, sum: 'a17763f524cc7454' }, `Was Handy und Rechner austauschen, hat sich geändert.
Die Nummer \`version\` in src/remote/wire.ts muss steigen, wenn eine Seite die andere nicht mehr versteht: Das Handy liest ein neues Feld, das ein älterer Rechner nicht schickt, oder ein Feld oder ein Weg fällt weg oder bedeutet etwas anderes.
Nur die Prüfsumme hier ändert sich, wenn beide Seiten ohne das Neue auskommen.`);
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

test('die App auf dem Startbildschirm übernimmt die Kopplung des Browsers, ohne den Nutzer zu fragen', async (t) => {
  const { host, address, connect, again, access } = await setUp(t), browser = await connect(), app = await newPair();
  const move = async () => (await (await browser.request('/api/move', { method: 'POST' })).json() as { code: string }).code;
  const old = await move(), code = await move();
  await assert.rejects(connect(old, app), 'Der neuere Code löst den alten ab.');
  await assert.rejects(connect(code.replace('.umzug', ''), app), 'Als QR-Code gilt er nicht.');
  let asked = false;
  const { secret, room, shared } = readCode(code)!;
  const line = await PhoneLine.open({ relay: address, computer: { room, shared }, own: app, secret, moving: true, name: 'egal', compare: () => { asked = true; } });
  assert.equal((await line.request('/api/chat')).status, 200);
  assert.equal(asked, false);
  assert.deepEqual(access().phones, [{ shared: app.shared, name: 'Mein Handy', since: '2026-12-29' }], 'An die Stelle des Browsers, nicht dazu.');
  await assert.rejects(browser.request('/api/chat'), 'Der Browser ist draußen.');
  await assert.rejects(again());
  await assert.rejects(connect(code, await newPair()), 'Der Code gilt einmal.');
  await again(app);
});

test('geht beim Umzug die letzte Antwort verloren, kommt dieselbe App mit ihrem Schlüssel ohne Code herein, eine andere nicht', async (t) => {
  const { host, address, connect, again } = await setUp(t), browser = await connect(), app = await newPair();
  const { code } = await (await browser.request('/api/move', { method: 'POST' })).json() as { code: string }, { secret, room, shared } = readCode(code)!;
  let posts = 0;
  /** Lässt den Gruß durch und verschluckt alles, was der Rechner nach dem Namen schickt. */
  const cut: typeof fetch = async (url, init) => {
    if (init?.method === 'POST') { posts++; return fetch(url, init); }
    const answer = await fetch(url, init);
    return new Response(answer.body!.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform: (part, to) => { if (posts < 2) to.enqueue(part); } })), { status: answer.status });
  };
  await assert.rejects(PhoneLine.open({ relay: address, computer: { room, shared }, own: app, secret, moving: true, name: 'egal', fetch: cut, patience: { connect: 400 } }), { message: away });
  assert.deepEqual(host.phones.map((p) => p.shared), [app.shared], 'Der Rechner kennt schon die App.');
  await assert.rejects(connect(code, app), { message: refused }, 'Der Code ist verbraucht.');
  await assert.rejects(again(await newPair()), { message: refused });
  assert.equal((await (await again(app)).request('/api/chat')).status, 200);
});

test('ein Umzug verträgt drei vergebliche Grüße, nach dem vierten ist der Code verbraucht, und Verbinden ohne Code zählt nicht mit', async (t) => {
  for (const greetings of [3, 4]) {
    const { address, connect, again } = await setUp(t), browser = await connect(), app = await newPair();
    const { code } = await (await browser.request('/api/move', { method: 'POST' })).json() as { code: string }, { room, shared } = readCode(code)!;
    const wrong = { relay: address, computer: { room, shared }, own: app, secret: 'A'.repeat(43), moving: true as const, name: 'egal' };
    for (let i = 0; i < greetings; i++) {
      await assert.rejects(again(app), { message: refused });
      await assert.rejects(PhoneLine.open(wrong), { message: refused });
    }
    if (greetings === 3) assert.equal((await (await connect(code, app)).request('/api/chat')).status, 200);
    else await assert.rejects(connect(code, app), { message: refused });
  }
});

test('kommt beim Umzug kein Gruß an, gilt derselbe Code danach noch, aber nur für ein Handy', async (t) => {
  const { address, connect } = await setUp(t), browser = await connect(), app = await newPair();
  const { code } = await (await browser.request('/api/move', { method: 'POST' })).json() as { code: string }, { secret, room, shared } = readCode(code)!;
  const open = (get: typeof fetch) => PhoneLine.open({ relay: address, computer: { room, shared }, own: app, secret, moving: true, name: 'egal', fetch: get, patience: { connect: 300 } });
  await assert.rejects(open(async (url, init) => init?.method === 'POST' ? new Response(null, { status: 204 }) : fetch(url, init)), { message: away });
  await assert.rejects(open(() => Promise.reject(new TypeError('Load failed'))), { message: away });
  assert.equal((await (await open(fetch)).request('/api/chat')).status, 200);
  await assert.rejects(connect(code, await newPair()), { message: refused });
});

test('ist das Handy inzwischen entfernt, nützt ihm der Code für den Startbildschirm nichts', async (t) => {
  const { host, connect } = await setUp(t), browser = await connect();
  const { code } = await (await browser.request('/api/move', { method: 'POST' })).json() as { code: string };
  host.remove(host.phones[0]!.shared);
  await assert.rejects(connect(code, await newPair()));
  assert.deepEqual(host.phones, []);
});

test('wird das bisherige Handy zwischen zwei Versuchen entfernt, kommt die App auf keinem Weg mehr herein', async (t) => {
  const { host, address, connect, again } = await setUp(t), browser = await connect(), app = await newPair();
  const { code } = await (await browser.request('/api/move', { method: 'POST' })).json() as { code: string }, { secret, room, shared } = readCode(code)!;
  const lost: typeof fetch = async (url, init) => init?.method === 'POST' ? new Response(null, { status: 204 }) : fetch(url, init);
  await assert.rejects(PhoneLine.open({ relay: address, computer: { room, shared }, own: app, secret, moving: true, name: 'egal', fetch: lost, patience: { connect: 300 } }), { message: away });
  host.remove(host.phones[0]!.shared);
  // So versucht es die App ein zweites Mal: erst ohne Code, dann mit ihm.
  await assert.rejects(again(app), { message: refused });
  await assert.rejects(connect(code, app), { message: refused });
  assert.deepEqual(host.phones, []);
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

test('ein QR-Code gilt einmal, ein fremdes Handy kommt nicht hinein, ein entferntes nie wieder', async (t) => {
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

test('das Handy fragt erst nach dem Gruß des Vermittlers, und ohne Gruß nach einer Sekunde trotzdem', async (t) => {
  const { address, host } = await setUp(t), own = await newPair(), order: string[] = [];
  /** `greets`: Der Gruß kommt spät. Sonst kommen nur die Pakete an, nie ein Lebenszeichen. */
  const through = (greets: boolean): typeof fetch => async (url, init) => {
    if (init?.method === 'POST') { order.push('fragt'); return fetch(url, init); }
    const answer = await fetch(url, init);
    let first = true;
    return new Response(answer.body!.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({ async transform(part, to) {
      if (greets && first) { await sleep(150); order.push('Gruß'); }
      first = false;
      if (greets || part.length > 3) to.enqueue(part);
    } })));
  };
  for (const [greets, expected] of [[true, ['Gruß', 'fragt', 'fragt']], [false, ['fragt', 'fragt']]] as const) {
    order.length = 0;
    const { secret, ...computer } = readCode(host.pair())!;
    const line = await PhoneLine.open({ relay: address, computer, own, secret, name: 'iPhone', fetch: through(greets), compare: (number) => { void until(() => !!host.asking).then(() => host.confirm(number)); } });
    assert.deepEqual(order, expected);
    line.close();
  }
});

/** Hält alles an, was dieses Handy schickt und empfängt, ohne einen Fehler, wie ein iPhone im Hintergrund. */
function freezing() {
  let frozen = false;
  const through: typeof fetch = async (url, init) => {
    if (frozen) return new Promise((_, reject) => { init?.signal?.addEventListener('abort', () => { reject(init.signal!.reason as Error); }); });
    const answer = await fetch(url, init);
    return init?.method === 'POST' ? answer : new Response(answer.body!.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({ transform(part, to) { if (!frozen) to.enqueue(part); } })));
  };
  return { through, freeze: () => { frozen = true; } };
}

test('ist die Leitung tot, ohne dass der Browser es meldet, schließt das Handy sie von selbst', async (t) => {
  const { host, address, again, connect } = await setUp(t), own = await newPair(), never = 60_000;
  (await connect(undefined, own)).close();
  const [room, shared] = host.pair().split('.') as [string, string];
  const open = async (patience: { silent: number; send: number; check: number }) => {
    const { through, freeze } = freezing();
    let ended = false;
    const line = await PhoneLine.open({ relay: address, computer: { room, shared }, own, name: 'iPhone', fetch: through, patience, ended: () => { ended = true; } });
    return { line, freeze, ended: () => ended };
  };
  const visible = (line: PhoneLine) => line.request('/api/visible', { method: 'POST', body: new TextEncoder().encode('true') });

  const back = await open({ silent: never, send: never, check: 100 });
  await back.line.check(visible(back.line));
  assert.equal(back.ended(), false, 'antwortet der Rechner, bleibt sie');
  back.freeze();
  const lost = visible(back.line);
  await Promise.all([back.line.check(lost), assert.rejects(lost)]);
  assert.ok(back.ended(), 'nach der Rückkehr in den Vordergrund');

  const silent = await open({ silent: 300, send: never, check: never });
  await sleep(500);
  assert.equal(silent.ended(), false, 'Lebenszeichen halten sie offen');
  silent.freeze();
  await until(silent.ended);

  const stuck = await open({ silent: never, send: 200, check: never });
  stuck.freeze();
  await assert.rejects(stuck.line.request('/api/chat'));
  assert.ok(stuck.ended(), 'ein Paket, das nie ankommt');

  const next = await again(own);
  assert.equal((await next.request('/api/chat')).status, 200);
  next.close();
  host.remove(host.phones[0]!.shared);
  await assert.rejects(again(own), /nicht angenommen/, 'neu verbinden kommt an einem Entfernen nicht vorbei');
});

test('kam nur die Antwort nicht mehr an, führt der Rechner die Anfrage trotzdem nur einmal aus', async (t) => {
  const asked: string[] = [];
  const { address, host, again, connect } = await setUp(t, ({ method, path }) => { asked.push(`${method} ${path}`); return Promise.resolve(Response.json({})); }), own = await newPair();
  (await connect(undefined, own)).close();
  const [room, shared] = host.pair().split('.') as [string, string];
  let deaf = false;
  // Das Paket geht hinaus, danach hört das Handy nichts mehr, auch nicht, dass es angenommen ist.
  const through: typeof fetch = async (url, init) => {
    const answer = await fetch(url, init);
    if (init?.method !== 'POST') return new Response(answer.body!.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({ transform(part, to) { if (!deaf) to.enqueue(part); } })));
    return deaf ? new Promise((_, reject) => { init.signal?.addEventListener('abort', () => { reject(init.signal!.reason as Error); }); }) : answer;
  };
  const line = await PhoneLine.open({ relay: address, computer: { room, shared }, own, name: 'iPhone', fetch: through, patience: { send: 200 } });
  deaf = true;
  await assert.rejects(line.request('/api/chat', { method: 'POST', body: new TextEncoder().encode('{}') }));
  const next = await again(own);
  await next.request('/api/overview');
  assert.deepEqual(asked, ['POST /api/chat', 'GET /api/overview']);
});

test('ein großer Beleg darf im langsamen Netz länger brauchen, auch wenn der Nutzer dabei zurückkehrt', async (t) => {
  let got = 0;
  const { address, host, connect } = await setUp(t, ({ body }) => { got = body?.length ?? 0; return Promise.resolve(Response.json({})); }), own = await newPair();
  (await connect(undefined, own)).close();
  const [room, shared] = host.pair().split('.') as [string, string];
  let ended = false;
  const slow: typeof fetch = async (url, init) => { if (typeof init?.body === 'string' && init.body.length > 10_000) await sleep(1500); return fetch(url, init); };
  const line = await PhoneLine.open({ relay: address, computer: { room, shared }, own, name: 'iPhone', fetch: slow, patience: { silent: 60_000, send: 500, check: 500 }, ended: () => { ended = true; } });
  const upload = line.request('/api/inbox?name=beleg.pdf', { method: 'POST', body: new Uint8Array(400_000) });
  await sleep(250);
  await line.check(line.request('/api/visible', { method: 'POST', body: new TextEncoder().encode('true') }));
  assert.equal((await upload).status, 200);
  assert.deepEqual([got, ended], [400_000, false]);
});

/** Ein Handy, das nach der Begrüßung wartet, ehe es seinen Namen schickt. */
async function slowly(address: string, code: string) {
  const { secret, ...computer } = readCode(code)!;
  let sent = 0, go!: () => void, greeted!: () => void;
  const waits = new Promise<void>((resolve) => { go = resolve; }), ready = new Promise<void>((resolve) => { greeted = resolve; });
  const done = PhoneLine.open({ relay: address, computer, own: await newPair(), secret, name: 'Fremd', fetch: async (url, init) => { if (init?.method === 'POST' && ++sent === 2) { greeted(); await waits; } return fetch(url, init); } }).then(() => 'gekoppelt', () => 'abgewiesen');
  await ready;
  return { finish: () => { go(); return done; }, done };
}

test('wer mit einem früheren QR-Code angefangen hat, kommt nach einem neuen nicht mehr herein, und der neue gilt weiter', async (t) => {
  const { host, address, connect } = await setUp(t), foreign = await slowly(address, host.pair()), code = host.pair();
  assert.equal(await foreign.finish(), 'abgewiesen');
  assert.equal(host.phones.length, 0);
  await connect(code);
  assert.equal(host.phones[0]?.name, 'Mein Handy');
});

test('auch wer schon angefangen hat, koppelt nicht mehr, wenn die Zeit des QR-Codes um ist', async (t) => {
  const { host, address } = await setUp(t), late = await slowly(address, host.pair()), now = Date.now();
  t.mock.method(Date, 'now', () => now + 6 * 60_000);
  assert.equal(await late.finish(), 'abgewiesen');
  assert.deepEqual(host.phones, []);
});

test('zwei Handys mit demselben QR-Code: Das zweite wird sofort getrennt, auch wenn es zuerst da war und danach ein neuer Code gilt', async (t) => {
  const { host, address, connect } = await setUp(t), code = host.pair(), second = await slowly(address, code);
  await connect(code);
  host.pair();
  assert.equal(await second.finish(), 'abgewiesen');
  assert.equal(host.phones.length, 1);
});

/** Ein Handy, das auf die Bestätigung wartet. */
async function asks(address: string, code: string, name = 'Mein Handy') {
  const { secret, ...computer } = readCode(code)!, own = await newPair();
  let line!: Promise<PhoneLine>;
  const number = await new Promise<string>((resolve, reject) => { line = PhoneLine.open({ relay: address, computer, own, secret, name, compare: resolve }); line.catch(reject); });
  return { number, own, computer, line, result: line.then(() => 'gekoppelt', () => 'abgewiesen') };
}

test('beide Geräte zeigen dieselbe Zahl, und erst die Bestätigung am Rechner lässt das Handy herein', async (t) => {
  const asked: string[] = [], { host, address, access, passed } = await setUp(t, ({ path }) => { asked.push(path); return Promise.resolve(new Response()); });
  const phone = await asks(address, host.pair());
  await until(() => !!host.asking);
  assert.match(phone.number, /^\d{6}$/);
  assert.deepEqual(host.asking, { name: 'Mein Handy', number: phone.number });
  assert.deepEqual([host.phones.length, access().phones.length], [0, 0]);
  await assert.rejects(host.confirm(phone.number === '123456' ? '654321' : '123456'), /wartet nicht mehr/);
  assert.equal(host.phones.length, 0);
  await host.confirm(phone.number);
  assert.equal((await (await phone.line).request('/api/chat')).status, 200);
  assert.deepEqual([asked, host.asking, access().phones.length], [['/api/chat'], undefined, 1]);
  assert.ok(!passed.some((p) => p.includes(phone.number)));
});

test('abgelehnt, abgebrochen oder zu spät: Das Handy bleibt draußen, und der QR-Code ist verbraucht', async (t) => {
  const { host, address, connect } = await setUp(t, undefined, { confirmMs: 200 });
  for (const end of [() => { host.cancel(); }, () => { host.pair(); }, () => undefined]) {
    const code = host.pair(), phone = await asks(address, code);
    await until(() => !!host.asking);
    end();
    assert.equal(await phone.result, 'abgewiesen');
    assert.equal(host.asking, undefined);
    await assert.rejects(host.confirm(phone.number), /wartet nicht mehr/);
    await assert.rejects(connect(code, await newPair()), /neuen QR-Code/);
    assert.equal(host.phones.length, 0);
  }
});

test('lässt sich die Kopplung nicht speichern, gilt sie auch nicht', async (t) => {
  const { host, address } = await setUp(t, undefined, { keep: () => Promise.reject(new Error('Der Speicher ist voll.')) }), phone = await asks(address, host.pair());
  await until(() => !!host.asking);
  await assert.rejects(host.confirm(phone.number), /Speicher ist voll/);
  assert.equal(await phone.result, 'abgewiesen');
  assert.equal(host.phones.length, 0);
});

test('wartet schon ein Handy, kommt kein zweites mit demselben QR-Code dazwischen', async (t) => {
  const { host, address, connect } = await setUp(t), code = host.pair(), first = await asks(address, code);
  await until(() => !!host.asking);
  await assert.rejects(connect(code, await newPair()), /neuen QR-Code/);
  assert.equal(host.asking?.number, first.number);
});

test('vor der Bestätigung beantwortet der Rechner keine Anfrage, sondern trennt', async (t) => {
  const asked: string[] = [], { host, address } = await setUp(t, ({ path }) => { asked.push(path); return Promise.resolve(new Response()); });
  // Ein Handy, das nicht wartet: Es öffnet den Kanal selbst und fragt gleich.
  const [room, shared, secret] = host.pair().split('.') as [string, string, string], own = await newPair(), fresh = await newPair(), url = `${address}r/${room}/${randomText(16)}`;
  const reader = (await fetch(url)).body!.getReader(), events = eventReader(), send = (text: string) => fetch(url, { method: 'POST', body: text });
  await send(toText(new TextEncoder().encode(JSON.stringify({ own: own.shared, fresh: fresh.shared, pairing: true }))));
  const got: string[] = [];
  while (got.length === 0) got.push(...events(new TextDecoder().decode((await reader.read()).value)));
  const back = JSON.parse(new TextDecoder().decode(toBytes(got[0]!))) as { fresh: string };
  const channel = await Channel.open({ side: 'phone', own, fresh, peer: { own: shared, fresh: back.fresh }, secret });
  await send(toText(await channel.seal('{"name":"Eilig"}')));
  await until(() => !!host.asking);
  await send(toText(await channel.seal('{"id":1,"method":"GET","path":"/api/receipts"}')));
  await until(() => !host.asking);
  assert.deepEqual([asked, host.phones.length], [[], 0]);
});

test('vertauscht unterwegs jemand einen Schlüssel, stimmt die Zahl nicht mehr überein', async () => {
  const [phone, phoneFresh, computer, computerFresh, foreign] = await Promise.all([1, 2, 3, 4, 5].map(() => newPair())) as [Pair, Pair, Pair, Pair, Pair], secret = randomText();
  const at = async (side: 'phone' | 'computer', change: { own?: string; fresh?: string; secret?: string } = {}) => {
    const mine = side === 'phone', peer = mine ? { own: computer.shared, fresh: computerFresh.shared } : { own: phone.shared, fresh: phoneFresh.shared };
    return (await Channel.open({ side, own: mine ? phone : computer, fresh: mine ? phoneFresh : computerFresh, peer: { own: change.own ?? peer.own, fresh: change.fresh ?? peer.fresh }, secret: change.secret ?? secret })).number;
  };
  const right = await at('phone');
  assert.equal(await at('computer'), right);
  for (const change of [{ own: foreign.shared }, { fresh: foreign.shared }, { secret: randomText() }]) assert.notEqual(await at('computer', change), right);
});

test('wer sich nach der Begrüßung nicht ausweist, wird getrennt', async (t) => {
  const { host, address } = await setUp(t, undefined, { nameMs: 50 }), silent = await slowly(address, host.pair());
  await sleep(150);
  assert.equal(await silent.finish(), 'abgewiesen');
  assert.deepEqual(host.phones, []);
});

test('ein Vermittler, der ohne Ende schickt, füllt den Speicher nicht', () => {
  const read = eventReader();
  assert.throws(() => { for (let i = 0; i < 100; i++) read('a'.repeat(100_000)); }, /zu viel/);
});

test('nach fünf falschen Versuchen gilt auch der richtige Code nicht mehr', async (t) => {
  const { host, connect } = await setUp(t), code = host.pair(), wrong = `${code.slice(0, -43)}${'A'.repeat(43)}`;
  for (let i = 0; i < 5; i++) await assert.rejects(connect(wrong, await newPair()));
  await assert.rejects(connect(code), /neuen QR-Code/);
});

test('vom Handy geht nur, was man unterwegs braucht', async (t) => {
  for (const [method, path] of [['GET', '/api/questions'], ['POST', '/api/questions/12'], ['POST', '/api/chat'], ['GET', '/api/documents/ab-1?file=0'], ['POST', '/api/inbox?name=Beleg.jpg'], ['GET', '/api/events'], ['POST', '/api/stop?work=3']] as const) assert.ok(phonePath(method, path), path);
  for (const [method, path] of [['POST', '/api/setup'], ['POST', '/api/mode'], ['POST', '/api/assistant'], ['DELETE', '/api/assistant'], ['GET', '/api/prompt'], ['GET', '/api/requests'], ['GET', '/start?key=x'], ['GET', '/api/chat/../prompt'], ['GET', '/api/chat/%2e%2e/prompt'], ['GET', '//fremd.example/api/chat'], ['GET', 'http://fremd.example/api/chat'], ['DELETE', '/api/mail'], ['POST', '/api/mail'], ['GET', '/api/phones'], ['POST', '/api/phones'], ['POST', '/api/phones/confirm'], ['DELETE', '/api/phones'], ['DELETE', '/api/phones/ab-1'], ['GET', '/api/documents/..%2Fprompt'], ['GET', '/api/documents/..%5cprompt'], ['GET', 'http://[']] as const) assert.ok(!phonePath(method, path), path);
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
