/** Der Speicher der Desktop-App über den ganzen Weg: vom Server durch die Hülle bis in die Datei. Nur die Verschlüsselung von Electron ist nachgestellt. */
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { newPhoneAccess } from '../src/remote/host.ts';
import { shellPhones, shellStore, type FromShell, type Shell, type ToShell } from '../src/server/accessStore.ts';
import { NoSafeStore } from '../src/server/phoneStore.ts';
import { Connection, keep, type Access, type AccessStore } from '../src/server/connection.ts';
import { testFolder } from './fixtures/testFolder.ts';

const electron = `export const safeStorage = {
  getSelectedStorageBackend: () => globalThis.backend ?? 'nachgestellt',
  encryptStringAsync: async (text) => { await globalThis.beforeEncrypting?.(); return Buffer.from(text, 'utf8').reverse(); },
  decryptStringAsync: async (stored) => ({ result: Buffer.from(stored).reverse().toString('utf8') }),
};`;
registerHooks({ resolve: (name, context, next) => name === 'electron' ? { url: `data:text/javascript,${encodeURIComponent(electron)}`, shortCircuit: true } : next(name, context) });
const { clearPhones, noSafeStore, readAccess, readPhones, writeAccess, writePhones } = await import('../desktop/access.ts');

/** Jedes Feld, das es gibt. Kommt eines dazu, verlangt die Typprüfung es auch hier. */
const everything: Required<Access> = {
  key: 'k', organizationId: 'o', mail: { refresh: 'postfach' }, ai: { provider: 'anthropic', key: 'ki' } as Required<Access>['ai'],
  openai: { host: 'urn:uuid:1' } as Required<Access>['openai'],
};

async function setUp(t: TestContext, stored?: Access) {
  const directory = await testFolder(t), path = join(directory, 'zugang');
  if (stored) await writeAccess(path, stored);
  const listeners = new Set<(event: { data: FromShell }) => void>(), broken = { write: false, slowRead: 0 };
  /** Antwortet wie desktop/main.ts, auf Wunsch langsam oder mit einem Fehler. */
  const answer = async (message: ToShell) => {
    assert.ok('id' in message);
    const { id } = message, handys = `${path}-handys`;
    let data: FromShell;
    try {
      if ('phones' in message) {
        if (message.phones === 'read') { const phones = await readPhones(handys); data = phones ? { id, phones } : { id }; }
        else { if (message.phones === 'write') await writePhones(handys, message.value); else clearPhones(handys); data = { id }; }
      } else if (message.access === 'read') { const access = await readAccess(path); await sleep(broken.slowRead); data = access ? { id, access } : { id }; }
      else { if (broken.write) throw new Error('Kein sicherer Speicher.'); await writeAccess(path, message.value); data = { id }; }
    } catch (error) { data = { id, problem: (error as Error).message, ...(noSafeStore() ? { noSafeStore: true } : {}) }; }
    for (const listener of [...listeners]) listener({ data });
  };
  const shell: Shell = { postMessage: (message) => { void answer(message); }, on: (_, l) => { listeners.add(l); }, off: (_, l) => { listeners.delete(l); } };
  return { directory, path, broken, store: shellStore(shell), phones: shellPhones(shell), restart: () => shellStore(shell), read: () => readAccess(path) };
}

test('jedes gespeicherte Feld kommt zurück, zusammen und einzeln', async (t) => {
  const { store, read } = await setUp(t);
  await store.write(everything);
  assert.deepEqual([await store.read(), await read()], [everything, everything]);
  const { key, organizationId, ...rest } = everything;
  for (const one of [{ key, organizationId }, ...Object.entries(rest).map(([name, value]) => ({ [name]: value }))]) {
    await store.write(one);
    assert.deepEqual(await store.read(), one);
  }
  await store.write({});
  assert.equal(await store.read(), undefined);
});

/** Lexware kennt jeden Schlüssel und nennt immer denselben Betrieb. */
const connectionTo = (store: AccessStore) => new Connection(store, { useKey: () => undefined, get: async <T>() => { await sleep(3); return { organizationId: everything.organizationId } as T; } }, async () => undefined, {} as never, { owner: undefined, own: () => undefined }, {} as never);

test('Unlesbares überschreibt nur ein neuer Lexware-Schlüssel, und der übersteht den Neustart', async (t) => {
  const { path, store, read, restart } = await setUp(t);
  await writeFile(path, 'kaputt');
  await assert.rejects(store.read(), /nicht lesen/);
  await assert.rejects(keep(store, 'mail', everything.mail), /nicht lesen/);
  assert.equal(await readFile(path, 'utf8'), 'kaputt');

  // Die Meldung bittet um einen neuen Schlüssel. Danach ist alles wieder in Ordnung.
  assert.deepEqual(await connectionTo(store).open('neu'), { state: 'ready' });
  assert.deepEqual(await read(), { key: 'neu', organizationId: 'o' });
  const later = restart();
  assert.deepEqual(await connectionTo(later).open(), { state: 'ready' });
  await keep(later, 'mail', everything.mail);
  assert.deepEqual(await restart().read(), { key: 'neu', organizationId: 'o', mail: everything.mail });
});

