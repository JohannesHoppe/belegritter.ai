import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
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

test('ohne Vermittler gibt es den Zugang nicht', async () => {
  const phones = new Phones({ addresses: phoneAddresses({ BELEGRITTER_VERMITTLER: 'https://vermittler.example' }), access: { read: () => assert.fail('liest nichts'), write: () => assert.fail('schreibt nichts') }, changed: () => undefined });
  await phones.open(() => assert.fail('fragt nichts'));
  assert.deepEqual([phones.setup, await phones.pair()], [{ state: 'unavailable' }, { state: 'unavailable' }]);
});
