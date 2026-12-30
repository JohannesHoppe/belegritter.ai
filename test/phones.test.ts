import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { qrCode } from '../src/core/qr.ts';
import { newPair } from '../src/remote/channel.ts';
import type { PhoneAccess } from '../src/remote/host.ts';
import { PhoneLine, readCode } from '../src/remote/phone.ts';
import { phoneAddresses, Phones } from '../src/server/phones.ts';
import { memoryPhones, NoSafeStore, type PhoneStore } from '../src/server/phoneStore.ts';
import { relay } from '../vermittler/server.ts';
import { pushService } from './fixtures/pushService.ts';

test('koppeln, merken, nach dem Neustart wieder da sein, entfernen und vergessen', async (t) => {
  const server = relay().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const store = memoryPhones(), stored = () => store.read();
  const begin = async () => { const phones = new Phones({ addresses: { relay: address, app: 'https://app.example' }, store, changed: () => undefined, today: () => '2026-12-29', retryMs: 20 }); await phones.open(({ path }) => Promise.resolve(new Response(path))); return phones; };
  const online = async (phones: Phones) => { for (let i = 0; i < 200; i++) { const { setup } = phones; if ('online' in setup && setup.online) return; await sleep(10); } assert.fail('nicht verbunden'); };
  const first = await begin();
  t.after(() => { first.close(); second?.close(); server.close(); server.closeAllConnections(); });
  let second: Phones | undefined;
  assert.deepEqual(first.setup, { state: 'off', online: false, phones: [] });

  const setup = await first.pair();
  assert.ok('code' in setup && setup.code);
  assert.ok(setup.code.url.startsWith('https://app.example/#'));
  assert.deepEqual(setup.code.rows, qrCode(setup.code.url).map((row) => row.map(Number).join('')));
  await online(first);
  const own = await newPair();
  // Erst abgelehnt, dann mit einem neuen Code bestätigt.
  let seen = '';
  const shows = async (code: string) => { const { secret, ...computer } = readCode(new URL(code).hash)!; seen = ''; const line = PhoneLine.open({ relay: address, computer, own, secret, name: 'Pixel', compare: (n) => { seen = n; } }); line.catch(() => undefined); for (let i = 0; i < 200 && !('asking' in first.setup); i++) await sleep(10); assert.deepEqual('asking' in first.setup && first.setup.asking, { name: 'Pixel', number: seen }); return { line, computer }; };
  const no = await shows(setup.code.url);
  await assert.rejects(first.confirm('nein'), /neuen QR-Code/);
  assert.deepEqual(await first.cancel(), { state: 'off', online: false, phones: [] });
  await assert.rejects(no.line);
  assert.equal(await stored(), undefined);
  const next = await first.pair();
  await online(first);
  assert.ok('code' in next && next.code);
  const yes = await shows(next.code.url);
  await first.confirm(seen);
  const line = await yes.line, { computer } = yes;
  assert.equal(await (await line.request('/api/chat')).text(), '/api/chat');
  assert.deepEqual(first.setup, { state: 'on', online: true, phones: [{ id: own.shared, name: 'Pixel', since: '2026-12-29', connected: true }] });
  assert.equal((await stored())?.phones.length, 1);
  first.close();

  second = await begin();
  await online(second);
  const again = await PhoneLine.open({ relay: address, computer, own, name: 'Pixel' });
  assert.equal((await again.request('/api/chat')).status, 200);
  assert.deepEqual(await second.remove(own.shared), { state: 'off', online: false, phones: [] });
  await second.end();
  assert.equal(await stored(), undefined);
});

