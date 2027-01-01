/** Startet die verpackte Anwendung auf einem leeren Rechner? Braucht weder Konto noch Internet. `BELEGRITTER_PROGRAMM` nennt das Programm, sonst läuft der Quelltext. */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { _electron } from 'playwright-core';
import { commands } from '../../src/core/commands.ts';
import { until } from '../fixtures/until.ts';
import { madeUpMind, openForTest, program, takesDebugger } from '../fixtures/program.ts';

test('die Anwendung startet, führt durch die Einrichtung und bucht im Übungsbetrieb', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-start-'));
  const packed = process.env.BELEGRITTER_PROGRAMM;
  if (packed) assert.equal(await takesDebugger(packed), false, 'die ausgelieferte Fassung nimmt keinen Debugger an');
  const file = packed && await openForTest(packed, directory);
  const start = (more = {}) => _electron.launch({ ...program(directory, [], more, file), timeout: 60_000 });
  let app = await start();
  t.after(async () => { await app.close(); await rm(directory, { recursive: true, force: true, maxRetries: 5 }); });
  let window = await app.firstWindow();
  // Überall dasselbe kleine Fenster, sonst hinge es vom Bildschirm ab, ob Menü und Live-Spalte offen sind.
  await window.setViewportSize({ width: 900, height: 700 });
  // Erst das Geschäft, dann die KI, dann Lexware. Anmelden lässt es sich hier nicht.
  await window.getByTestId('setup-way-real').click({ timeout: 30_000 });
  await window.getByTestId('trade-handwerk').check({ force: true, timeout: 30_000 });
  await window.getByTestId('setup-business-next').click();
  await window.getByTestId('setup-ai').waitFor();
  assert.equal(await window.getByTestId('setup-practice').count(), 0, 'ohne KI gibt es keinen Übungsbetrieb');
  await app.close();
  app = await start(madeUpMind);
  window = await app.firstWindow();
  await window.setViewportSize({ width: 900, height: 700 });
  await window.getByTestId('setup-sign-in').waitFor({ timeout: 30_000 });
  await window.getByTestId('setup-practice').click();
  await window.getByTestId('practice-leave').waitFor({ timeout: 30_000 });
  // Bucht mit dem echten Kern: PDF lesen, Regeln anwenden, zurücklesen.
  await window.getByTestId('nav-toggle').click();
  await window.getByTestId('nav-belege').click();
  await window.getByTestId('job-bookReceipts').click();
  await window.getByText(/6 Belege angesehen, (einen|\d) davon gebucht\./).first().waitFor({ state: 'attached', timeout: 60_000 });
  // Ein Knopf im Gespräch braucht keine KI: ein Ja, ein Ergebnis.
  await window.getByTestId('nav-toggle').click();
  await window.getByTestId('nav-gespraech').click();
  await window.getByTestId('chat-idea').filter({ hasText: commands.uploadReceipts.say }).click();
  await window.getByRole('log').getByTestId('chat-yes').click();
  await window.getByTestId('chat-ritter').last().getByText(/neu in Lexware/).waitFor({ timeout: 30_000 });
  // Für die Umsätze braucht er die Lexware-Seite. Sie erscheint im selben Fenster, genau auf dem Platz, den die Oberfläche freihält.
  await window.getByTestId('nav-toggle').click();
  await window.getByTestId('nav-umsaetze').click();
  await window.getByTestId('job-readTransactions').click();
  await window.getByTestId('live-toggle').filter({ hasText: 'Lexware' }).click({ timeout: 30_000 });
  const held = window.getByTestId('lexware-place');
  await held.waitFor();
  const lexware = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => w.contentView.children.filter((v) => v.getVisible()).map((v) => v.getBounds())));
  await until(async () => {
    const box = await held.boundingBox(), [at] = await lexware();
    return !!box && !!at && Math.abs(box.x - at.x) <= 1 && Math.abs(box.y - at.y) <= 1 && Math.abs(box.width - at.width) <= 1;
  });
  await window.getByTestId('live-close').click();
  await until(async () => (await lexware()).every((at) => at.x >= 899));
  await window.getByTestId('practice-leave').click();
  await window.getByTestId('setup-sign-in').waitFor({ timeout: 30_000 });
});
