import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { proxyFrom } from '../desktop/proxy.ts';
import { useProxy } from '../src/server/proxy.ts';

test('liest aus der Auskunft des Betriebssystems den ersten Weg, den Node gehen kann', () => {
  for (const [said, address] of [
    ['DIRECT', ''], ['', ''], ['PROXY proxy.example:8080', 'http://proxy.example:8080'], ['HTTPS proxy.example:443; DIRECT', 'https://proxy.example:443'],
    ['DIRECT; PROXY proxy.example:8080', ''], ['SOCKS5 proxy.example:1080', ''], ['SOCKS proxy.example:1080; PROXY proxy.example:8080', 'http://proxy.example:8080'],
  ] as const) assert.equal(proxyFrom(said), address, said);
});

test('mit Proxy läuft alles darüber außer dem eigenen Netz, und ohne ihn sofort wieder direkt', async (t) => {
  const through: string[] = [];
  const proxy = createServer((req, res) => { through.push(req.url!); res.end('Proxy'); }).on('connect', (req, socket) => { through.push(req.url!); socket.end('HTTP/1.1 502 Nein\r\n\r\n'); });
  const here = createServer((_req, res) => { res.end('nah'); });
  t.after(() => { useProxy(''); proxy.close(); here.close(); proxy.closeAllConnections(); here.closeAllConnections(); });
  for (const one of [proxy, here]) await new Promise<void>((done) => { one.listen(0, '127.0.0.1', done); });
  const at = (one: typeof proxy) => `http://127.0.0.1:${(one.address() as AddressInfo).port}`;

  useProxy(at(proxy));
  await assert.rejects(fetch('https://weit.example/'));
  assert.deepEqual(through, ['weit.example:443']);
  assert.equal(await (await fetch(at(here))).text(), 'nah');
  assert.equal(through.length, 1);

  useProxy('');
  await assert.rejects(fetch('https://weit.example/'));
  assert.equal(through.length, 1);
});