/** Der Zugang über einen echten Vermittler. Der Speicher lässt sich beim Schreiben und Löschen stören. */
async function setUp(t: TestContext, { limitMs }: { limitMs?: number } = {}) {
  const server = relay().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, open: Phones[] = [];
  /** `full`: Schreiben scheitert, wie bei voller Platte oder gesperrtem Schlüsselbund. `stuck`: Löschen scheitert. `readOnly`: beides. `slow`: Schreiben wartet darauf. */
  const disk: { stored: PhoneAccess | undefined; full: boolean; stuck: boolean; readOnly: boolean; slow: Promise<void> | undefined; writes: number } = { stored: undefined, full: false, stuck: false, readOnly: false, slow: undefined, writes: 0 };
  let latest = 0;
  const store: PhoneStore = {
    read: () => Promise.resolve(disk.stored),
    write: async (value) => {
      const mine = ++latest, now = structuredClone(value);
      disk.writes++;
      await disk.slow;
      if (disk.full || disk.readOnly || mine !== latest) throw new Error('Die Platte ist voll.');
      disk.stored = now;
    },
    clear: () => { if (disk.stuck || disk.readOnly) return Promise.reject(new Error('Nur lesbar.')); latest++; disk.stored = undefined; return Promise.resolve(); },
  };
  t.mock.method(console, 'error', () => undefined);
  t.after(async () => { disk.full = disk.stuck = disk.readOnly = false; for (const phones of open) await phones.end(); server.close(); server.closeAllConnections(); });
  const until = async (done: () => boolean) => { for (let i = 0; i < 300; i++) { if (done()) return; await sleep(10); } assert.fail('Es ist nichts geschehen.'); };
  const now = (phones: Phones) => { const { setup } = phones; assert.ok('phones' in setup); return setup; };
  const names = (phones: Phones) => now(phones).phones.map((p) => p.name), kept = () => disk.stored?.phones.map((p) => p.name) ?? [];
  const start = async () => { const phones = new Phones({ addresses: { relay: address, app: 'https://app.example/app/' }, store, changed: () => undefined, retryMs: 20, ...(limitMs === undefined ? {} : { limitMs }) }); open.push(phones); await phones.open(({ path }) => Promise.resolve(new Response(path))); return phones; };
  /** Ein Handy, das auf die Bestätigung wartet. */
  const asks = async (phones: Phones, name: string) => {
    const setup = await phones.pair(), own = await newPair();
    assert.ok('code' in setup && setup.code);
    assert.ok(setup.code.url.startsWith('https://app.example/app/#'));
    await until(() => now(phones).online);
    const { secret, ...computer } = readCode(new URL(setup.code.url).hash)!, line = PhoneLine.open({ relay: address, computer, own, secret, name, compare: () => undefined });
    line.catch(() => undefined);
    await until(() => !!now(phones).asking);
    return { own, computer, line, number: now(phones).asking!.number };
  };
  const joins = async (phones: Phones, name: string) => { const phone = await asks(phones, name); await phones.confirm(phone.number); return phone; };
  const again = async ({ own, computer }: Pick<Awaited<ReturnType<typeof asks>>, 'own' | 'computer'>) => (await (await PhoneLine.open({ relay: address, computer, own, name: 'Wieder da' })).request('/api/chat')).status;
  return { disk, start, asks, joins, again, now, names, kept, until };
}

test('lässt sich das Koppeln nicht speichern, bleibt das Handy draußen, und der Nutzer erfährt es in einem Satz', async (t) => {
  const { disk, start, asks, joins, again, now, names, kept } = await setUp(t), phones = await start(), phone = await asks(phones, 'Pixel');
  disk.full = true;
  await assert.rejects(phones.confirm(phone.number), { message: 'Das Handy konnte nicht gekoppelt werden. Versuch es bitte noch einmal.' });
  await assert.rejects(phone.line);
  assert.deepEqual(now(phones), { state: 'off', online: false, phones: [] });
  assert.equal(disk.stored, undefined);
  disk.full = false;
  const first = await joins(phones, 'Pixel');
  await assert.rejects(again(phone));
  // Ein gescheitertes zweites Handy lässt das erste gekoppelt.
  const second = await asks(phones, 'Tablet');
  disk.full = true;
  await assert.rejects(phones.confirm(second.number));
  assert.deepEqual([names(phones), kept(), await again(first)], [['Pixel'], ['Pixel'], 200]);
});

