import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { dueForSearch, fitsPayment, mailQueries, searchWord } from '../src/core/mailSearch.ts';
import { readText, type ReadValues } from '../src/core/readText.ts';
import { searchMail, type Wanted } from '../src/flow/searchMail.ts';
import type { Mailbox } from '../src/mail/gmail.ts';
import { Stopped } from '../src/lexware/publicApi.ts';
import { Gmail } from '../src/mail/gmail.ts';
import { readGoogleApp } from '../src/mail/googleApp.ts';
import { MailSignedOut, readOnly, signInToGoogle } from '../src/mail/googleSignIn.ts';
import type { Access } from '../src/server/connection.ts';
import { Postbox } from '../src/server/postbox.ts';
import { MailStore } from '../src/storage/mailStore.ts';
import { testFolder } from './fixtures/testFolder.ts';
import { removeFolder } from './fixtures/removeFolder.ts';

const line: Wanted = { id: 'u1', name: 'Turmfunk Telekom GmbH', purpose: 'Kd 4711 RG TF-20261 sagt Danke', date: '2026-11-07', cents: -3990 };
const invoice = (number: string, day = '05.11.2026', total = '39,90', supplier = 'Turmfunk Telekom GmbH') => `${supplier}\nSignalstraße 7, 10001 Beispielstadt\nElektro Ritterberg\nBurgweg 1\n12345 Musterstadt\nRechnung\nRechnungsnummer: ${number}\nDatum: ${day}\nGesamtbetrag brutto  ${total} €`;
const found = (more: Partial<ReadValues> = {}): ReadValues => ({ kind: 'invoice', supplier: 'Turmfunk Telekom GmbH', number: 'X-1', date: '2026-11-05', grossCents: 3990, ibans: [], positions: [], ...more });

test('gesucht wird erst nach dem Namen, dann nach dem Betrag, und nie in Gesendetem', () => {
  const [name, amount] = mailQueries(line);
  assert.match(name!, /^has:attachment -in:sent -in:drafts after:\d{10} before:\d{10} "turmfunk"$/);
  assert.match(amount!, /\{"39,90" "39\.90"\}$/);
  assert.equal(searchWord({ name: 'PayPal Europe S.a.r.l.', purpose: 'Rabenpost, Ihr Einkauf' }), 'rabenpost', 'der Zahlungsdienst verschickt die Rechnung nicht');
  assert.equal(mailQueries({ ...line, name: 'PayPal', purpose: '123' }).length, 1);
});

test('eine Rechnung passt nur mit Betrag, Zeit und Absender', () => {
  assert.equal(fitsPayment(line, found()), 'sure');
  assert.equal(fitsPayment(line, found({ supplier: 'Rabenpost' })), 'maybe');
  assert.equal(fitsPayment(line, found({ supplier: 'Sammellieferant' })), 'maybe');
  assert.equal(fitsPayment(line, found({ supplier: 'Abrechnung Süd', number: 'TF-20261', date: '2026-10-01' })), 'sure', 'die Nummer steht im Verwendungszweck');
  for (const more of [{ grossCents: 3991 }, { grossCents: -3990 }, { kind: 'creditNote' as const }, { date: '2026-10-17' }, { number: 'TF-20261', date: '2026-09-27' }]) assert.equal(fitsPayment(line, found(more)), undefined, JSON.stringify(more));
  assert.equal(fitsPayment({ ...line, cents: 3990 }, found()), undefined, 'ein Eingang braucht keinen Beleg');
});

