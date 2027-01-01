/** Die Anmeldung bei Lexware überdauert einen Neustart. Cookies und Schlüsselspeicher von Electron sind nachgestellt. */
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { Cookie, CookiesSetDetails } from 'electron';
import { bringBackSignIn, keepSignIn, type Lock } from '../desktop/keptSignIn.ts';

const cookie: Cookie = { name: 'sitzung', value: 'erfundener-wert', domain: 'app.lexware.example', hostOnly: true, path: '/', secure: true, httpOnly: true, session: true, sameSite: 'lax' };
const jar = (cookies: Cookie[], set: CookiesSetDetails[] = []) => ({ get: async () => cookies, set: async (one: CookiesSetDetails) => { set.push(one); } });
const lock: Lock = {
  encryptStringAsync: async (text) => Buffer.from(text, 'utf8').reverse(),
  decryptStringAsync: async (stored) => ({ shouldReEncrypt: false, result: Buffer.from(stored).reverse().toString('utf8') }),
};
const broken: Lock = { encryptStringAsync: async () => { throw new Error('gesperrt'); }, decryptStringAsync: async () => { throw new Error('gesperrt'); } };

async function setUp(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-anmeldung-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const said = t.mock.method(console, 'error', () => {}).mock;
  return { directory, file: join(directory, 'anmeldung.json'), said };
}

for (const [how, safe] of [['mit Schlüsselspeicher verschlüsselt', lock], ['ohne Schlüsselspeicher nur für den Nutzer lesbar', undefined]] as const) {
  test(`die Anmeldung kommt nach einem Neustart zurück, ${how}`, async (t) => {
    const { directory, file } = await setUp(t), set: CookiesSetDetails[] = [];
    await keepSignIn(jar([cookie]), file, safe);
    assert.equal((await readFile(file, 'utf8')).includes(cookie.value), !safe);
    if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.deepEqual(await readdir(directory), ['anmeldung.json']);
    await bringBackSignIn(jar([], set), file, safe);
    assert.deepEqual(set, [{ url: 'https://app.lexware.example/', name: 'sitzung', value: 'erfundener-wert', path: '/', sameSite: 'lax', secure: true, httpOnly: true }]);
  });
}

test('ist der Schlüsselspeicher gesperrt, schreibt er nichts unverschlüsselt und lässt die alte Datei stehen', async (t) => {
  const { directory, file } = await setUp(t);
  await keepSignIn(jar([cookie]), file, lock);
  const before = await readFile(file);
  await assert.rejects(keepSignIn(jar([]), file, broken), /gesperrt/);
  assert.deepEqual(await readFile(file), before);
  assert.deepEqual(await readdir(directory), ['anmeldung.json']);
});

test('lässt sich die Datei nicht lesen, meldet er sich neu an, und der Inhalt steht nie im Protokoll', async (t) => {
  const { file, said } = await setUp(t), set: CookiesSetDetails[] = [];
  await bringBackSignIn(jar([], set), file, lock);
  assert.equal(said.callCount(), 0, 'beim ersten Mal gibt es noch keine');
  await writeFile(file, 'erfundener-wert');
  for (const safe of [lock, broken, undefined]) await bringBackSignIn(jar([], set), file, safe);
  assert.deepEqual(set, []);
  assert.equal(said.callCount(), 3);
  assert.ok(!JSON.stringify(said.calls.map((c) => c.arguments)).includes('erfundener-wert'));
});
