/** Startet die verpackte Anwendung auf einem leeren Rechner? Braucht weder Konto noch Internet. `BELEGRITTER_PROGRAMM` nennt das Programm, sonst läuft der Quelltext. */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { _electron } from 'playwright-core';
import { commands } from '../../src/core/commands.ts';
import { program } from '../fixtures/program.ts';

test('die Anwendung startet, führt durch die Einrichtung und bucht im Übungsbetrieb', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-start-'));
  const app = await _electron.launch({ ...program(directory), timeout: 60_000 });
  t.after(async () => { await app.close(); await rm(directory, { recursive: true, force: true, maxRetries: 5 }); });
  const window = await app.firstWindow();
  // Überall dasselbe kleine Fenster, sonst hinge es vom Bildschirm ab, ob Menü und Live-Spalte offen sind.
  await window.setViewportSize({ width: 900, height: 700 });
  // Erst die KI, dann das Geschäft, dann Lexware. Anmelden lässt es sich hier nicht.
  await window.getByTestId('setup-ai').waitFor({ timeout: 30_000 });
  await window.getByTestId('setup-ai-later').click();
  await window.getByTestId('trade-handwerk').check({ force: true });
  await window.getByTestId('setup-business-next').click();
  await window.getByTestId('setup-sign-in').waitFor();
  await window.getByTestId('setup-practice').click();
  await window.getByTestId('practice-leave').waitFor({ timeout: 30_000 });
  // Bucht mit dem echten Kern: PDF lesen, Regeln anwenden, zurücklesen.
  await window.getByTestId('nav-toggle').click();
  await window.getByTestId('nav-belege').click();
  await window.getByTestId('job-bookReceipts').click();
  await window.getByText('Fertig. 6 Belege angesehen.').first().waitFor({ state: 'attached', timeout: 60_000 });
  // Ein Knopf im Gespräch braucht keine KI: ein Ja, ein Ergebnis.
  await window.getByTestId('nav-toggle').click();
  await window.getByTestId('nav-gespraech').click();
  await window.getByTestId('chat-idea').filter({ hasText: commands.uploadReceipts.say }).click();
  await window.getByRole('log').getByTestId('chat-yes').click();
  await window.getByTestId('chat-ritter').last().getByText(/neu in Lexware/).waitFor({ timeout: 30_000 });
  // Ein Satz braucht sie. Er bietet an, sie einzurichten.
  await window.getByTestId('chat-text').fill('Buche die neuen Belege');
  await window.getByTestId('chat-send').click();
  await window.getByTestId('chat-assistant').last().click();
  await window.getByTestId('assistant-form').waitFor();
  await window.getByTestId('sheet-close').click();
  await window.getByTestId('practice-leave').click();
  await window.getByTestId('setup-ai').waitFor({ timeout: 30_000 });
});
