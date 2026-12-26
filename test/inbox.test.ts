import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { bringIn, doneFolder, folderIn, maxFileBytes, putIntoInbox, resolveUploads, waitingFiles } from '../src/flow/inbox.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { Logbook } from '../src/storage/logbook.ts';

const pdf = (text: string) => new Uint8Array(Buffer.from(`%PDF-1.7 ${text}`));

const listed = (voucherStatus: string, createdDate = new Date().toISOString()) => ({ last: true, content: [{ id: 'v', voucherType: 'purchaseinvoice', voucherStatus, voucherDate: '2099-01-01', createdDate, contactName: '', totalAmount: 0, archived: false }] });

async function setUp(t: TestContext, upload: (name: string) => Promise<void> = async () => {}) {
  const folder = await mkdtemp(join(tmpdir(), 'belegritter-'));
  const logbook = new Logbook(':memory:');
  t.after(async () => { logbook.close(); await rm(folder, { recursive: true, force: true }); });
  const sent: string[] = [];
  const api = { upload: async (_: Uint8Array, name: string, type: string) => { await upload(name); sent.push(`${name} ${type}`); return { id: 'f', voucherId: 'v' }; } };
  return { folder, logbook, sent, run: () => bringIn({ folder, api, logbook }), done: () => readdir(join(folder, doneFolder)) };
}

test('lädt jeden Beleg einmal hoch und räumt ihn nach „erledigt“', async (t) => {
  const { folder, logbook, sent, run, done } = await setUp(t);
  await writeFile(join(folder, 'a.pdf'), pdf('eins'));
  await writeFile(join(folder, 'b.JPG'), new Uint8Array([0xff, 0xd8, 0xff, 1]));
  assert.deepEqual((await run()).map((r) => r.did), ['uploaded', 'uploaded']);
  assert.deepEqual(sent, ['a.pdf application/pdf', 'b.JPG image/jpeg']);
  // Derselbe Inhalt unter neuem Namen und ein anderer Beleg unter altem Namen.
  await writeFile(join(folder, 'kopie.pdf'), pdf('eins'));
  await writeFile(join(folder, 'a.pdf'), pdf('zwei'));
  assert.deepEqual((await run()).map((r) => [r.name, r.did]), [['a.pdf', 'uploaded'], ['kopie.pdf', 'known']]);
  assert.deepEqual((await done()).sort(), ['a (2).pdf', 'a.pdf', 'b.JPG', 'kopie.pdf']);
  assert.equal(await readFile(join(folder, doneFolder, 'a.pdf'), 'latin1'), '%PDF-1.7 eins', 'Erledigtes wird nie überschrieben');
  assert.deepEqual(await waitingFiles(folder), []);
  assert.match(showEntry(logbook.list()[0]!), /a\.pdf\n {2}hochgeladen\n {2}angekommen, von dir bestätigt/);
});

test('was Lexware nicht nimmt, bleibt mit einem Grund liegen; Unsichtbares und Verweise zählen nicht', async (t) => {
  const { folder, sent, run } = await setUp(t);
  await writeFile(join(folder, 'foto.heic'), 'x');
  await writeFile(join(folder, 'falsch.pdf'), 'kein PDF');
  await writeFile(join(folder, 'riesig.pdf'), Buffer.concat([pdf(''), Buffer.alloc(maxFileBytes)]));
  await writeFile(join(folder, '.DS_Store'), 'x');
  await mkdir(join(folder, 'unterordner'));
  if (process.platform !== 'win32') await symlink(join(folder, 'falsch.pdf'), join(folder, 'verweis.pdf'));
  const results = await run();
  assert.deepEqual(results.map((r) => [r.name, r.did]), [['falsch.pdf', 'refused'], ['foto.heic', 'refused'], ['riesig.pdf', 'refused']]);
  assert.match('why' in results[2]! ? results[2].why : '', /größer als 5 MB/);
  assert.deepEqual(sent, []);
  assert.equal((await waitingFiles(folder)).length, 3);
});

test('bricht die Verbindung ab, wird nachgesehen statt noch einmal hochgeladen', async (t) => {
  let problem: Error | undefined = new TypeError('fetch failed');
  const { folder, logbook, sent, run } = await setUp(t, async () => { if (problem) throw problem; });
  const content = pdf('eins');
  await writeFile(join(folder, 'a.pdf'), content);
  assert.equal((await run())[0]!.did, 'unclear');
  problem = undefined;
  assert.equal((await run())[0]!.did, 'unclear');
  assert.deepEqual(sent, []);

  // Der Nutzer kann ihn inzwischen selbst gebucht haben.
  const account = (file: Uint8Array) => ({
    get: async <T>(path: string) => (path.startsWith('/voucherlist') ? listed('open') : { files: ['f'] }) as T,
    download: async () => file,
  });
  await resolveUploads({ folder, api: account(pdf('anderer')), logbook });
  assert.equal(logbook.unresolvedUploads().length, 1, 'kurz danach kann er noch unterwegs sein');
  await resolveUploads({ folder, api: account(content), logbook });
  assert.deepEqual((await run()).map((r) => r.did), ['known']);
  assert.deepEqual(sent, []);
});

