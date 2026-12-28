import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readImprint, siteIn } from '../src/core/imprint.ts';
import { loadImprint } from '../src/portals/website.ts';

test('findet die Webseite im Satz, auch wenn die Spracherkennung Punkte setzt', () => {
  for (const [text, site] of [
    ['Anschrift wie im.impressum auf www.burg.example', 'www.burg.example'], ['Adresse steht auf burg-zinne.example.', 'burg-zinne.example'], ['siehe https://burg.example/impressum, danke', 'https://burg.example/impressum'],
    ['Seine Mail ist post@burg.example', undefined], ['Am Wall 3, 12345 Zinnstadt, z.B. morgen', undefined], ['Anschrift wie im Impressum', undefined],
  ] as const) assert.equal(siteIn(text), site, text);
});

test('liest Firma und Anschrift aus dem Impressum', () => {
  const zinne = { street: 'Am Wall 3', zip: '12345', city: 'Zinnstadt' };
  for (const text of ['Impressum\nBurg Zinne GmbH\nAm Wall 3\n12345 Zinnstadt\nTelefon 0123', 'Burg Zinne GmbH | Am Wall 3 | D-12345 Zinnstadt', 'Burg Zinne GmbH, Am Wall 3, 12345 Zinnstadt, Deutschland', 'Burg Zinne GmbH Am Wall 3\n12345 Zinnstadt', 'Firma Burg Zinne GmbH\nVertreten durch Zita Zinne\nAm Wall 3\n12345 Zinnstadt']) {
    assert.deepEqual(readImprint(text, 'Burg Zinne'), { address: zinne, owner: 'Burg Zinne GmbH', others: [] }, text);
  }
  const two = readImprint('Hosting: Turmhost AG\nTurmweg 1\n54321 Turmau\nBurg Zinne GmbH\nAm Wall 3\n12345 Zinnstadt', 'Burg Zinne');
  assert.deepEqual([two?.address, two?.others.map((a) => a.city)], [zinne, ['Turmau']], 'die Anschrift unter dem genannten Namen zählt');
  assert.equal(readImprint('Zita Muster\nAm Wall 3\n12345 Zinnstadt', 'Burg Zinne')?.above, 'Zita Muster', 'ein anderer Name fällt auf');
  assert.equal(readImprint('Burg Zinne\nPostfach 12\n12345 Zinnstadt\nTel 01234 56789', 'Burg Zinne'), undefined);
});

const imprintOf = (site: string, get: typeof fetch) => loadImprint(site, get, async () => ['93.184.216.34']);

/** Erfundene Webseiten. Merkt sich, was abgerufen wurde. */
function web(pages: Record<string, string | { to: string }>) {
  const asked: string[] = [];
  const get = (async (url: URL) => {
    asked.push(url.href);
    const page = pages[url.href];
    if (page === undefined) return new Response('', { status: 404 });
    return typeof page === 'string' ? new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } }) : new Response(null, { status: 301, headers: { location: page.to } });
  }) as unknown as typeof fetch;
  return { asked, get };
}

test('folgt von der Startseite dem Link zum Impressum und liest nur, was zu sehen ist', async () => {
  const { asked, get } = web({
    'https://burg.example/': { to: 'https://www.burg.example/' },
    'https://www.burg.example/': '<script>var a = "<a href=/falsch>Impressum</a>"</script><!-- <a href="/alt">Impressum</a> --><a href="/generator">Impressum-Generator</a><a class="a > b" href="/recht?x=1&amp;y=2"><span>Impressum</span></a>',
    'https://www.burg.example/recht?x=1&y=2': '<style>x</style><h1>Impressum</h1><p>Burg Zinne GmbH<br>Stra&szlig;e am Wall&nbsp;3<br><span>12345</span> <span>Z&#252;nnstadt</span></p>',
  });
  const { text, host } = await imprintOf('burg.example', get);
  assert.deepEqual([host, readImprint(text, 'Burg Zinne')?.address], ['burg.example', { street: 'Straße am Wall 3', zip: '12345', city: 'Zünnstadt' }]);
  assert.equal(asked.length, 3);
});

test('öffnet nichts im eigenen Netz und folgt keinem Link auf fremde Webseiten', async () => {
  for (const site of ['192.168.0.1/impressum', 'drucker.local', 'fritz.box', 'https://burg.example:8080', 'https://nutzer@burg.example/']) {
    const { asked, get } = web({});
    await assert.rejects(imprintOf(site, get), /konnte ich nicht öffnen/, site);
    assert.deepEqual(asked.filter((a) => !/^https?:\/\/burg\.example\/$/.test(a)), [], site);
  }
  const inside = web({ 'https://burg.example/': { to: 'http://192.168.0.1/' } });
  await assert.rejects(imprintOf('burg.example', inside.get), /konnte ich nicht öffnen/);
  assert.ok(!inside.asked.some((a) => a.includes('192.168')));
  const elsewhere = web({ 'https://burg.example/': '<a href="https://turm.example/impressum">Impressum</a>' });
  await assert.rejects(imprintOf('burg.example', elsewhere.get), /anderen Webseite, bei turm\.example/);
  await assert.rejects(imprintOf('burg.example', web({ 'https://burg.example/': 'Hallo' }).get), /finde ich kein Impressum/);
  const below = web({ 'https://burg.example/': '<a href="#impressum">Impressum</a><h2>Impressum</h2>Burg Zinne<br>Am Wall 3<br>12345 Zinnstadt', 'https://impressum.burg.example/': 'x' });
  assert.match((await imprintOf('burg.example', below.get)).text, /Am Wall 3/);
});

test('kaputtes HTML bremst nicht', async () => {
  for (const part of ['<script', '<a "', '<!--', '<a href="', "<p title='", '&#', '<']) {
    const start = Date.now();
    await imprintOf('burg.example/impressum', web({ 'https://burg.example/impressum': part.repeat(2_500_000 / part.length) }).get);
    assert.ok(Date.now() - start < 3000, part);
  }
});

test('ein Name, der ins eigene Netz zeigt, wird nicht geöffnet, auch nicht nach einer Weiterleitung', async () => {
  const pages = { 'https://burg.example/': { to: 'http://router.example/' }, 'http://router.example/': 'Impressum' };
  for (const address of ['192.168.2.1', '10.0.0.1', '172.20.0.1', '127.0.0.1', '169.254.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:192.168.2.1', '64:ff9b::c0a8:201']) {
    const { asked, get } = web(pages);
    await assert.rejects(loadImprint('burg.example', get, async (host) => (host === 'router.example' ? ['93.184.216.34', address] : ['93.184.216.34', '2606:2800:220:1::1'])), /konnte ich nicht öffnen/, address);
    assert.ok(asked.includes('https://burg.example/') && !asked.some((a) => a.includes('router')), address);
  }
});