/** Ein Postfach aus Texten. Jeder Anhang ist ein PDF, dessen Inhalt nach dem Kopf der Text ist. */
function played(mails: Record<string, Record<string, string>>, by: (query: string) => string[] = () => Object.keys(mails)) {
  const reads: string[] = [];
  const mailbox: Mailbox = {
    find: async (query) => by(query),
    open: async (id) => ({ id, attachments: Object.entries(mails[id]!).map(([name, text]) => ({ name, bytes: text.length, read: async () => { reads.push(name); return new TextEncoder().encode(`%PDF${text}`); } })) }),
  };
  return { mailbox, reads };
}
const folders: string[] = [], newFolder = async () => { const folder = await mkdtemp(join(tmpdir(), 'belegritter-post-')); folders.push(folder); return folder; };
after(() => Promise.all(folders.map((folder) => removeFolder(folder))));
const hunt = async (mailbox: Mailbox, wanted = [line]) => {
  const folder = await newFolder();
  const results = await searchMail({ mailbox, folder, read: async (file) => new TextDecoder().decode(file).slice(4), ownName: 'Elektro Ritterberg' }, wanted);
  return { results, folder, files: (await readdir(folder)).sort() };
};

test('die passende Rechnung landet unverändert im Belegordner', async () => {
  assert.equal(readText(invoice('TF-9'), 'Elektro Ritterberg').grossCents, 3990);
  const { mailbox, reads } = played({ a: { 'logo.png': 'x', 'AGB.pdf': 'Bedingungen', 'rechnung.pdf': invoice('TF-9') }, b: { 'alt.pdf': invoice('TF-8', '05.09.2026') } });
  const { results, folder, files } = await hunt(mailbox);
  assert.deepEqual([results, files], [[{ id: 'u1', did: 'found', file: 'rechnung.pdf' }], ['rechnung.pdf']]);
  assert.equal(await readFile(join(folder, 'rechnung.pdf'), 'utf8'), `%PDF${invoice('TF-9')}`);
  assert.ok(!reads.includes('logo.png'), 'Bilder aus Unterschriften holt er gar nicht erst');
});

test('eine Erinnerung mit derselben Rechnung ist kein zweiter Beleg', async () => {
  const { files } = await hunt(played({ a: { 'rechnung.pdf': invoice('TF-9') }, b: { 'erinnerung.pdf': invoice('TF-9') } }).mailbox);
  assert.equal(files.length, 1);
});

test('kommen zwei Rechnungen infrage oder passt der Name nicht, legt er nichts ab', async () => {
  const two = await hunt(played({ a: { 'eins.pdf': invoice('TF-9') }, b: { 'zwei.pdf': invoice('TF-10') } }).mailbox);
  assert.deepEqual([two.results, two.files], [[{ id: 'u1', did: 'unsure', names: ['eins.pdf', 'zwei.pdf'] }], []]);
  const other = await hunt(played({ a: { 'fremd.pdf': invoice('RP-1', '05.11.2026', '39,90', 'Rabenpost Kurier GmbH') } }).mailbox);
  assert.deepEqual([other.results, other.files], [[{ id: 'u1', did: 'unsure', names: ['fremd.pdf'] }], []]);
});

test('eine Rechnung gehört nur zu einer Abbuchung, und jeder Anhang wird nur einmal gelesen', async () => {
  const { mailbox, reads } = played({ a: { 'rechnung.pdf': invoice('TF-9') }, b: { 'werbung.pdf': 'Angebote' } });
  const { results, files } = await hunt(mailbox, [line, { ...line, id: 'u2', date: '2026-11-08' }]);
  assert.deepEqual([results.map((r) => r.did), files], [['found', 'nothing'], ['rechnung.pdf']]);
  assert.equal(reads.filter((n) => n === 'werbung.pdf').length, 1);
});

test('eine Störung betrifft nur diese Abbuchung, eine beendete Erlaubnis die ganze Suche', async () => {
  let calls = 0;
  const { mailbox } = played({ a: { 'rechnung.pdf': invoice('TF-9') } });
  const shaky = (error: Error): Mailbox => ({ ...mailbox, find: async (q, n) => { if (calls++ === 0) throw error; return mailbox.find(q, n); } });
  assert.deepEqual((await hunt(shaky(new Error('Gmail schläft.')), [line, { ...line, id: 'u2' }])).results.map((r) => r.did), ['failed', 'found']);
  calls = 0;
  await assert.rejects(hunt(shaky(new MailSignedOut('weg'))), MailSignedOut);
});

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const app = { clientId: 'kennung', clientSecret: 'wort' };

