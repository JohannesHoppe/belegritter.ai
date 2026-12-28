import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { serve } from '../src/server/http.ts';

const start = (port: number) => serve({ port, assets: '' } as unknown as Parameters<typeof serve>[0]);

test('er nimmt wieder den Port vom letzten Mal, damit sich der Browser seine Einstellungen merkt, und sonst einen freien', async (t) => {
  const first = await start(0);
  await first.close();
  const again = await start(first.port);
  assert.equal(again.port, first.port);
  await again.close();
  const other = createServer();
  await new Promise<void>((resolve) => { other.listen(0, '127.0.0.1', resolve); });
  t.after(() => { other.close(); });
  const taken = (other.address() as AddressInfo).port, elsewhere = await start(taken);
  assert.notEqual(elsewhere.port, taken);
  assert.ok(elsewhere.url.includes(`:${elsewhere.port}/`));
  await elsewhere.close();
});
