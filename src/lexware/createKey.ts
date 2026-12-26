import type { Locator, Page } from 'playwright-core';
import { openLexware, unknown } from './transactions.ts';

const keyPage = 'https://app.lexware.de/addons/public-api';
export const keyName = 'Belegritter';

/** Worauf der Nutzer gerade blickt: Er meldet sich an, oder er stimmt den Nutzungsbedingungen zu und erstellt den Schlüssel. */
export type KeyStep = 'signIn' | 'create';
export interface KeyTools { report: (step: KeyStep) => void; /** Wirft, sobald der Nutzer nicht mehr will. */ mayContinue: () => void; everyMs?: number; waitMs?: number; /** So lange darf die Seite brauchen, bis der Knopf zu sehen ist. */ buttonMs?: number }

const visible = (l: Locator) => l.first().isVisible().catch(() => false);

/**
 * Bereitet in Lexware einen Schlüssel vor und liest ihn, sobald der Nutzer ihn erstellt hat.
 * Das Häkchen bei den Nutzungsbedingungen und der letzte Knopf gehören dem Nutzer: Zustimmen kann nur er.
 */
export async function createKey(page: Page, { report, mayContinue, everyMs = 1000, waitMs = 15 * 60_000, buttonMs = 30_000 }: KeyTools): Promise<string> {
  const until = async (done: () => Promise<boolean>, tooLong: () => never) => {
    for (const end = Date.now() + waitMs; !await done(); await page.waitForTimeout(everyMs)) {
      mayContinue();
      if (Date.now() > end) tooLong();
    }
  };
  const late = (): never => { throw new Error('Ich habe eine Viertelstunde gewartet. Fang bitte noch einmal an, wenn du so weit bist.'); };
  const opener = page.getByRole('button', { name: /^API-Schlüssel erstellen$/i });
  const signingIn = async () => new URL(page.url()).pathname.startsWith('/sign-in') || await visible(page.locator('input[name=password]'));

  report('signIn');
  await page.goto(keyPage);
  let there = 0;
  await until(async () => {
    if (await visible(opener)) return true;
    if (await signingIn()) { there = 0; return false; }
    const { hostname, pathname } = new URL(page.url());
    // Nach der Anmeldung landet der Nutzer oft auf der Startseite.
    if (hostname === 'app.lexware.de' && pathname !== new URL(keyPage).pathname) { there = 0; await page.goto(keyPage); return false; }
    there ||= Date.now();
    if (Date.now() - there > buttonMs) throw new Error('In deinem Lexware finde ich den Knopf für einen neuen Schlüssel nicht. Er gehört zur Version XL.');
    return false;
  }, late);

  await opener.first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /allen Berechtigungen/ }).click({ timeout: 20_000 }).catch(() => unknown('Auswahl der Berechtigungen'));
  await dialog.getByRole('button', { name: 'Weiter', exact: true }).click();
  await dialog.locator('input[name=connectionName]').fill(keyName, { timeout: 20_000 }).catch(() => unknown('Name des Schlüssels'));
  report('create');

  let key: string | undefined, missing = 0;
  await until(async () => {
    key = await shownKey(dialog);
    if (key !== undefined) return true;
    // Zwischen zwei Schritten kann der Dialog kurz verschwinden.
    missing = await visible(dialog) ? 0 : missing + 1;
    if (missing > 2) throw new Error('Das Fenster für den Schlüssel ist zu, und ich habe noch keinen. Fang bitte noch einmal an.');
    return false;
  }, late);
  // Er soll nicht im Fenster stehen bleiben. Klappt der Wechsel nicht, darf der Schlüssel trotzdem nicht verloren gehen, denn Lexware zeigt ihn nie wieder. Ist auch die leere Seite nicht zu öffnen, ist das Fenster schon zu.
  await openLexware(page, '/dashboard/').catch(async () => {
    // Die Fehlerseite des Browsers erscheint etwas später und bräche den nächsten Wechsel sonst ab.
    await page.waitForTimeout(500);
    await page.goto('about:blank');
  }).catch(() => undefined);
  return key!;
}

/** Lexware zeigt ihn nur ein einziges Mal. Alles andere im Dialog ist kürzer, enthält Leerzeichen oder ist eine Adresse. */
async function shownKey(dialog: Locator): Promise<string | undefined> {
  if (!await visible(dialog)) return undefined;
  const texts = await dialog.first().evaluate((box) => {
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), found: string[] = [];
    while (walk.nextNode()) found.push(walk.currentNode.textContent ?? '');
    for (const field of box.querySelectorAll('input, textarea')) found.push((field as HTMLInputElement).value);
    return found;
  }).catch(() => []);
  return texts.map((t) => t.trim()).find((t) => /^[\w.~+/=-]{30,500}$/.test(t) && !/^(https?:|www\.)/i.test(t));
}