test('Gmail: liest verschachtelte Anhänge und erneuert die Erlaubnis selbst', async () => {
  const asked: string[] = [];
  let tokens = 0;
  const gmail = new Gmail(app, 'dauer', async (input, init) => {
    const url = String(input);
    if (url.startsWith('https://oauth2')) { assert.equal((init!.body as URLSearchParams).get('refresh_token'), 'dauer'); tokens++; return json({ access_token: `t${tokens}`, expires_in: 3600, scope: readOnly }); }
    assert.equal(init!.method, undefined, 'nur lesende Aufrufe');
    asked.push(url.slice('https://gmail.googleapis.com/gmail/v1/users/me/messages'.length));
    if (new Headers(init!.headers).get('authorization') === 'Bearer t1') return json({}, 401);
    if (asked.length === 2) return json({}, 429);
    if (url.includes('/attachments/')) return json({ data: Buffer.from([0xfb, 0xff, 1]).toString('base64url') });
    if (url.includes('?q=')) return json({ messages: [{ id: 'm1' }] });
    return json({ payload: { parts: [{ filename: '', body: { size: 3, data: 'eA' } }, { parts: [{ filename: 'r.pdf', body: { size: 3, attachmentId: 'a/1' } }, { filename: 'klein.xml', body: { size: 1, data: 'eA' } }] }] } });
  }, async () => {});
  assert.deepEqual(await gmail.find('has:attachment', 5), ['m1']);
  const { attachments } = await gmail.open('m1');
  assert.deepEqual(attachments.map((a) => a.name), ['r.pdf', 'klein.xml']);
  assert.deepEqual([...await attachments[0]!.read()], [0xfb, 0xff, 1]);
  assert.deepEqual([...await attachments[1]!.read()], [0x78]);
  assert.equal(tokens, 2);
  assert.ok(asked.at(-1)!.endsWith('/m1/attachments/a%2F1'));
});

test('Gmail: eine beendete Erlaubnis ist als solche zu erkennen', async () => {
  await assert.rejects(new Gmail(app, 'dauer', async () => json({ error: 'invalid_grant' }, 400)).find('x', 1), MailSignedOut);
  await assert.rejects(new Gmail(app, 'dauer', async () => { throw new TypeError('fetch failed'); }).find('x', 1), /erreiche Google/);
});

/** Spielt den Browser des Nutzers: liest die Adresse der Anmeldung und ruft die Rückadresse auf. */
const answered = (values: (asked: URLSearchParams) => Record<string, string>, seen: { url?: URL; page?: string } = {}) => (address: string) => {
  const url = seen.url = new URL(address);
  void fetch(`${url.searchParams.get('redirect_uri')}/?${new URLSearchParams(values(url.searchParams))}`).then(async (r) => { seen.page = await r.text(); });
};
const state = (asked: URLSearchParams) => asked.get('state')!;

test('Anmeldung bei Google: nur Lesen, mit einmaligem Losungswort', async () => {
  const seen: { url?: URL } = {};
  let sent = new URLSearchParams();
  const load: typeof fetch = async (_url, init) => { sent = init!.body as URLSearchParams; return json({ access_token: 't', expires_in: 3600, refresh_token: 'dauer', scope: readOnly }); };
  assert.deepEqual(await signInToGoogle(app, answered((asked) => ({ state: state(asked), code: 'c1' }), seen), { load }), { refresh: 'dauer' });
  const asked = seen.url!.searchParams;
  assert.deepEqual([seen.url!.host, asked.get('scope'), asked.get('code_challenge_method')], ['accounts.google.com', readOnly, 'S256']);
  assert.equal(createHash('sha256').update(sent.get('code_verifier')!).digest('base64url'), asked.get('code_challenge'));
  assert.deepEqual([sent.get('code'), sent.get('redirect_uri')], ['c1', asked.get('redirect_uri')]);
});