test('Postfach trennen, OpenAI merken, Assistent einrichten und Lexware neu verbinden, alles zugleich: Nichts geht verloren, nichts kommt zurück', async (t) => {
  const { key, organizationId, mail } = everything, { broken, store, read } = await setUp(t, { key, organizationId, mail });
  broken.slowRead = 5;
  const connection = connectionTo(store);
  await Promise.all([keep(store, 'openai', everything.openai), keep(store, 'mail', undefined), connection.open('neu'), keep(store, 'ai', everything.ai)]);
  assert.deepEqual(await read(), { key: 'neu', organizationId, openai: everything.openai, ai: everything.ai });
});

test('ein Schreiben, das scheitert, während ein Lesen läuft, gilt nicht als gelungen', async (t) => {
  const { broken, store, read } = await setUp(t, everything);
  Object.assign(broken, { write: true, slowRead: 20 });
  const [reading, writing] = await Promise.allSettled([store.read(), store.write({})]);
  assert.deepEqual(reading, { status: 'fulfilled', value: everything });
  assert.equal(writing.status, 'rejected');
  // Und umgekehrt: Ein Schreiben gilt nicht als gescheitert, weil das Lesen daneben etwas meldet.
  await assert.rejects(keep(store, 'mail', undefined), /Kein sicherer Speicher/);
  assert.deepEqual(await read(), everything);
  // Ein gescheiterter Schritt hält die folgenden nicht auf.
  broken.write = false;
  await keep(store, 'mail', undefined);
  assert.equal((await read())!.mail, undefined);
});

const two = { ...await newPhoneAccess(), phones: [{ shared: 'a', name: 'Pixel', since: '2026-12-29' }, { shared: 'b', name: 'Tablet', since: '2026-12-29' }] };
const slow = globalThis as { beforeEncrypting?: (() => Promise<void>) | undefined };

test('die Handys liegen in ihrer eigenen Datei, das Löschen lässt alle anderen Zugänge stehen', async (t) => {
  const { directory, store, phones, read } = await setUp(t, everything);
  assert.equal(await phones.read(), undefined);
  await Promise.all([phones.write(two), store.write(everything)]);
  assert.deepEqual([await phones.read(), await read()], [two, everything]);
  await phones.clear();
  await phones.clear();
  assert.deepEqual([await phones.read(), await read(), await readdir(directory)], [undefined, everything, ['zugang']]);
});

test('ein Schreiben, das am Schlüsselbund hängt, legt nach dem Löschen nichts mehr ab', async (t) => {
  const { directory, phones } = await setUp(t, everything);
  await phones.write(two);
  const unlocked = Promise.withResolvers<void>();
  t.after(() => { slow.beforeEncrypting = undefined; });
  slow.beforeEncrypting = () => unlocked.promise;
  const late = assert.rejects(phones.write(two), /neuerer Stand/);
  await phones.clear();
  unlocked.resolve();
  await late;
  assert.deepEqual([await phones.read(), await readdir(directory)], [undefined, ['zugang']]);
});

test('nur wo es nie einen sicheren Speicher gibt, sagt die Hülle das dazu', async (t) => {
  const { phones, store } = await setUp(t), machine = globalThis as { backend?: string | undefined }, { platform } = process;
  t.after(() => { machine.backend = undefined; slow.beforeEncrypting = undefined; Object.defineProperty(process, 'platform', { value: platform }); });
  // Ein gesperrter Schlüsselbund geht wieder auf.
  slow.beforeEncrypting = () => Promise.reject(new Error('gesperrt'));
  await assert.rejects(phones.write(two), (error) => !(error instanceof NoSafeStore));
  slow.beforeEncrypting = undefined;
  Object.defineProperty(process, 'platform', { value: 'linux' });
  await phones.write(two);
  machine.backend = 'basic_text';
  await assert.rejects(phones.write(two), NoSafeStore);
  await assert.rejects(store.write(everything), /keinen sicheren Speicher/);
});

test('unter Linux zählt das bekannte Ersatzkennwort bei gesperrtem Schlüsselbund nicht als Speicher', async (t) => {
  t.mock.method(console, 'error', () => {});
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!, { safeStorage } = await import('electron');
  t.after(() => { Object.defineProperty(process, 'platform', platform); });
  const path = join(await testFolder(t), 'zugang');
  await writeAccess(path, everything);
  const before = await readFile(path);
  Object.defineProperty(process, 'platform', { value: 'linux' });
  const encrypt = t.mock.method(safeStorage, 'encryptStringAsync', async () => Buffer.from('v10geheim'));
  await assert.rejects(writeAccess(path, { ...everything, key: 'neu' }), /keinen sicheren Speicher/);
  assert.deepEqual(await readFile(path), before, 'das Alte bleibt liegen');
  encrypt.mock.mockImplementation(async () => Buffer.from('v11geheim'));
  await writeAccess(path, everything);
  assert.equal(await readFile(path, 'utf8'), 'v11geheim');
});
