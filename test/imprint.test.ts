import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readImprint, siteIn } from '../src/core/imprint.ts';
import { likeLastIn, meansLikeLast } from '../src/core/likeLast.ts';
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
  const { text, host } = await loadImprint('burg.example', get);
  assert.deepEqual([host, readImprint(text, 'Burg Zinne')?.address], ['burg.example', { street: 'Straße am Wall 3', zip: '12345', city: 'Zünnstadt' }]);
  assert.equal(asked.length, 3);
});

test('öffnet nichts im eigenen Netz und folgt keinem Link auf fremde Webseiten', async () => {
  for (const site of ['192.168.0.1/impressum', 'drucker.local', 'fritz.box', 'https://burg.example:8080', 'https://nutzer@burg.example/']) {
    const { asked, get } = web({});
    await assert.rejects(loadImprint(site, get), /konnte ich nicht öffnen/, site);
    assert.deepEqual(asked.filter((a) => !/^https?:\/\/burg\.example\/$/.test(a)), [], site);
  }
  const inside = web({ 'https://burg.example/': { to: 'http://192.168.0.1/' } });
  await assert.rejects(loadImprint('burg.example', inside.get), /konnte ich nicht öffnen/);
  assert.ok(!inside.asked.some((a) => a.includes('192.168')));
  const elsewhere = web({ 'https://burg.example/': '<a href="https://turm.example/impressum">Impressum</a>' });
  await assert.rejects(loadImprint('burg.example', elsewhere.get), /anderen Webseite, bei turm\.example/);
  await assert.rejects(loadImprint('burg.example', web({ 'https://burg.example/': 'Hallo' }).get), /finde ich kein Impressum/);
  const below = web({ 'https://burg.example/': '<a href="#impressum">Impressum</a><h2>Impressum</h2>Burg Zinne<br>Am Wall 3<br>12345 Zinnstadt', 'https://impressum.burg.example/': 'x' });
  assert.match((await loadImprint('burg.example', below.get)).text, /Am Wall 3/);
});

test('kaputtes HTML bremst nicht', async () => {
  for (const part of ['<script', '<a "', '<!--', '<a href="', "<p title='", '&#', '<']) {
    const start = Date.now();
    await loadImprint('burg.example/impressum', web({ 'https://burg.example/impressum': part.repeat(2_500_000 / part.length) }).get);
    assert.ok(Date.now() - start < 3000, part);
  }
});

test('versteht, wer den Beleg bekommt und wessen Beleg die Vorlage ist', () => {
  for (const [text, expected] of [
    ['mach ein Angebot wie letztes mal, für den neuen Kunden Burg Zinne. Anschrift wie im.impressum auf www.burg.example', ['quotation', true, 'Burg Zinne', undefined, false]],
    ['Mach ein Angebot wie letztes Mal für den neuen Kunden Schmiede & Söhne GmbH Anschrift wie im Impressum auf burg.example', ['quotation', true, 'Schmiede & Söhne GmbH', undefined, false]],
    ['Mach ein Angebot wie bei der Mühle Grünwald für den neuen Kunden Burg Zinne', ['quotation', true, 'Burg Zinne', 'Mühle Grünwald', false]],
    ['Schreib eine Rechnung an die Mühle Grünwald wie letztes Mal', ['invoice', false, 'Mühle Grünwald', undefined, false]],
    ['Mach ein Angebot wie letztes Mal, aber mit 5 Stunden, für Burg Zinne', ['quotation', false, 'Burg Zinne', undefined, true]],
  ] as const) {
    const { kind, isNew, customer, like, changes } = likeLastIn(text);
    assert.ok(meansLikeLast(text), text);
    assert.deepEqual([kind, isNew, customer, like, changes], expected, text);
  }
  for (const text of ['Verschick die Rechnung wie letztes Mal', 'Buche die Rechnung von Turmfunk wie letztes Mal', 'Schreib eine Rechnung an Burg Zinne über 3 Stunden', 'Zeig mir das Angebot vom letzten Mal', 'Mach aus dem Angebot eine Rechnung']) assert.ok(!meansLikeLast(text), text);
});
