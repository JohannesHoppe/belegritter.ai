/** Koppelt ein Handy mit der verpackten Anwendung: verschlüsselt gespeichert, nach einem Neustart noch da, nach dem Entfernen für immer weg. `BELEGRITTER_PROGRAMM` nennt das Programm, sonst läuft der Quelltext. Vermittler und Handy-Seite laufen auf diesem Rechner. Braucht `npm run app:bauen`, kein Konto und kein Internet. */
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { _electron, chromium, type ElectronApplication, type Page } from 'playwright-core';
import { buildPhoneApp } from '../../scripts/phoneApp.ts';
import { relay } from '../../vermittler/server.ts';
import { listen, openCode, pairingUrl, phonePages } from '../fixtures/phonePages.ts';
import { madeUpMind, openForTest, program } from '../fixtures/program.ts';
import { removeFolder } from '../fixtures/removeFolder.ts';

test('koppelt ein Handy, behält es über einen Neustart und vergisst es nach dem Entfernen', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-koppeln-')), packed = process.env.BELEGRITTER_PROGRAMM;
  const pages = phonePages(directory), app = `${await listen(pages)}app/`, middle = relay({ origin: new URL(app).origin }), addresses = { relay: await listen(middle), app };
  await buildPhoneApp(join(directory, 'app'), addresses);
  const file = packed && await openForTest(packed, join(directory, 'kopie'), addresses);
  // Die verpackte Fassung überhört diese Angaben. Folgte sie ihnen, zeigte der QR-Code auf eine Adresse, unter der niemand antwortet.
  const foreign = { BELEGRITTER_VERMITTLER: 'http://127.0.0.1:9/', BELEGRITTER_HANDY: 'http://127.0.0.1:9/app/' };
  // Windows liest sie auch kleingeschrieben.
  const ignored = process.platform === 'win32' ? Object.fromEntries(Object.entries(foreign).map(([name, value]) => [name.toLowerCase(), value])) : foreign;
  const more = { ...madeUpMind, ...(packed ? ignored : { BELEGRITTER_VERMITTLER: addresses.relay, BELEGRITTER_HANDY: addresses.app }) };
  let computer!: ElectronApplication;
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(async () => {
    await computer?.close();
    await browser.close();
    for (const one of [middle, pages]) { one.close(); one.closeAllConnections(); }
    await removeFolder(directory);
  });

  /** Startet die Anwendung im Übungsbetrieb und zeigt die Übersicht. */
  const start = async (): Promise<Page> => {
    computer = await _electron.launch({ ...program(directory, [], more, file), timeout: 60_000 });
    const window = await computer.firstWindow();
    await window.setViewportSize({ width: 900, height: 700 });
    const first = window.getByTestId('setup-way-real'), practice = window.getByTestId('setup-practice');
    await first.or(practice).waitFor({ timeout: 30_000 });
    // Nur beim allerersten Start fragt er nach dem Betrieb.
    if (await first.isVisible()) {
      await first.click();
      await window.getByTestId('trade-handwerk').check({ force: true });
      await window.getByTestId('setup-business-next').click();
    }
    await practice.click();
    await window.getByTestId('practice-leave').waitFor({ timeout: 30_000 });
    await window.getByTestId('nav-toggle').click();
    await window.getByTestId('nav-uebersicht').click();
    await window.getByTestId('phones').waitFor({ timeout: 30_000 });
    return window;
  };
  const kept = async () => (await readdir(join(directory, 'programm'))).filter((name) => name.includes('-handys'));

  let window = await start();
  const url = await pairingUrl(window);
  assert.ok(url.startsWith(`${app}#`), 'Der QR-Code nennt eine andere Adresse als die eingebaute.');

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  phone.setDefaultTimeout(30_000);
  await openCode(phone, url);
  await phone.getByTestId('pair-accept').click();
  const number = await phone.getByTestId('pair-number').textContent();
  assert.equal(await window.getByTestId('phone-number').textContent(), number, 'Beide zeigen dieselbe Zahl.');
  await window.getByTestId('phone-accept').click();

  if (process.platform === 'linux' && await computer.evaluate(({ safeStorage }) => safeStorage.getSelectedStorageBackend()) === 'basic_text') {
    // Ohne Schlüsselspeicher läge der Schlüssel praktisch offen auf der Festplatte.
    await window.getByText('Auf diesem Rechner lässt sich kein Handy koppeln.').waitFor();
    await phone.getByText('Das Koppeln hat nicht geklappt.').waitFor();
    assert.equal(await window.getByTestId('phone').count(), 0);
    assert.deepEqual(await kept(), [], 'Es entsteht keine Datei mit einem Schlüssel.');
    return;
  }

  await phone.getByTestId('chat-text').waitFor();
  await window.getByTestId('phone').waitFor();
  assert.deepEqual(await kept(), ['zugang-handys']);
  const stored = await readFile(join(directory, 'programm', 'zugang-handys')), [room, shared] = url.split('#')[1]!.split('.');
  // Nur Ja oder Nein, damit nichts vom Inhalt in ein Protokoll gerät.
  for (const text of ['"secret"', '"token"', '"phones"', room!, shared!]) assert.ok(!stored.includes(text), 'Die Kopplung liegt lesbar auf der Festplatte.');

  // Mit gekoppeltem Handy schließt sich nur das Fenster, und er antwortet weiter.
  const seen = () => computer.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((one) => one.isVisible()));
  await computer.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.close(); });
  assert.deepEqual(await seen(), [false]);
  await phone.reload();
  await phone.getByTestId('chat-text').waitFor();
  // Beenden lässt er sich trotzdem, ohne dass man wissen muss, wie das geht.
  const gone = computer.waitForEvent('close', { timeout: 60_000 });
  await computer.evaluate(({ Menu }) => { setTimeout(() => { Menu.getApplicationMenu()!.items[0]!.submenu!.items.find((one) => one.label === 'Beenden')!.click(); }, 100); });
  await gone;

  window = await start();
  await window.getByTestId('phone').waitFor();
  await phone.goto(`${app}belege`);
  await phone.locator('app-show-button button').first().waitFor();

  await window.getByTestId('phone-remove').click();
  await window.getByTestId('confirm-ok').click();
  await window.getByTestId('phone').waitFor({ state: 'detached' });
  await computer.close();
  assert.deepEqual(await kept(), []);
  window = await start();
  assert.equal(await window.getByTestId('phone').count(), 0);
  await phone.goto(app);
  await phone.getByRole('heading', { name: 'Dein Rechner antwortet nicht' }).waitFor();
});
