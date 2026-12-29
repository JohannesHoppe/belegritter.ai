import { setTimeout as sleep } from 'node:timers/promises';
import type { Page } from 'playwright-core';
import type { Logbook, Outcome, Trigger } from '../storage/logbook.ts';
import { openLexware, unknown } from './transactions.ts';
import { explain } from '../core/words.ts';

/** Was Lexware am Ende zu einem Konto zeigt: wie viele Umsätze neu sind oder woran es lag. Fehlt beides, wurde das Konto übersprungen. */
export interface FetchedAccount { name: string; count?: number; problem?: string }
export interface Fetched { outcome: Outcome; detail: string; accounts: FetchedAccount[] }

export interface FetchTools {
  logbook: Logbook;
  trigger: Trigger;
  /** Hier wirft ein Stopp des Nutzers. */
  mayContinue(): void;
  /** Die Bank will etwas wissen, das nur der Nutzer eingeben darf. */
  /** `confirm`: Der Nutzer gibt in der App seiner Bank frei und drückt danach „Bestätigung erfolgt“. Von selbst merkt Lexware die Freigabe nicht. */
  needsUser(how: 'confirm' | 'other'): void;
  /** Lexware selbst begrenzt den Abruf nicht. */
  maxMs?: number;
  /** So lange darf das Fenster fehlen, etwa während der Anmeldung auf der Seite der Bank. */
  goneMs?: number;
}

const refuse = (why: string): never => { throw new Error(`Nichts abgerufen: ${why}`); };
const counted = (n: number) => (n === 1 ? '1 neuer Umsatz' : `${n} neue Umsätze`);
export const describeFetched = ({ name, count, problem }: FetchedAccount): string => `${name}: ${count !== undefined ? counted(count) : problem ?? 'übersprungen'}`;

/**
 * Lässt Lexware neue Umsätze bei der Bank abrufen, für die Konten, die der Nutzer dort ausgewählt hat.
 * Zugangsdaten und TAN gibt er selbst im Fenster ein. Belegritter liest sie nicht und wartet nur.
 */