test('hat der Rechner keinen sicheren Speicher, bittet er nicht um einen neuen Versuch', async (t) => {
  const { disk, start, asks } = await setUp(t), phones = await start(), phone = await asks(phones, 'Pixel');
  disk.slow = Promise.reject(new NoSafeStore('Kein sicherer Speicher.'));
  await assert.rejects(phones.confirm(phone.number), { message: 'Auf diesem Rechner lässt sich kein Handy koppeln.' });
  assert.equal(disk.stored, undefined);
});

test('das letzte Handy ist auch dann für immer draußen, wenn sich nichts speichern lässt', async (t) => {
  const { disk, start, joins, again, now, until } = await setUp(t), first = await start(), lost = await joins(first, 'Verloren'), line = await lost.line;
  disk.full = true;
  assert.deepEqual(await first.remove(lost.own.shared), { state: 'off', online: false, phones: [] });
  await assert.rejects(line.request('/api/chat'));
  await until(() => !disk.stored);
  await first.end();
  const second = await start();
  assert.deepEqual(now(second), { state: 'off', online: false, phones: [] });
  await assert.rejects(again(lost));
});

test('eins von zweien ist draußen, auch nach einem Neustart, obwohl sich das nie speichern ließ', async (t) => {
  const { disk, start, joins, again, names, until } = await setUp(t), first = await start(), lost = await joins(first, 'Verloren'), other = await joins(first, 'Bleibt');
  disk.full = true;
  await first.remove(lost.own.shared);
  assert.deepEqual(names(first), ['Bleibt']);
  await assert.rejects(again(lost));
  // Das andere arbeitet weiter, bis der Belegritter endet.
  assert.equal(await again(other), 200);
  await until(() => !disk.stored);
  await first.end();
  const second = await start();
  assert.deepEqual(names(second), []);
  await assert.rejects(again(lost));
});

test('gelingt das Speichern später, bleibt das andere Handy über den Neustart gekoppelt', async (t) => {
  const { disk, start, joins, again, names, kept, until } = await setUp(t), first = await start(), lost = await joins(first, 'Verloren'), other = await joins(first, 'Bleibt');
  disk.full = true;
  await first.remove(lost.own.shared);
  await until(() => !disk.stored);
  disk.full = false;
  await until(() => kept().length > 0);
  assert.deepEqual(kept(), ['Bleibt']);
  // Danach ist Ruhe.
  const { writes } = disk;
  await sleep(100);
  assert.equal(disk.writes, writes);
  await first.end();
  const second = await start();
  assert.deepEqual([names(second), await again(other)], [['Bleibt'], 200]);
  await assert.rejects(again(lost));
});

test('zwei schnell nacheinander entfernt: Beide bleiben draußen, das dritte bleibt', async (t) => {
  const { disk, start, joins, again, names, kept, until } = await setUp(t), first = await start(), a = await joins(first, 'A'), b = await joins(first, 'B'), c = await joins(first, 'C');
  const slow = Promise.withResolvers<void>();
  disk.slow = slow.promise;
  await Promise.all([first.remove(a.own.shared), first.remove(b.own.shared)]);
  assert.deepEqual(names(first), ['C']);
  disk.slow = undefined;
  slow.resolve();
  await until(() => kept().length === 1);
  await first.end();
  await start();
  assert.equal(await again(c), 200);
  for (const gone of [a, b]) await assert.rejects(again(gone));
});

test('entfernt, während ein anderes gerade gekoppelt wird: Eins geht, eins kommt', async (t) => {
  const { disk, start, asks, joins, again, names, kept, until } = await setUp(t), first = await start(), lost = await joins(first, 'Verloren'), next = await asks(first, 'Neu');
  const slow = Promise.withResolvers<void>();
  disk.slow = slow.promise;
  const joining = first.confirm(next.number);
  await until(() => disk.writes === 2);
  await first.remove(lost.own.shared);
  await assert.rejects(again(lost));
  disk.slow = undefined;
  slow.resolve();
  await joining;
  assert.deepEqual(names(first), ['Neu']);
  await until(() => kept().length === 1);
  await first.end();
  assert.deepEqual(kept(), ['Neu']);
  await start();
  assert.equal(await again(next), 200);
  await assert.rejects(again(lost));
});

