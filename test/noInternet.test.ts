import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { get } from 'node:https';
import type { AddressInfo } from 'node:net';
import { connect } from 'node:net';
import { test } from 'node:test';

test('kein Test kommt ins Internet, der eigene Rechner bleibt erreichbar', async (t) => {
  const blocked = /wollte ins Internet: beispiel\.invalid/;
  await assert.rejects(fetch('http://beispiel.invalid/'), (error: Error) => blocked.test(String(error.cause)));
  await assert.rejects(fetch('https://beispiel.invalid/'), (error: Error) => blocked.test(String(error.cause)));
  assert.throws(() => connect(80, 'beispiel.invalid'), blocked);
  assert.throws(() => connect({ port: 80, host: 'beispiel.invalid' }), blocked);
  assert.throws(() => get('https://beispiel.invalid/'), blocked);
  const server = createServer((_, response) => { response.end('da'); }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  assert.equal(await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`)).text(), 'da');
});
