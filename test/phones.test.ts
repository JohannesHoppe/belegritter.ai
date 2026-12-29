import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { qrCode } from '../src/core/qr.ts';
import { newPair } from '../src/remote/channel.ts';
import { PhoneLine, readCode } from '../src/remote/phone.ts';
import type { Access } from '../src/server/connection.ts';
import { phoneAddresses, Phones } from '../src/server/phones.ts';
import { relay } from '../vermittler/server.ts';

test('koppeln, merken, nach dem Neustart wieder da sein, streichen und vergessen', async (t) => {
  const server = relay().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  let stored: Access | undefined = { key: 'k', organizationId: 'o' };
  const access = { read: () => Promise.resolve(stored), write: (value: Access) => { stored = value; return Promise.resolve(); } };
  const begin = async () => { const phones = new Phones({ addresses: { relay: address, app: 'https://app.example' }, access, changed: () => undefined, today: () => '2026-12-29', retryMs: 20 }); await phones.open(({ path }) => Promise.resolve(new Response(path))); return phones; };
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
  assert.equal(stored?.phones, undefined);
  const next = await first.pair();
  await online(first);
  assert.ok('code' in next && next.code);
  const yes = await shows(next.code.url);
  await first.confirm(seen);
  const line = await yes.line, { computer } = yes;
  assert.equal(await (await line.request('/api/chat')).text(), '/api/chat');
  assert.deepEqual(first.setup, { state: 'on', online: true, phones: [{ id: own.shared, name: 'Pixel', since: '2026-12-29', connected: true }] });
  assert.equal(stored?.key, 'k');
  first.close();

  second = await begin();
  await online(second);
  const again = await PhoneLine.open({ relay: address, computer, own, name: 'Pixel' });
  assert.equal((await again.request('/api/chat')).status, 200);
  assert.deepEqual(await second.remove(own.shared), { state: 'off', online: false, phones: [] });
  assert.deepEqual(stored, { key: 'k', organizationId: 'o' });
});

/** Der Zugang über einen echten Vermittler, mit einem Speicher, der sich beim Schreiben verweigern lässt. */
async function setUp(t: TestContext) {
  const server = relay().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, open: Phones[] = [];
  const disk = { stored: { key: 'k', organizationId: 'o' } as Access, full: false };
  const access = { read: () => Promise.resolve(disk.stored), write: (value: Access) => { if (disk.full) return Promise.reject(new Error('Die Platte ist voll.')); disk.stored = value; return Promise.resolve(); } };
  t.after(() => { for (const phones of open) phones.close(); server.close(); server.closeAllConnections(); });
  const until = async (done: () => boolean) => { for (let i = 0; i < 300; i++) { if (done()) return; await sleep(10); } assert.fail('Es ist nichts geschehen.'); };
  const now = (phones: Phones) => { const { setup } = phones; assert.ok('phones' in setup); return setup; };
  const start = async () => { const phones = new Phones({ addresses: { relay: address, app: 'https://app.example/app/' }, access, changed: () => undefined, retryMs: 20 }); open.push(phones); await phones.open(({ path }) => Promise.resolve(new Response(path))); return phones; };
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
  const again = ({ own, computer }: Pick<Awaited<ReturnType<typeof asks>>, 'own' | 'computer'>) => PhoneLine.open({ relay: address, computer, own, name: 'Wieder da' });
  return { disk, start, asks, again, now, until };
}

test('lässt sich das Koppeln nicht speichern, bleibt das Handy draußen, und der Nutzer erfährt es', async (t) => {
  const { disk, start, asks, again, now } = await setUp(t), phones = await start(), phone = await asks(phones, 'Pixel');
  disk.full = true;
  await assert.rejects(phones.confirm(phone.number), /nicht gekoppelt.*Die Platte ist voll/);
  await assert.rejects(phone.line);
  assert.deepEqual(now(phones), { state: 'off', online: false, phones: [] });
  assert.equal(disk.stored.phones, undefined);
  disk.full = false;
  const next = await asks(phones, 'Pixel');
  await assert.rejects(again(phone));
  await phones.confirm(next.number);
  assert.equal((await (await next.line).request('/api/chat')).status, 200);
});