test('nach dem letzten gleich ein neues gekoppelt: Das Löschen nimmt das neue nicht mit', async (t) => {
  const { disk, start, joins, again, kept } = await setUp(t), first = await start(), lost = await joins(first, 'Verloren');
  // Das Löschen klappt erst, wenn das neue schon gespeichert ist. Bis dahin versucht er es immer wieder.
  disk.stuck = true;
  await first.remove(lost.own.shared);
  const next = await joins(first, 'Neu');
  assert.deepEqual(kept(), ['Neu']);
  disk.stuck = false;
  await sleep(100);
  await first.end();
  assert.deepEqual(kept(), ['Neu']);
  await start();
  assert.equal(await again(next), 200);
  await assert.rejects(again(lost));
});

test('entfernt, während er schon endet: Auch das gilt nach dem Neustart, und koppeln lässt sich nichts mehr', async (t) => {
  for (const full of [false, true]) {
    const { disk, start, joins, again, now, names, kept, until } = await setUp(t), first = await start(), lost = await joins(first, 'Verloren'), other = await joins(first, 'Bleibt');
    await first.end();
    await until(() => !now(first).online);
    assert.deepEqual(names(first), ['Verloren', 'Bleibt']);
    disk.full = full;
    await first.remove(lost.own.shared);
    assert.deepEqual(names(first), ['Bleibt']);
    assert.ok(!('code' in await first.pair()));
    await first.end();
    disk.full = false;
    assert.deepEqual(kept(), full ? [] : ['Bleibt']);
    const second = await start();
    await assert.rejects(again(lost));
    if (!full) assert.equal(await again(other), 200);
    // Auch das letzte.
    await second.end();
    if (!full) await second.remove(other.own.shared);
    await second.end();
    assert.equal(disk.stored, undefined);
    const third = await start();
    assert.ok('code' in await third.pair());
    await third.end();
    assert.ok(!('code' in await third.pair()));
  }
});

test('hängt das Speichern, geht nach dem Entfernen und Beenden trotzdem nichts mehr auf', async (t) => {
  const { disk, start, joins, again, names } = await setUp(t), first = await start(), lost = await joins(first, 'Verloren');
  await joins(first, 'Bleibt');
  const slow = Promise.withResolvers<void>();
  disk.slow = slow.promise;
  await first.remove(lost.own.shared);
  await first.end();
  assert.equal(disk.stored, undefined);
  slow.resolve();
  await sleep(20);
  const second = await start();
  assert.deepEqual(names(second), []);
  await assert.rejects(again(lost));
});

test('ein Koppeln, das zu lange dauert, gilt auch später nicht', async (t) => {
  const { disk, start, asks, joins, kept, until } = await setUp(t, { limitMs: 60 }), first = await start();
  await joins(first, 'Bleibt');
  const next = await asks(first, 'Zu spät'), slow = Promise.withResolvers<void>();
  disk.slow = slow.promise;
  const joining = first.confirm(next.number);
  await until(() => disk.writes === 2);
  disk.slow = undefined;
  await assert.rejects(joining, /nicht gekoppelt/);
  slow.resolve();
  await until(() => disk.writes === 3);
  await sleep(20);
  assert.deepEqual(kept(), ['Bleibt']);
});

test('lässt sich die Datei gerade nicht löschen, versucht er es weiter, und das Handy bleibt solange draußen', async (t) => {
  const { disk, start, joins, again, kept, until } = await setUp(t), first = await start(), lost = await joins(first, 'Verloren');
  disk.readOnly = true;
  await first.remove(lost.own.shared);
  await sleep(60);
  assert.deepEqual(kept(), ['Verloren']);
  await assert.rejects(again(lost));
  disk.readOnly = false;
  await until(() => !disk.stored);
});

test('benutzt unseren Vermittler, oder einen eigenen, wenn beide Adressen genannt sind', () => {
  assert.deepEqual(phoneAddresses({}), { relay: 'https://relay.belegritter.ai/', app: 'https://belegritter.ai/app/' });
  const own = { relay: 'https://vermittler.example/', app: 'https://app.example/' };
  assert.deepEqual(phoneAddresses({ BELEGRITTER_VERMITTLER: own.relay, BELEGRITTER_HANDY: own.app }), own);
});

