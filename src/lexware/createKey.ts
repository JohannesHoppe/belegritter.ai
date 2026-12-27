import type { Locator, Page } from 'playwright-core';
import { tariffWarning } from '../core/tariff.ts';
import { readTariff } from './tariff.ts';
import { openLexware, unknown } from './transactions.ts';

const keyPage = 'https://app.lexware.de/addons/public-api';
export const keyName = 'Belegritter';

/** Worum es gerade geht: Der Nutzer meldet sich an, er liest die Bedingungen, oder der Schlüssel entsteht. */
export type KeyStep = 'signIn' | 'agree' | 'create';
/** Wozu Lexware die Zustimmung verlangt, in dessen Worten und mit dessen Link. */
export interface Terms { text: string; url: string }
export interface KeyTools { report: (step: KeyStep, terms?: Terms) => void; /** Ob der Nutzer genau diesen Bedingungen zugestimmt hat. */ agreed: (terms: Terms) => boolean; /** Wirft, sobald der Nutzer nicht mehr will. */ mayContinue: () => void; everyMs?: number; waitMs?: number; /** So lange darf die Seite brauchen, bis der Knopf zu sehen ist. */ buttonMs?: number }

const visible = (l: Locator) => l.first().isVisible().catch(() => false);

/**
 * Erstellt in Lexware einen Schlüssel und liest ihn.
 * Den Nutzungsbedingungen stimmt der Nutzer zu, in Belegritter. Erst danach setzt der Code das Häkchen und klickt. Der Nutzer kann beides auch selbst im Lexware-Fenster tun.
 */
export async function createKey(page: Page, { report, agreed, mayContinue, everyMs = 1000, waitMs = 15 * 60_000, buttonMs = 30_000 }: KeyTools): Promise<string> {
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
    if (Date.now() - there > buttonMs) {
      const tariff = await readTariff(page).catch(() => undefined);
      throw new Error(tariff && !tariff.enough ? `${tariffWarning(tariff)} Wechseln kannst du in Lexware unter „Einstellungen“, „Mein Vertrag“. Danach geht es hier weiter.` : 'In deinem Lexware finde ich den Knopf für einen neuen Schlüssel nicht. Er gehört zur Version XL.');
    }
    return false;
  }, late);

  await opener.first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /allen Berechtigungen/ }).click({ timeout: 20_000 }).catch(() => unknown('Auswahl der Berechtigungen'));
  await dialog.getByRole('button', { name: 'Weiter', exact: true }).click();
  await dialog.locator('input[name=connectionName]').fill(keyName, { timeout: 20_000 }).catch(() => unknown('Name des Schlüssels'));
  const terms = await termsIn(dialog);
  report('agree', terms);

  let key: string | undefined, missing = 0, pressed = false;
  await until(async () => {
    key = await shownKey(dialog);
    if (key !== undefined) return true;
    if (!pressed && agreed(terms)) {
      pressed = true;
      report('create');
      // Zugestimmt hat der Nutzer dem, was er gelesen hat, und nichts anderem.
      const now = await termsIn(dialog);
      if (now.text !== terms.text || now.url !== terms.url) throw new Error('Lexware zeigt inzwischen andere Bedingungen. Fang bitte noch einmal an.');
      await dialog.locator(termsBox).check({ force: true, timeout: 10_000 }).catch(() => unknown('Häkchen bei den Nutzungsbedingungen'));
      await dialog.getByRole('button', { name: /^API-Schlüssel erstellen$/i }).click({ timeout: 10_000 }).catch(() => unknown('Knopf „API-Schlüssel erstellen“'));
      return false;
    }
    // Zwischen zwei Schritten kann der Dialog kurz verschwinden.
    missing = await visible(dialog) ? 0 : missing + 1;
    if (missing > 2) throw new Error('Das Fenster für den Schlüssel ist zu, und ich habe noch keinen. Fang bitte noch einmal an.');
    return false;
  }, late);
  // Er soll nicht im Fenster stehen bleiben. Klappt der Wechsel nicht, darf der Schlüssel trotzdem nicht verloren gehen, denn Lexware zeigt ihn nie wieder. Ist auch die leere Seite nicht zu öffnen, ist das Fenster schon zu.
  await openLexware(page, '/dashboard/').catch(async () => {
    // Die Fehlerseite des Browsers erscheint etwas später und verdrängt die leere Seite dann wieder. Wie viel später, hängt vom Rechner ab.
    for (let calm = 0, tries = 0; calm < 2 && tries < 10; tries++) {
      if (page.url() === 'about:blank') calm++;
      else { calm = 0; await page.goto('about:blank').catch(() => undefined); }
      await page.waitForTimeout(300);
    }
  }).catch(() => undefined);
  return key!;
}

const termsBox = 'input[name=confirmTermsAndConditions]';
async function termsIn(dialog: Locator): Promise<Terms> {
  const label = dialog.locator('label').filter({ has: dialog.page().locator(termsBox) }), link = label.getByRole('link');
  const text = (await label.innerText({ timeout: 10_000 }).catch(() => '')).replace(/\s+/g, ' ').trim(), url = await link.first().evaluate((a) => (a as HTMLAnchorElement).href, undefined, { timeout: 5000 }).catch(() => '');
  if (!text || await link.count() !== 1 || !/^https:\/\/([\w-]+\.)*lexware\.de\//.test(url)) unknown('Nutzungsbedingungen für den Schlüssel');
  return { text, url };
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
