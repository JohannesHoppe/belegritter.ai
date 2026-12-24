import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { openBrowser } from '../src/browser.ts';
import type { Recorded } from '../src/debug/recorder.ts';
import { startRecording } from '../src/debug/startRecording.ts';
import { showEvent } from '../src/recording.ts';
import { Live } from '../src/server/live.ts';

async function setUp(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  // Aufgeräumt wird in der Reihenfolge der Anmeldung. Windows löscht den Ordner aber erst, wenn der Browser darin zu ist.
  const closeFirst: (() => unknown)[] = [];
  t.after(async () => {
    for (const close of closeFirst) await close();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  const recording = startRecording(join(dir, 'mitschnitt'), { trial: true });
  const events = async () => (await readFile(join(recording.folder, 'ereignisse.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as Recorded);
  const everything = async () => (await Promise.all((await readdir(recording.folder)).map((f) => readFile(join(recording.folder, f), 'latin1')))).join('\n');
  return { dir, recording, events, everything, closeFirst };
}

test('jeder Aufruf steht mit Eingabe, Ergebnis und Fehler im Mitschnitt, Dateien liegen daneben', async (t) => {
  const { recording, events } = await setUp(t);
  class Source {
    #answer = 41;
    next() { return ++this.#answer; }
    async list() { return [{ name: 'Turmfunk' }]; }
    async download(_id: string) { return new TextEncoder().encode('%PDF-1.4 erfunden'); }
    async fail() { throw new Error('Lexware antwortet mit 500.'); }
  }
  const source = recording.watch(new Source(), 'lexware');
  assert.equal(source.next(), 42);
  assert.deepEqual([await source.list(), await source.list()], [[{ name: 'Turmfunk' }], [{ name: 'Turmfunk' }]]);
  await source.download('a');
  await assert.rejects(source.fail(), /500/);
  const calls = (await events()).filter((e) => e.kind === 'call');
  assert.deepEqual(calls.map((c) => c['what']), ['lexware.next', 'lexware.list', 'lexware.list', 'lexware.download', 'lexware.fail']);
  assert.deepEqual([calls[0]!['result'], calls[1]!['result'], calls[2]!['sameAs']], [42, [{ name: 'Turmfunk' }], calls[1]!.nr]);
  const { file } = calls[3]!['result'] as { file: string };
  assert.equal(await readFile(join(recording.folder, file), 'utf8'), '%PDF-1.4 erfunden');
  assert.match((calls[4]!['error'] as Error).stack!, /recording\.test/);
  assert.match(showEvent(calls[4]!), /lexware\.fail\(\) FEHLER Lexware antwortet mit 500\./);
});

test('lässt sich der Mitschnitt nicht schreiben, geht die Arbeit trotzdem weiter', async (t) => {
  const { recording } = await setUp(t);
  const problem = t.mock.method(console, 'error', () => {});
  await rm(recording.folder, { recursive: true });
  const source = recording.watch({ next: () => 42 }, 'lexware');
  assert.deepEqual([source.next(), source.next(), problem.mock.callCount()], [42, 42, 1]);
});

test('Schritte und Aufgaben stehen je einmal je Stand da', async (t) => {
  const { recording, events } = await setUp(t);
  const live = new Live(undefined, { recording: true });
  recording.follow(live);
  await live.exclusive('bookReceipts', () => live.step('api', 'Ich lese.', async () => {}));
  await assert.rejects(live.step('browser', 'Ich klicke.', () => Promise.reject(new Error('weg'))));
  assert.deepEqual((await events()).slice(1).map((e) => e['running'] ?? `${String(e['text'])} ${String(e['state'])}`), ['bookReceipts', 'Ich lese. running', 'Ich lese. done', 'nichts', 'Ich klicke. running', 'Ich klicke. failed']);
  assert.equal(live.activity.recording, true);
  assert.equal(new Live().activity.recording, undefined);
});

test('im Fenster: was zu sehen war und was geklickt wurde, aber nie ein Kennwort', async (t) => {
  const { dir, recording, events, everything, closeFirst } = await setUp(t);
  const pages: Record<string, string> = {
    '/anmelden': '<input name="benutzer" value="ritter"><input type="password" name="kennwort"><button onclick="location.href=\'/umsaetze?code=einmalig\'">Anmelden</button>',
    '/umsaetze': '<h1>Umsätze</h1><label>Suche <input name="suche"></label><button onclick="this.after(\'Turmfunk 39,90 €\')">Zuordnen</button><script>const geheim = "im-skript"</script>',
  };
  const server = createServer((req, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(pages[req.url!.split('?')[0]!] ?? ''); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  closeFirst.push(() => server.close());
  const browser = await openBrowser({ visible: false, profileDir: join(dir, 'profil') });
  closeFirst.push(() => browser.close());
  await recording.prepare(browser.context);
  const until = async (ready: () => Promise<boolean>) => { for (const deadline = Date.now() + 10_000; !await ready();) { assert.ok(Date.now() < deadline, JSON.stringify(await events(), null, 1)); await new Promise((r) => setTimeout(r, 100)); } };
  const page = browser.context.pages()[0]!;
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/anmelden`);
  await page.locator('[type=password]').fill('streng-geheim');
  await until(async () => (await events()).some((e) => e['signIn'] === true));
  await page.getByRole('button').click();
  await page.getByLabel('Suche').fill('T-1');
  await page.getByRole('button', { name: 'Zuordnen' }).click();
  await page.getByText('Turmfunk').waitFor();
  assert.equal(await page.evaluate(() => 'belegritterTell' in globalThis || 'belegritterWatching' in globalThis), false, 'die Seite merkt nichts');
  await until(async () => (await everything()).includes(Buffer.from('Turmfunk 39,90 €').toString('latin1')));
  const failing = recording.watch({ click: () => { throw new Error('Knopf fehlt'); } }, 'lexware');
  assert.throws(() => failing.click(), /Knopf fehlt/);
  await until(async () => (await readdir(recording.folder)).some((f) => f.endsWith('.html')));

  const all = await events();
  assert.deepEqual(all.filter((e) => e.kind === 'action').map((e) => [e['did'], e['name'], e['value']]), [['click', '', undefined], ['change', 'Suche', 'T-1'], ['click', 'Zuordnen', undefined]]);
  const text = await everything();
  assert.match(text, /suche = T-1/);
  for (const secret of ['streng-geheim', 'einmalig', 'im-skript']) assert.ok(!text.includes(secret), secret);
});