test('mit nur einer eigenen Adresse gibt es den Zugang nicht', async () => {
  const phones = new Phones({ addresses: phoneAddresses({ BELEGRITTER_VERMITTLER: 'https://vermittler.example' }), store: { read: () => assert.fail('liest nichts'), write: () => assert.fail('schreibt nichts'), clear: () => assert.fail('löscht nichts') }, changed: () => undefined });
  await phones.open(() => assert.fail('fragt nichts'));
  assert.deepEqual([phones.setup, await phones.pair()], [{ state: 'unavailable' }, { state: 'unavailable' }]);
});

test('Benachrichtigungen: vom Handy eingeschaltet, nur wenn es ihn nicht zeigt, und wieder aus', async (t) => {
  const server = relay().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, service = pushService(), store = memoryPhones();
  const phones = new Phones({ addresses: { relay: address, app: 'https://app.example' }, store, changed: () => undefined, retryMs: 20, push: service });
  t.after(() => { phones.close(); server.close(); server.closeAllConnections(); });
  await phones.open(() => Promise.resolve(new Response('Server')));
  const setup = await phones.pair();
  assert.ok('code' in setup && setup.code);
  for (let i = 0; i < 200 && !('online' in phones.setup && phones.setup.online); i++) await sleep(10);
  const { secret, ...computer } = readCode(new URL(setup.code.url).hash)!, own = await newPair();
  const line = await PhoneLine.open({ relay: address, computer, own, secret, name: 'Pixel', compare: (n) => void (async () => { while (!('asking' in phones.setup)) await sleep(5); await phones.confirm(n); })() });
  const send = (method: string, path: string, body?: string) => line.request(path, { method, ...(body === undefined ? {} : { body: new TextEncoder().encode(body) }) });
  const { address: { endpoint, p256dh, auth } } = service, said = JSON.stringify({ endpoint, p256dh, auth });

  const { key } = await (await send('GET', '/api/push')).json() as { key: string };
  assert.match(key, /^[\w-]{87}$/);
  assert.equal(await phones.notify('zu früh'), true);
  assert.equal((await send('POST', '/api/push', said.replace('web.push.apple.com', 'boese.example'))).status, 400);
  assert.equal((await send('POST', '/api/push', said)).status, 204);
  assert.deepEqual(await (await send('GET', '/api/push')).json(), { key, endpoint });
  assert.equal((await store.read())?.phones[0]?.push?.endpoint, endpoint, 'Gilt auch nach einem Neustart.');

  await phones.notify('Er sieht ihn gerade.');
  assert.deepEqual(service.shown, []);
  await send('POST', '/api/visible', 'false');
  service.answer(503);
  assert.equal(await phones.notify('Ich habe eine Frage an dich.'), false, 'Kam nicht an.');
  service.answer(201);
  assert.equal(await phones.notify('Ich habe eine Frage an dich.'), true);
  assert.deepEqual([service.shown, service.refused], [['Ich habe eine Frage an dich.'], []]);
  await send('POST', '/api/visible', 'true');
  await phones.notify('Er ist wieder da.');
  assert.equal(service.shown.length, 1);

  await send('POST', '/api/visible', 'false');
  service.answer(410);
  await phones.notify('Erlaubnis zurückgenommen');
  assert.equal((await store.read())?.phones[0]?.push, undefined);
  await send('POST', '/api/push', said);
  assert.equal((await send('DELETE', '/api/push')).status, 204);
  service.answer(201);
  await phones.notify('Ausgeschaltet');
  assert.equal(service.shown.length, 1);
  assert.equal(await (await send('GET', '/api/chat')).text(), 'Server', 'Alles andere geht weiter an den Server.');
  phones.reconnect();
  for (let i = 0; i < 200 && 'online' in phones.setup && phones.setup.online; i++) await sleep(5);
  for (let i = 0; i < 200 && !('online' in phones.setup && phones.setup.online); i++) await sleep(5);
  assert.ok('online' in phones.setup && phones.setup.online, 'Nach dem Aufwachen gleich wieder verbunden.');
});