export async function fetchFromBank(page: Page, { logbook, trigger, mayContinue, needsUser, maxMs = 15 * 60_000, goneMs = 5 * 60_000 }: FetchTools): Promise<Fetched> {
  await openLexware(page, '/fis/app/transactions');
  const none = 'In Lexware ist kein Bankkonto angebunden, das sich abrufen lässt.';
  // Ohne ein einziges Konto leitet Lexware zur Einrichtung um.
  const button = page.getByTestId('ButtonStartSync'), settingUp = () => new URL(page.url()).pathname.includes('/ftu');
  for (const until = Date.now() + 20_000; !await button.isVisible(); await sleep(100)) {
    if (settingUp()) refuse(none);
    if (Date.now() > until) unknown('Knopf „Aktualisieren“');
  }
  await button.click({ timeout: 10_000 });
  const dialog = page.getByRole('dialog').filter({ hasText: 'Konten-Aktualisierung' });
  const nothingConnected = page.getByRole('dialog').filter({ hasText: 'Alles auf den neuesten Stand bringen?' });
  await dialog.or(nothingConnected).first().waitFor({ timeout: 20_000 }).catch(() => unknown('Fenster „Konten-Aktualisierung“'));
  // Auf die Escape-Taste reagiert dieses Fenster nicht.
  const close = () => page.getByTestId('BankSyncActionButtonCancel').or(page.getByRole('dialog').getByRole('button', { name: /^(abbrechen|schließen)$/i })).first().click({ timeout: 5000 });
  /** Während des Abrufs selbst lässt sich das Fenster nicht schließen. Dann verschwindet es mit der nächsten Seite. Ein langsamer Rechner braucht für den Klick mehr als eine Sekunde. */
  const leave = async () => {
    const out = page.getByTestId('BankSyncActionButtonCancel').or(dialog.getByRole('button', { name: 'Schließen' })).first();
    if (await out.waitFor({ timeout: 1000 }).then(() => true, () => false)) await out.click({ timeout: 5000 }).catch(() => {});
  };
  if (await nothingConnected.isVisible()) {
    await close();
    refuse(none);
  }

  const start = page.getByTestId('BankSyncActionButtonStart');
  const choices = dialog.locator('[data-testid^="BankSyncInput_"]');
  await choices.first().or(dialog.getByText('Es sind keine Konten verfügbar')).first().waitFor({ timeout: 20_000 }).catch(() => unknown('Auswahl der Konten'));
  const names = await choices.evaluateAll((all) => all
    .filter((e) => (e instanceof HTMLInputElement ? e : e.querySelector('input'))?.checked)
    .map((e) => e.getAttribute('data-testid')!.slice('BankSyncInput_'.length)));
  if (names.length === 0) {
    await close();
    refuse('In Lexware ist kein Konto zum Aktualisieren ausgewählt. Setz dort unter Umsätze, Aktualisieren bitte die Häkchen.');
  }
  for (let i = 0; !await start.isEnabled(); i++) {
    if (i === 50) {
      await close();
      refuse('Lexware ruft gerade schon Umsätze ab. Versuch es bitte in ein paar Minuten noch einmal.');
    }
    await sleep(100);
  }
  try {
    mayContinue();
  } catch (stopped) {
    await close();
    throw stopped;
  }

  const entry = logbook.intend({ bankAccounts: names, subject: names.join(', '), trigger, reason: 'Neue Umsätze von der Bank.' });
  let result: Fetched;
  try {
    await start.click({ timeout: 10_000 });
    result = await follow();
    if (result.outcome !== 'done') await leave();
  } catch (error) {
    // Zugangsdaten sollen nicht offen stehen bleiben, und Lexware gibt den Abruf erst nach dem Abbrechen wieder frei.
    await leave();
    result = { outcome: 'unclear', detail: `${explain(error)} Was bis dahin abgerufen war, steht trotzdem in Lexware.`, accounts: [] };
    logbook.conclude(entry, result.outcome, result.detail);
    throw error;
  }
  return logbook.finish(entry, result);

  async function follow(): Promise<Fetched> {
    /** Alles in einem Blick. Nacheinander gefragt, könnte Lexware dazwischen zur Auswahl zurückspringen, und ein begonnener Abruf sähe aus wie keiner. */
    const look = () => dialog.first().evaluate((box) => ({
      choosing: box.querySelector('[data-testid="BankSyncActionButtonStart"]') !== null,
      running: /Neue Umsätze werden abgerufen/.test(box.textContent ?? ''),
      unknownWay: (box.textContent ?? '').includes('Unbekannter SCA Fehler'),
    }), undefined, { timeout: 1000 }).catch(() => undefined);
    const done = page.getByTestId('BankSyncActionButtonDone');
    const began = Date.now();
    let seen = began, asked = false, moved = false, fetching = false;
    for (;;) {
      mayContinue();
      if (await done.isVisible()) return summary();
      if (Date.now() - began > maxMs) return { outcome: 'unclear', detail: 'Der Abruf dauert ungewöhnlich lange. Sieh bitte im Lexware-Fenster nach.', accounts: [] };
      if (await dialog.isVisible()) {
        seen = Date.now();
        const now = await look();
        // Es ging gerade zu oder wechselte die Seite. Die nächste Runde sieht, was daraus wurde.
        if (!now) mayContinue();
        else if (now.choosing) {
          // Läuft schon ein anderer Abruf, springt Lexware zur Auswahl zurück. Bei mehreren Konten kann davor eines fertig geworden sein.
          if (fetching) return { outcome: 'unclear', detail: 'Lexware hat den Abruf abgebrochen. Vielleicht sind einige Umsätze trotzdem da.', accounts: [] };
          if (moved || Date.now() - began > 10_000) return { outcome: 'failed', detail: 'Lexware hat den Abruf nicht begonnen. Vielleicht läuft schon einer.', accounts: [] };
        } else if (now.running) {
          moved = fetching = true;
          // Jedes weitere Konto kann wieder nach einer TAN fragen.
          asked = false;
        } else if (now.unknownWay) {
          return { outcome: 'unclear', detail: 'Lexware kennt das Verfahren nicht, mit dem deine Bank die Freigabe verlangt. Ruf die Umsätze bitte selbst in Lexware ab.', accounts: [] };
        } else {
          moved = true;
          const waits = await page.getByTestId('BankSyncActionButtonNext').or(page.getByTestId('BankSyncActionButtonCancel')).first().isVisible();
          if (waits && !asked) {
            asked = true;
            needsUser(await dialog.getByRole('button', { name: 'Bestätigung erfolgt' }).isVisible() ? 'confirm' : 'other');
          }
        }
      } else if (Date.now() - seen > goneMs) return { outcome: 'unclear', detail: 'Das Fenster für den Abruf ist zu, bevor ein Ergebnis zu sehen war.', accounts: [] };
      else if (!page.url().startsWith('https://app.lexware.de/') && !asked) {
        asked = true;
        needsUser('other');
      }
      await sleep(250);
    }
  }

  /** Oben steht bei einem einzigen fehlerhaften Konto „keine Konten synchronisiert“, auch wenn die anderen geklappt haben. Es zählen die Zeilen. */
  async function summary(): Promise<Fetched> {
    const rows = dialog.locator('li');
    await rows.first().waitFor({ timeout: 15_000 }).catch(() => {});
    const lines = (await rows.allInnerTexts()).map((t) => t.split('\n').map((l) => l.trim()).filter(Boolean));
    // Ohne Fehler schließt Lexware das Fenster von selbst.
    await page.getByTestId('BankSyncActionButtonDone').click({ timeout: 2000 }).catch(() => {});
    if (lines.length === 0) return { outcome: 'unclear', detail: 'Lexware zeigt nicht, was der Abruf ergeben hat.', accounts: [] };
    const accounts = names.map((name): FetchedAccount => {
      const at = lines.findIndex((l) => l.includes(name));
      if (at < 0) return { name };
      const [line] = lines.splice(at, 1);
      const text = line!.slice(line!.indexOf(name) + 1).join(' ');
      const count = /^([\d.]+) neuer? Ums(?:atz|ätze)$/.exec(text)?.[1];
      return count === undefined ? { name, problem: text || 'Lexware nennt keinen Grund' } : { name, count: Number(count.replaceAll('.', '')) };
    });
    const good = accounts.filter((a) => a.count !== undefined).length;
    return { outcome: good > 0 ? 'done' : 'failed', detail: accounts.map(describeFetched).join('. '), accounts };
  }
}
