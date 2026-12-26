import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openBrowser } from '../src/browser.ts';
import { createKey, type KeyStep, type Terms } from '../src/lexware/createKey.ts';

const secret = 'erfunden.Abc123_def456.ghi789-erfunden0123456789'; // prüfung-ausnahme: erfundener Schlüssel
/** Die Seite wie im Testkonto gesehen am 26.12.2026. */
const keyPage = `<!doctype html><meta charset="utf-8"><button onclick="d.hidden = false">API-Schlüssel erstellen</button>
<div role="dialog" id="d" hidden><h2>Neuen API-Schlüssel erstellen</h2><button aria-label="Schließen" onclick="d.hidden = true"></button><div id="c">
<div role="button" onclick="w.disabled = false"><p>Schlüssel mit allen Berechtigungen (empfohlen)</p></div><div role="button"><p>Schlüssel mit individuellen Berechtigungen (für Experten)</p></div>
<button id="w" disabled onclick="c.innerHTML = second.innerHTML">Weiter</button></div></div>
<template id="second"><form onsubmit="event.preventDefault(); if (this.confirmTermsAndConditions.checked) c.innerHTML = '<h2>Neuer API-Schlüssel</h2><p>Bitte kopiere diesen API-Schlüssel, bevor du das Fenster schließt.</p><input type=text name=apiKey value=${secret}><button type=button>Fenster schließen</button>'">
<input name="connectionName"><label><input type="checkbox" name="confirmTermsAndConditions">Hiermit stimme ich den <a href="https://agb.lexware.de/erfunden" target="_blank">Nutzungsbedingungen zur Verwendung von API-Schlüsseln</a> zu.</label><button type="submit">API-Schlüssel erstellen</button></form></template>`;

test('Schlüssel holen: anmelden, vorbereiten, zustimmen lassen und ablesen', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  const browser = await openBrowser({ visible: false, profileDir: join(dir, 'profil') });
  t.after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  let signedIn = false, version = keyPage, broken = false;
  await browser.context.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url()), html = (body: string) => route.fulfill({ contentType: 'text/html', body });
    if (pathname === '/sign-in') return html('<input name="password">');
    if (!signedIn) return route.fulfill({ status: 200, contentType: 'text/html', body: '<script>location.href = "/sign-in"</script>' });
    if (broken && pathname === '/dashboard/') return route.abort();
    return html(pathname === '/addons/public-api' ? version : '<h1>Elektro Ritterberg</h1>');
  });
  const page = browser.context.pages()[0]!, steps: KeyStep[] = [];
  let agreed: string | undefined, asked: Terms | undefined, byHand = false;
  const ticked = () => page.locator('[name=confirmTermsAndConditions]').isChecked();
  const seen: boolean[] = [];
  const run = (more: { mayContinue?: () => void; buttonMs?: number } = {}) => createKey(page, { everyMs: 50, waitMs: 20_000, mayContinue: () => {}, agreed: (terms) => terms.url === agreed, ...more, report: (step, terms) => {
    steps.push(step);
    // Ab hier spielt der Test den Nutzer.
    if (step === 'signIn' && !signedIn) void page.waitForURL('**/sign-in').then(async () => { signedIn = true; await page.goto('https://app.lexware.de/dashboard/'); });
    if (step !== 'agree' || more.mayContinue) return;
    asked = terms;
    void page.waitForTimeout(300).then(async () => {
      seen.push(await ticked());
      if (!byHand) { agreed = terms!.url; return; }
      await page.locator('[name=confirmTermsAndConditions]').check();
      await page.locator('#c [type=submit]').click();
    });
  } });

  assert.equal(await run(), secret);
assert.deepEqual([steps, seen, asked], [['signIn', 'agree', 'create'], [false], { text: 'Hiermit stimme ich den Nutzungsbedingungen zur Verwendung von API-Schlüsseln zu.', url: 'https://agb.lexware.de/erfunden' }], 'ohne sein Ja bleibt das Häkchen leer');
  // Er kann auch selbst im Lexware-Fenster zustimmen.
  [agreed, byHand] = [undefined, true];
  assert.equal(await run(), secret);
  [agreed, byHand] = [undefined, false];
  assert.equal(new URL(page.url()).pathname, '/dashboard/', 'der Schlüssel bleibt nicht im Fenster stehen');

  broken = true;
  assert.equal(await run(), secret, 'auch wenn die Startseite nicht lädt, ist der Schlüssel da');
  assert.equal(page.url(), 'about:blank', 'im Fenster steht der Schlüssel nicht mehr');
  broken = false;
  agreed = undefined;

  // Führt der Link woandershin, fragt er den Nutzer gar nicht erst.
  version = keyPage.replace('agb.lexware.de', 'agb.example');
  await assert.rejects(run(), /Nutzungsbedingungen/);
  version = keyPage;
  let checks = 0;
  await assert.rejects(run({ mayContinue: () => { if (++checks === 3) throw new Error('Angehalten.'); } }), /Angehalten/);
  const closing = run({ mayContinue: () => { void page.getByRole('button', { name: 'Schließen' }).evaluate((b: HTMLElement) => b.click()).catch(() => {}); } });
  await assert.rejects(closing, /ich habe noch keinen/);
  version = '<h1>Erweiterungen</h1>';
  await assert.rejects(run({ buttonMs: 300 }), /Version XL/);
});