test('Bilder kodiert Lexware neu: nach einem Abbruch bittet er nachzusehen, statt zu raten', async (t) => {
  let down = true;
  const { folder, logbook, run } = await setUp(t, async () => { if (down) throw new TypeError('fetch failed'); });
  const jpg = (...rest: number[]) => new Uint8Array([0xff, 0xd8, 0xff, ...rest]);
  const resolve = (file: Uint8Array) => resolveUploads({ folder, logbook, api: { get: async <T>(path: string) => (path.startsWith('/voucherlist') ? listed('unchecked') : { files: ['f'] }) as T, download: async () => file } }, () => new Date(Date.now() + 600_000));
  await writeFile(join(folder, 'a.jpg'), jpg(1));
  await run();
  await resolve(jpg(2));
  down = false;
  const [last] = await run();
  assert.ok(last && 'why' in last);
  assert.deepEqual([last.did, /Sieh bitte in Lexware nach/.test(last.why)], ['unclear', true]);
  // Kam zu der Zeit gar kein JPG an, war es sicher nicht dabei.
  await resolve(pdf('etwas anderes'));
  assert.equal((await run())[0]!.did, 'uploaded');
});

test('kommt eine E-Rechnung verändert zurück, gilt sie nach einem Abbruch nicht als verloren', async (t) => {
  const { folder, logbook, run } = await setUp(t, async () => { throw new TypeError('fetch failed'); });
  const xml = (id: string) => new Uint8Array(Buffer.from(`<?xml version="1.0"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"><ID>${id}</ID></Invoice>`));
  await writeFile(join(folder, 'a.xml'), xml('1'));
  await run();
  const api = { get: async <T>(path: string) => (path.startsWith('/voucherlist') ? listed('unchecked') : { files: ['f'] }) as T, download: async () => xml('1 ') };
  await resolveUploads({ folder, api, logbook }, () => new Date(Date.now() + 600_000));
  assert.deepEqual([logbook.unresolvedUploads().length, (await run())[0]!.did], [1, 'unclear']);
});

test('nach einer klaren Absage oder wenn er nie ankam, geht ein neuer Versuch', async (t) => {
  let problem: Error | undefined = new LexwareError('Lexware antwortet mit 406.', 406);
  const { folder, logbook, run } = await setUp(t, async () => { if (problem) throw problem; });
  await writeFile(join(folder, 'a.pdf'), pdf('eins'));
  assert.equal((await run())[0]!.did, 'refused');
  problem = new LexwareError('Lexware antwortet mit 502.', 502);
  assert.equal((await run())[0]!.did, 'unclear');
  await resolveUploads({ folder, api: { get: async <T>() => ({ last: true, content: [] }) as T, download: () => Promise.reject(new Error()) }, logbook }, () => new Date(Date.now() + 600_000));
  problem = undefined;
  assert.equal((await run())[0]!.did, 'uploaded');
});

test('Dateien aus der Oberfläche landen nur im Ordner, unter einem ungefährlichen Namen', async (t) => {
  const { folder } = await setUp(t);
  const names = [];
  for (const name of ['../../weg.pdf', 'C:\\Belege\\weg.pdf', '.versteckt.pdf', 'Rechnung: März?.pdf']) names.push(await putIntoInbox(folder, name, pdf(name)));
  assert.deepEqual(names, ['weg.pdf', 'weg (2).pdf', 'versteckt.pdf', 'Rechnung_ März_.pdf']);
  assert.deepEqual((await readdir(folder)).sort(), [...names].sort());
});

test('scheitert Lexware beim Hochladen selbst, kann der Beleg trotzdem da sein: kein zweiter Versuch', async (t) => {
  for (const [status, first] of [[499, 'refused'], [500, 'unclear'], [503, 'unclear']] as const) {
    let calls = 0;
    const { folder, run } = await setUp(t, async () => { calls++; throw new LexwareError(`Lexware antwortet mit ${status}.`, status); });
    await writeFile(join(folder, 'a.pdf'), pdf('eins'));
    assert.deepEqual([(await run())[0]!.did, (await run())[0]!.did, calls], [first, first, first === 'refused' ? 2 : 1], String(status));
  }
});

test('ein anderer Ordner: ein leerer gilt selbst, in einem vollen bekommt er einen eigenen', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'belegritter-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal(await folderIn(root), root);
  await writeFile(join(root, 'Urlaub.pdf'), 'privat');
  const own = join(root, 'Belegritter');
  assert.equal(await folderIn(root), own, 'sonst ginge der Urlaub zu Lexware');
  await mkdir(join(own, 'erledigt'));
  await writeFile(join(own, 'neu.pdf'), 'x');
  assert.equal(await folderIn(own), own, 'seinen eigenen erkennt er wieder');
});
