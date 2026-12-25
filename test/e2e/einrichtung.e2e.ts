/** Der erste Start der Desktop-Anwendung mit leerem Rechner: Schlüssel eingeben, Texterkennung laden, neu starten. Liest im Testkonto nur. */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { _electron } from 'playwright-core';

test('erster Start: einrichten, danach ist alles da', async (t) => {
  const keyFile = process.env.BELEGRITTER_TESTKONTO_KEY_FILE;
  assert.ok(keyFile, 'BELEGRITTER_TESTKONTO_KEY_FILE nennt die Datei mit dem Schlüssel des Testkontos.');
  const key = (await readFile(keyFile, 'utf8')).trim();
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-erststart-'));
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[0] !== 'BELEGRITTER_KEY_FILE'));
  const start = () => _electron.launch({
    executablePath: process.env.BELEGRITTER_PROGRAMM ?? createRequire(import.meta.url)('electron') as string,
    // Der Schlüsselbund ist eine Attrappe von Chrome. Der echte gehört dem Nutzer und kann eine Rückfrage zeigen.
    args: [...(process.env.BELEGRITTER_PROGRAMM ? [] : [join(import.meta.dirname, '..', '..')]), '--testkonto', '--use-mock-keychain', `--user-data-dir=${join(directory, 'programm')}`],
    env: { ...env, BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_MODELLE: join(directory, 'modelle') },
    timeout: 20_000,
  });
  let app = await start();
  t.after(async () => { await app.close(); await rm(directory, { recursive: true, force: true }); });

  let window = await app.firstWindow();
  await window.getByTestId('setup-key').fill('erfundener-schluessel');
  await window.getByTestId('setup-connect').click();
  await window.getByTestId('setup-error').getByText('kennt diesen Schlüssel nicht').waitFor();
  await window.getByTestId('setup-key').fill(key);
  await window.getByTestId('setup-connect').click();
  await window.getByTestId('arena').waitFor();
  assert.match(await window.getByTestId('stage').innerText(), /Nur ansehen/);
  await window.getByTestId('job-loadReading').click();
  await window.getByTestId('job-loadReading').waitFor({ state: 'detached', timeout: 120_000 });

  const stored = join(directory, 'programm', 'zugang-testkonto');
  assert.ok(!(await readFile(stored)).includes(key), 'Der Schlüssel liegt lesbar auf der Festplatte.');
  if (process.platform !== 'win32') assert.equal((await stat(stored)).mode & 0o777, 0o600);

  await app.close();
  app = await start();
  window = await app.firstWindow();
  await window.getByTestId('arena').waitFor();
  assert.equal(await window.getByTestId('job-loadReading').count(), 0);
});
