import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { browserPaths, openBrowser } from '../src/browser.ts';
import { neverPress } from '../src/core/neverPress.ts';

test('verbotene Knöpfe erkennt er am Wort, erlaubte und Namen bleiben frei', () => {
  for (const word of ['Jetzt übermitteln', 'Überweisung ausführen', 'Überweisung speichern und übermitteln', 'Festschreiben', 'Aktivieren', 'VERSTANDEN', 'Für smartsteuer bereitstellen', 'Daten bestätigen', 'Saldenvorträge aktualisieren', 'Ich stimme zu', 'Löschen', 'Speichern', ' Weiter\n zur Vorschau ', 'E-Mail senden', 'Stornieren', 'ABSCHLIESSEN', 'Abschließen + speichern', 'ABSCHLIESSEN + DRUCKEN', 'Absenden', 'Abschicken', 'An Kanzlei übertragen', 'Fertigstellen und drucken', 'Entfernen', 'Ablehnen']) assert.ok(neverPress({ kind: 'button', words: ['', word] }), word);
  for (const word of ['Entwurf speichern', 'Zuordnen', 'Annehmen', 'Zuordnungen auflösen', 'PDF herunterladen', 'Export starten', 'Aktualisieren', 'Ausgabe erfassen', 'Umsätze importieren', 'weiter', 'Überweisung vorbereiten', 'Überweisung speichern']) assert.equal(neverPress({ kind: 'button', words: [word] }), undefined, word);
  assert.ok(neverPress({ kind: 'switch', words: ['Automatische Festschreibung'] }));
  assert.equal(neverPress({ kind: 'switch', words: ['Werkstatt Senden, Rechnung 12'] }), undefined);
  assert.ok(neverPress({ kind: 'link', words: ['Jetzt übermitteln'] }));
  assert.equal(neverPress({ kind: 'link', words: ['Werkstatt Senden'] }), undefined);
});

test('im Fenster kommt der Klick auf einen verbotenen Knopf nicht an', { skip: !browserPaths().some((p) => existsSync(p)) && 'kein Chrome' }, async (t) => {
  const profileDir = await mkdtemp(join(tmpdir(), 'belegritter-klick-'));
  const browser = await openBrowser({ visible: false, profileDir });
  t.after(async () => { await browser.close(); await rm(profileDir, { recursive: true, force: true, maxRetries: 5 }); });
  const page = await browser.context.newPage();
  await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<body onclick="document.title += event.target.id">
    <button id="a"><span id="s">Jetzt übermitteln</span></button><button id="b">Zuordnen</button><button id="c" aria-label="Löschen">x</button>
    <label for="d">Automatische Festschreibung</label><input id="d" type="checkbox"><a id="f" href="#">Löschen</a><label><input id="e" type="checkbox">Werkstatt Senden</label>` }));
  await page.goto('https://app.lexware.de/');
  for (const id of ['#a', '#s', '#c', '#d', 'label[for=d]']) await assert.rejects(page.locator(id).click({ timeout: 5000 }), /drücke ich nie/, id);
  await assert.rejects(page.locator('#f').click({ timeout: 5000 }), /drücke ich nie/);
  await assert.rejects(page.locator('#d').uncheck({ timeout: 5000 }), /drücke ich nie/);
  await assert.rejects(page.locator('#d').check({ timeout: 5000 }), /drücke ich nie/);
  assert.equal(await page.title(), '');
  await page.getByRole('button', { name: 'Zuordnen' }).click({ timeout: 5000 });
  await page.locator('#e').check({ timeout: 5000 });
  assert.equal(await page.title(), 'be');
  await page.goto('https://beispiel.invalid/');
  await page.locator('#a').click({ timeout: 5000 });
  assert.equal(await page.title(), 's', 'gilt nur in Lexware');
});