test('Anmeldung bei Google: Absage, falsches Losungswort und fehlendes Häkchen öffnen nichts', async () => {
  const never: typeof fetch = async () => assert.fail('ohne Erlaubnis wird nichts eingetauscht');
  await assert.rejects(signInToGoogle(app, answered((asked) => ({ state: state(asked), error: 'access_denied' })), { load: never }), /nicht erlaubt/);
  await assert.rejects(signInToGoogle(app, answered(() => ({ state: 'fremd', code: 'c1' })), { load: never, waitMs: 300 }), /zu lange/);
  await assert.rejects(signInToGoogle(app, answered((asked) => ({ state: state(asked), code: 'c1' })), { load: async () => json({ access_token: 't', refresh_token: 'd', scope: 'openid' }) }), /Häkchen/);
  await assert.rejects(signInToGoogle(app, () => {}, { load: never, signal: AbortSignal.abort() }), /abgebrochen/);
});

test('im Takt sucht er wenig und nichts doppelt, auf Wunsch alles', () => {
  const today = '2026-12-24', lines = [['neu', '2026-12-20'], ['alt', '2026-08-01'], ['gestern', '2026-12-10'], ['lang her', '2026-12-09'], ['gefunden', '2026-12-08']].map(([id, date]) => ({ id: id!, date: date! }));
  const known = new Map([
    ['gestern', { at: '2026-12-23', result: { did: 'nothing' } }], ['lang her', { at: '2026-12-17', result: { did: 'unsure' } }], ['gefunden', { at: '2026-12-01', result: { did: 'found', file: 'r.pdf' } }],
  ]);
  const ids = (alone: boolean, waiting: string[] = []) => dueForSearch(lines, known, waiting, today, alone).now.map((l) => l.id);
  assert.deepEqual(ids(true), ['neu', 'lang her']);
  assert.deepEqual(ids(false), ['neu', 'alt', 'gefunden', 'lang her', 'gestern']);
  assert.ok(!ids(false, ['r.pdf']).includes('gefunden'), 'die Rechnung wartet noch im Ordner');
  const many = Array.from({ length: 50 }, (_, i) => ({ id: String(i), date: today }));
  assert.deepEqual([dueForSearch(many, new Map(), [], today, true).left, dueForSearch(many, new Map(), [], today, false).left], [45, 10]);
});

