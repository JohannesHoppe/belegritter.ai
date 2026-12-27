/** Der erste Start der Desktop-Anwendung mit leerem Rechner: Schlüssel eingeben, Texterkennung laden, neu starten. Liest im Testkonto nur. */
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { _electron } from 'playwright-core';
import { madeUpMind, program } from '../fixtures/program.ts';

test('erster Start: einrichten, danach ist alles da', async (t) => {
  const keyFile = process.env.BELEGRITTER_TESTKONTO_KEY_FILE;
  assert.ok(keyFile, 'BELEGRITTER_TESTKONTO_KEY_FILE nennt die Datei mit dem Schlüssel des Testkontos.');
  const key = (await readFile(keyFile, 'utf8')).trim();
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-erststart-'));
  const start = () => _electron.launch({ ...program(directory, ['--testkonto'], madeUpMind), timeout: 20_000 });
  let app = await start();
  t.after(async () => { await app.close(); await rm(directory, { recursive: true, force: true }); });

  let window = await app.firstWindow();
  await window.getByTestId('setup-way-real').click({ timeout: 30_000 });
  await window.getByTestId('trade-handwerk').check({ force: true });
  await window.getByTestId('setup-business-next').click();
  await window.getByTestId('setup-by-hand').click();
  await window.getByTestId('setup-key').fill('erfundener-schluessel');
  await window.getByTestId('setup-connect').click();
  await window.getByTestId('setup-error').getByText('kennt diesen Schlüssel nicht').waitFor();
  await window.getByTestId('setup-key').fill(key);
  await window.getByTestId('setup-connect').click();
  // Er landet im Gespräch und liest dort, wie es weitergeht. Der Belegordner ist schon da.
  await window.getByTestId('chat-ritter').getByText('Schön, dass du da bist!').waitFor();
  assert.ok((await stat(join(directory, 'Belege'))).isDirectory());
  assert.match(await window.getByTestId('stage').innerText(), /Nur ansehen/);
  // Die Texterkennung lädt er von selbst.
  await window.getByTestId('nav-uebersicht').click();
  await window.getByTestId('arena').waitFor();
  await window.getByTestId('job-loadReading').waitFor({ state: 'detached', timeout: 60_000 });
  assert.ok((await readdir(join(directory, 'modelle'))).length > 0);

  const stored = join(directory, 'programm', 'zugang-testkonto');
  assert.ok(!(await readFile(stored)).includes(key), 'Der Schlüssel liegt lesbar auf der Festplatte.');
  if (process.platform !== 'win32') assert.equal((await stat(stored)).mode & 0o777, 0o600);

  await app.close();
  app = await start();
  window = await app.firstWindow();
  await window.getByTestId('chat-ritter').getByText('Schön, dass du da bist!').waitFor();
  assert.equal(await window.getByTestId('chat-ritter').count(), 1, 'begrüßt wird nur einmal');
  await window.getByTestId('nav-uebersicht').click();
  await window.getByTestId('arena').waitFor();
  assert.equal(await window.getByTestId('job-loadReading').count(), 0);
});
