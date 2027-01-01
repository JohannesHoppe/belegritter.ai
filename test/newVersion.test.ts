import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newerThan, NewVersion } from '../src/server/newVersion.ts';

const release = (tag_name: string, over: object = {}) => ({ tag_name, body: '', draft: false, prerelease: false, assets: [{ name: 'Belegritter-Setup.exe' }, { name: 'Belegritter.dmg' }], ...over });

test('nennt die höchste neuere Version, nach Zahlen und nicht nach Buchstaben', () => {
  assert.equal(newerThan('0.1.0', [release('v0.1.0')]), undefined);
  assert.equal(newerThan('0.2.0', [release('v0.1.9')]), undefined, 'eine ältere ist nicht neu');
  assert.deepEqual(newerThan('0.9.0', [release('v0.9.1'), release('v0.10.0')]), { version: '0.10.0', urgent: false });
});

test('was noch nicht für jeden zu haben ist, zählt nicht', () => {
  assert.equal(newerThan('0.1.0', [release('v0.2.0', { assets: [{ name: 'Belegritter.deb' }] }), release('v0.3.0', { draft: true }), release('v0.4.0', { prerelease: true }), release('probe')]), undefined);
});

test('ein übersprungenes Sicherheitsupdate bleibt dringend, ein schon eingespieltes nicht', () => {
  const listed = [release('v0.3.0'), release('v0.2.0', { body: 'Dies ist ein Sicherheitsupdate.' })];
  assert.deepEqual(newerThan('0.1.0', listed), { version: '0.3.0', urgent: true });
  assert.deepEqual(newerThan('0.2.0', listed), { version: '0.3.0', urgent: false });
});

test('fragt einmal am Tag, schickt nichts über den Nutzer mit und meldet sich nur bei Neuem', async () => {
  const asked: [string, unknown][] = [];
  let now = 1, changes = 0, answer = () => Response.json([release('v0.2.0')]);
  const look = new NewVersion({ current: '0.1.0', changed: () => { changes++; }, now: () => now, fetch: async (url, init) => { asked.push([String(url), init?.headers]); return answer(); } });
  await look.look();
  await look.look();
  assert.deepEqual(asked, [['https://api.github.com/repos/JohannesHoppe/belegritter.ai/releases?per_page=30', { Accept: 'application/vnd.github+json', 'User-Agent': 'Belegritter' }]]);
  assert.deepEqual([look.found, changes], [{ version: '0.2.0', urgent: false }, 1]);
  now += 24 * 60 * 60_000;
  await look.look();
  assert.deepEqual([asked.length, changes], [2, 1]);
});

test('ohne Netz bleibt der letzte Stand, und nach einer Stunde fragt er wieder', async (t) => {
  t.mock.method(console, 'error', () => undefined);
  let now = 1, asked = 0;
  const answers = [() => { throw new TypeError('fetch failed'); }, () => new Response('', { status: 403 }), () => Response.json({ message: 'kaputt' }), () => Response.json([release('v0.2.0')])];
  const look = new NewVersion({ current: '0.1.0', changed: () => undefined, now: () => now, fetch: async () => answers[asked++]!() });
  for (const expected of [undefined, undefined, undefined, '0.2.0']) {
    await look.look();
    await look.look();
    assert.equal(look.found?.version, expected);
    now += 60 * 60_000;
  }
  assert.equal(asked, 4);
});

test('eine Fassung ohne Versionsnummer fragt nie', async () => {
  const look = new NewVersion({ current: '0.0.0', changed: () => undefined, fetch: async () => assert.fail('gefragt') });
  await look.look();
  assert.equal(look.found, undefined);
});
