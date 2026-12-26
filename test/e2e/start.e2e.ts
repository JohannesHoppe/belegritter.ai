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
    env: { ...env, BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_MODELLE: join(directory, 'modelle') },
  });
  t.after(async () => { await app.close(); await rm(directory, { recursive: true, force: true, maxRetries: 5 }); });
  const window = await app.firstWindow();
  // Überall dasselbe kleine Fenster, sonst hinge es vom Bildschirm ab, ob Menü und Live-Spalte offen sind.
  await window.setViewportSize({ width: 900, height: 700 });
  await window.getByTestId('setup-form').waitFor({ timeout: 30_000 });
  await window.getByTestId('setup-practice').click();
  await window.getByTestId('practice-leave').waitFor({ timeout: 30_000 });
  // Bucht mit dem echten Kern: PDF lesen, Regeln anwenden, zurücklesen.
  await window.getByTestId('nav-toggle').click();
  await window.getByTestId('nav-belege').click();
  await window.getByTestId('job-bookReceipts').click();
  await window.getByText('Fertig. 6 Belege angesehen.').first().waitFor({ state: 'attached', timeout: 60_000 });
  // Dasselbe im Gespräch, ohne Modell: ein bekannter Satz, ein Ja, ein Ergebnis.
  await window.getByTestId('nav-toggle').click();
  await window.getByTestId('nav-gespraech').click();
  // Auch die Übersicht hat ein Eingabefeld. Gemeint ist das auf dieser Seite.
  await window.getByTestId('chat-search-toggle').waitFor();
  await window.getByTestId('chat-text').fill('Buche die neuen Belege');
  await window.getByTestId('chat-send').click();
  await window.getByRole('log').getByTestId('chat-yes').click();
  await window.getByTestId('chat-ritter').last().getByText(/Fertig\.|Es gibt keine/).waitFor({ timeout: 60_000 });
  await window.getByTestId('practice-leave').click();
  await window.getByTestId('setup-form').waitFor({ timeout: 30_000 });
});