test('lässt sich das Streichen nicht speichern, ist das Handy gesperrt, gilt aber nicht als erledigt', async (t) => {
  const { disk, start, asks, again, now, until } = await setUp(t), first = await start(), lost = await asks(first, 'Verloren');
  await first.confirm(lost.number);
  const kept = await asks(first, 'Bleibt');
  await first.confirm(kept.number);
  const line = await lost.line;
  disk.full = true;
  await assert.rejects(first.remove(lost.own.shared), /nicht speichern.*Die Platte ist voll/);
  await assert.rejects(line.request('/api/chat'));
  await assert.rejects(again(lost));
  assert.deepEqual(now(first).phones.map((p) => [p.name, p.connected]), [['Verloren', false], ['Bleibt', true]]);
  assert.match(now(first).message!, /Noch nicht gestrichen: Verloren\. .*Nach einem Neustart wäre er wieder offen/);

  // Genau davor warnt die Meldung.
  first.close();
  const second = await start();
  await until(() => now(second).online);
  assert.equal((await (await again(lost)).request('/api/chat')).status, 200);
  await assert.rejects(second.remove(lost.own.shared));

  // Beim nächsten Versuch klappt es, und das übersteht den Neustart.
  disk.full = false;
  await second.remove(lost.own.shared);
  assert.equal(now(second).message, undefined);
  second.close();
  const third = await start();
  await until(() => now(third).online);
  assert.deepEqual(now(third).phones.map((p) => p.name), ['Bleibt']);
  await assert.rejects(again(lost));
  assert.equal((await (await again(kept)).request('/api/chat')).status, 200);
});

test('auch das letzte Handy bleibt mit Hinweis stehen, wenn sich das Streichen nicht speichern lässt', async (t) => {
  const { disk, start, asks, again, now, until } = await setUp(t), first = await start(), lost = await asks(first, 'Verloren');
  await first.confirm(lost.number);
  disk.full = true;
  await assert.rejects(first.remove(lost.own.shared), /nicht speichern/);
  assert.equal(now(first).state, 'on');
  assert.deepEqual(now(first).phones.map((p) => p.name), ['Verloren']);
  assert.match(now(first).message!, /Noch nicht gestrichen: Verloren/);
  await assert.rejects(again(lost));
  first.close();
  const second = await start();
  await until(() => now(second).online);
  assert.deepEqual(now(second).phones.map((p) => p.name), ['Verloren']);
  disk.full = false;
  assert.deepEqual(await second.remove(lost.own.shared), { state: 'off', online: false, phones: [] });
  assert.deepEqual(disk.stored, { key: 'k', organizationId: 'o' });
});

test('ein gesperrtes Handy verschwindet auch, wenn danach etwas anderes gespeichert wird', async (t) => {
  const { disk, start, asks, now } = await setUp(t), phones = await start(), lost = await asks(phones, 'Verloren');
  await phones.confirm(lost.number);
  disk.full = true;
  await assert.rejects(phones.remove(lost.own.shared));
  disk.full = false;
  const next = await asks(phones, 'Neu');
  await phones.confirm(next.number);
  assert.deepEqual([now(phones).phones.map((p) => p.name), now(phones).message, disk.stored.phones?.phones.map((p) => p.name)], [['Neu'], undefined, ['Neu']]);
});

test('ohne Vermittler gibt es den Zugang nicht', async () => {
  const phones = new Phones({ addresses: phoneAddresses({ BELEGRITTER_VERMITTLER: 'https://vermittler.example' }), access: { read: () => assert.fail('liest nichts'), write: () => assert.fail('schreibt nichts') }, changed: () => undefined });
  await phones.open(() => assert.fail('fragt nichts'));
  assert.deepEqual([phones.setup, await phones.pair()], [{ state: 'unavailable' }, { state: 'unavailable' }]);
});