/** Ein Postfach-Anschluss, dessen Anmeldung der Test von Hand beendet. */
function box(access: Access | undefined, { locked = false } = {}) {
  const store = { value: access }, searches = new MailStore(':memory:'), answers: { finish: (refresh: string) => void; fail: (error: Error) => void }[] = [];
  const postbox = new Postbox({
    app, access: { read: async () => store.value, write: async (value) => { if (locked) throw new Error('kein sicherer Speicher'); store.value = value; } }, searches, changed: () => {},
    signIn: async (_app, open, { signal } = {}) => {
      const { promise, resolve, reject } = Promise.withResolvers<{ refresh: string }>();
      signal?.addEventListener('abort', () => reject(new Error('abgebrochen')));
      answers.push({ finish: (refresh) => resolve({ refresh }), fail: reject });
      await open(`https://accounts.google.com/${answers.length}`);
      return promise;
    },
  });
  return { postbox, store, searches, answers };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

test('das Postfach bleibt über den Neustart verbunden, bis der Nutzer es trennt', async () => {
  const { postbox, store, searches, answers } = box({ key: 'k', organizationId: 'o' });
  searches.put('u1', '2026-12-01', { did: 'nothing' });
  assert.deepEqual(await postbox.connect(), { state: 'waiting', url: 'https://accounts.google.com/1' });
  assert.equal(postbox.mailbox, undefined);
  answers[0]!.finish('dauer');
  await settle();
  assert.deepEqual([postbox.setup, store.value], [{ state: 'on' }, { key: 'k', organizationId: 'o', mail: { refresh: 'dauer' } }]);
  assert.equal(searches.all().size, 0, 'im neuen Postfach liegt vielleicht, was im alten fehlte');
  const next = box(store.value);
  await next.postbox.open();
  assert.deepEqual([next.postbox.setup.state, next.postbox.mailbox !== undefined], ['on', true]);
  assert.deepEqual([await next.postbox.disconnect(), next.store.value, next.postbox.mailbox], [{ state: 'off' }, { key: 'k', organizationId: 'o' }, undefined]);
});

test('womit sich Belegritter bei Google ausweist, steht in der Datei von Google, und ohne sie gibt es kein Postfach', async (t) => {
  const folder = await testFolder(t), file = join(folder, 'google.json');
  assert.equal(await readGoogleApp(file), undefined);
  const without = new Postbox({ app: undefined, access: { read: async () => ({ key: 'k', organizationId: 'o', mail: { refresh: 'dauer' } }), write: async () => assert.fail() }, searches: { clear: () => {} }, changed: () => {} });
  await without.open();
  assert.deepEqual([await without.connect(), without.mailbox], [{ state: 'unavailable' }, undefined]);
  await writeFile(file, JSON.stringify({ installed: { client_id: '1-a.apps.googleusercontent.com', project_id: 'p', client_secret: 'wort', redirect_uris: ['http://localhost'] } }));
  assert.deepEqual(await readGoogleApp(file), { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'wort' });
  for (const wrong of ['kein JSON', '{"web":{"client_id":"1-a.apps.googleusercontent.com"}}']) {
    await writeFile(file, wrong);
    await assert.rejects(readGoogleApp(file), /nicht die Datei/);
  }
});

test('eine zweite Anmeldung löst die erste ab, und eine Absage lässt alles, wie es war', async () => {
  const { postbox, answers } = box({ key: 'k', organizationId: 'o' });
  await postbox.connect();
  assert.deepEqual(await postbox.connect(), { state: 'waiting', url: 'https://accounts.google.com/2' });
  await settle();
  assert.equal(postbox.setup.state, 'waiting', 'das Ende der ersten stört die zweite nicht');
  answers[1]!.fail(new Error('Du hast den Zugriff bei Google nicht erlaubt.'));
  await settle();
  assert.deepEqual(postbox.setup, { state: 'off', message: 'Du hast den Zugriff bei Google nicht erlaubt.' });
});

test('lässt sich der Zugang nicht ablegen, gilt er bis zum Beenden', async () => {
  const { postbox, answers } = box(undefined, { locked: true });
  await postbox.connect();
  answers[0]!.finish('dauer');
  await settle();
  assert.equal(postbox.setup.state, 'on');
  assert.match(postbox.setup.message!, /kein sicherer Speicher/);
  postbox.expired('Melde dich neu an.');
  assert.deepEqual([postbox.setup, postbox.mailbox], [{ state: 'off', message: 'Melde dich neu an.' }, undefined]);
});

test('lässt sich ein Anhang nicht öffnen, nennt er ihn, und ein Stopp dabei bleibt ein Stopp', async () => {
  const { mailbox } = played({ a: { 'gesperrt.pdf': 'geheim' } }), folder = await newFolder();
  const search = (error: Error) => searchMail({ mailbox, folder, read: async () => { throw error; }, ownName: 'Elektro Ritterberg' }, [line]);
  assert.deepEqual(await search(new Error('Passwort')), [{ id: 'u1', did: 'nothing', unread: ['gesperrt.pdf'] }]);
  const [stopped] = await search(new Stopped());
  assert.equal(stopped!.did, 'failed');
});

test('Gmail: Ein Stopp bricht die Anfrage ab', async () => {
  const control = new AbortController();
  const gmail = new Gmail(app, 'dauer', async (input, init) => {
    if (String(input).startsWith('https://oauth2')) return json({ access_token: 't', expires_in: 3600, scope: readOnly });
    return new Promise((_, reject) => { init!.signal!.addEventListener('abort', () => { reject(init!.signal!.reason as Error); }); setImmediate(() => { control.abort(new Stopped()); }); });
  }, async () => {}, () => control.signal);
  await assert.rejects(gmail.find('x', 1), Stopped);
});
