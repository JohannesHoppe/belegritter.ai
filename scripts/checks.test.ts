import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkSecrets, isForbiddenFile, isKnownPicture } from './checkSecrets.ts';
import { stagedVersions } from './files.ts';
import { checkText } from './checkTexts.ts';

// Verbotenes ist hier zusammengesetzt oder als Ausnahme gekennzeichnet, damit die Prüfungen nicht an ihrem eigenen Test scheitern.
const secret = (line: string) => checkSecrets('src/x.ts', line).length;
const lines = (path: string, text: string) => checkText(path, text).map((f) => f.line);

test('Geheimnisse und private Daten fallen auf', () => {
  for (const line of [
    '-----BEGIN ' + 'PRIVATE KEY-----',
    'sk-' + 'ant-api03-' + 'a1B2'.repeat(6),
    'ghp' + '_' + 'a1B2'.repeat(9),
    'const apiKey = "' + 'a1B2'.repeat(6) + '"',
    'https://nutzer:' + 'geheim1' + '@example.com/',
    'person@' + 'firma.de',
    'IBAN DE89 3704 ' + '0044 0532 0130 00, zahlbar sofort',
    'DE68 1234 5678 0000 0010 01 DE89 3704 ' + '0044 0532 0130 00',
    'contactId: 3fa85f64-' + '5717-4562-b3fc-2c963f66afa6',
    '/Users/' + 'erika/belege',
  ]) assert.equal(secret(line), 1, line);
});

test('Erfundenes und Harmloses bleibt still', () => {
  for (const line of [
    'IBAN DE68 1234 5678 0000 0010 01', 'IBAN DE00 3704 0044 0532 0130 00', 'AT61 1904 3002 3457 3201', 'jemand@example.com', 'dmg@2x.png', '1+jemand@users.noreply.github.com',
    'id: 00000000-0000-4000-8000-000000000001', 'const token = readToken()', 'uses: actions/checkout@v7.0.1', '"ai": "7.1.18"',
  ]) assert.equal(secret(line), 0, line);
  assert.equal(secret('person@' + 'firma.de // prüfung-ausnahme: Adresse im Impressum'), 0);
  assert.equal(secret('person@' + 'firma.de // prüfung-ausnahme:'), 1, 'ohne Grund keine Ausnahme');
});

test('veröffentlichte Musterrechnungen dürfen erfundene Adressen und IBANs nennen, aber keine Schlüssel und keine gesperrten Namen', () => {
  const published = (line: string) => checkSecrets('testdaten/x.xml', line, ['Burgbau'], true).length;
  assert.equal(published('person@' + 'firma.de'), 0);
  assert.equal(published('DE89' + '370400440532013000'), 0);
  assert.equal(published('ghp' + '_' + 'a1B2'.repeat(9)), 1);
  assert.equal(published('BURGBAU GmbH'), 1);
});

test('die eigene Sperrliste gilt ohne Rücksicht auf Groß- und Kleinschreibung', () => {
  assert.equal(checkSecrets('docs/a.md', 'Rechnung der BURGBAU GmbH', ['Burgbau']).length, 1);
  assert.equal(checkSecrets('docs/a.md', 'Rechnung', ['Burgbau']).length, 0);
});

test('Schlüsseldateien und Datenbanken gehören nicht ins Repo', () => {
  for (const path of ['.env', 'app/.env.local', 'x/server.pem', 'logbuch.db', '.npmrc']) assert.ok(isForbiddenFile(path), path);
  for (const path of ['.env.example', '.nvmrc', 'src/storage/database.ts']) assert.ok(!isForbiddenFile(path), path);
});

test('auch ohne Anführungszeichen, mit fremden Leerzeichen und zerlegten Umlauten fällt es auf', () => {
  const key = 'a1b2c3d4'.repeat(4);
  for (const line of ['LEXWARE_API_KEY=' + key, 'api_key: ' + key, 'const secretKey = "' + key + '"', 'DE89\u00a03704\u00a0' + '0044\u00a00532\u00a00130\u00a000', 'de89-3704-' + '0044-0532-0130-00']) assert.equal(secret(line), 1, line);
  for (const line of ['const token = readTheTokenFromTheKeychainOfTheSystem', 'secret: string;']) assert.equal(secret(line), 0, line);
  assert.equal(checkSecrets('docs/a.md', 'Mu\u0308hle am Bach', ['Mühle am']).length, 1);
});

test('Bilder und PDFs liegen nur dort, wo sie hingehören', () => {
  assert.deepEqual(['landing/assets/ritter.webp', 'testdaten/fremd/bons/1.png', 'docs/beleg.pdf', 'scan.jpg'].map(isKnownPicture), [true, true, false, false]);
});

test('ein Absatz ist eine Zeile', () => {
  assert.deepEqual(lines('a.md', 'Ein Satz\nzweite Zeile'), [2]);
  assert.deepEqual(lines('a.md', '- Punkt\n  zweite Zeile'), [2]);
  assert.deepEqual(lines('a.md', '# Titel\nText\n\n- eins\n- zwei\n\n| a |\n|---|\n\n```\nx\ny\n```\nText  \nText\n\n[a]: b\n[c]: d'), []);
});

test('Trennzeichen, Umlaute und unsichtbare Zeichen', () => {
  assert.deepEqual(lines('a.md', 'a \u00b7 b\n\na \u2014 b\n\nf' + 'uer dich\n\n`f' + 'uer` und drache-' + 'groesse.webp'), [1, 3, 5]);
  assert.deepEqual(lines('src/x.ts', '/[,\u00b7]/'), [], 'der Kern liest fremde Belege');
  assert.deepEqual(lines('src/x.ts', 'a\u202eb'), [1]);
});

test('was nur noch vorgemerkt ist, wird auch geprüft', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'belegritter-vorgemerkt-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: folder, stdio: 'ignore' });
  git('init');
  writeFileSync(join(folder, 'a.txt'), 'vorgemerkt');
  writeFileSync(join(folder, 'b.txt'), 'gleich');
  git('add', '.');
  assert.deepEqual(stagedVersions(folder), []);
  writeFileSync(join(folder, 'a.txt'), 'bereinigt');
  assert.deepEqual(stagedVersions(folder).map(({ path, text }) => [path, text]), [['a.txt', 'vorgemerkt']]);
  // Ein Beleg bleibt vorgemerkt, auch wenn er im Ordner schon gelöscht ist.
  writeFileSync(join(folder, 'beleg.pdf'), Buffer.from([0x25, 0x50, 0x44, 0x46, 0]));
  git('add', 'beleg.pdf');
  rmSync(join(folder, 'beleg.pdf'));
  assert.deepEqual(stagedVersions(folder).map(({ path, text }) => [path, text]), [['a.txt', 'vorgemerkt'], ['beleg.pdf', undefined]]);
});
