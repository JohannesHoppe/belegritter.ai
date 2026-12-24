/** Startet die verpackte Anwendung auf einem leeren Rechner? Braucht weder Konto noch Internet. `BELEGRITTER_PROGRAMM` nennt das Programm. */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { _electron } from 'playwright-core';

test('die verpackte Anwendung startet, fragt nach dem Schlüssel und öffnet den Übungsbetrieb', async (t) => {
  const executablePath = process.env.BELEGRITTER_PROGRAMM;
  assert.ok(executablePath, 'BELEGRITTER_PROGRAMM nennt das verpackte Programm.');
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-start-'));
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[0] !== 'BELEGRITTER_KEY_FILE'));
  const app = await _electron.launch({
    executablePath, args: ['--use-mock-keychain', `--user-data-dir=${join(directory, 'programm')}`], timeout: 60_000,
    env: { ...env, BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_MODELLE: join(directory, 'modelle') },
  });
  t.after(async () => { await app.close(); await rm(directory, { recursive: true, force: true, maxRetries: 5 }); });
  const window = await app.firstWindow();
  await window.getByTestId('setup-form').waitFor({ timeout: 30_000 });
  await window.getByTestId('setup-practice').click();
  await window.getByTestId('practice-leave').waitFor({ timeout: 30_000 });
  // Bucht mit dem echten Kern: PDF lesen, Regeln anwenden, zurücklesen.
  // Auf kleinen Bildschirmen ist das Menü eingeklappt.
  const menu = window.getByTestId('nav-toggle');
  await menu.or(window.getByTestId('nav-collapse')).waitFor();
  if (await menu.isVisible()) await menu.click();
  await window.getByTestId('nav-belege').click();
  await window.getByTestId('job-bookReceipts').click();
  await window.getByText('Fertig. 6 Belege angesehen.').first().waitFor({ timeout: 60_000 });
  await window.getByTestId('practice-leave').click();
  await window.getByTestId('setup-form').waitFor({ timeout: 30_000 });
});
