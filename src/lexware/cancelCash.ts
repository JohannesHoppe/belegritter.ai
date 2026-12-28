import type { Page } from 'playwright-core';
import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { NeverPressed, permitting } from '../core/neverPress.ts';
import { shortDay } from '../core/cash.ts';
import { explain, isClosed } from '../core/words.ts';
import type { BankLine } from '../core/bankFile.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import { isStop } from './publicApi.ts';
import { lookAgain, readCash, readCashBalance, refuseIfUnclear, unknown, type Assigned } from './transactions.ts';

/** Ein Eintrag im Kassenbuch, wie der Nutzer ihn vor dem Ja sieht. */
export type CashLine = BankLine & { id: string };
const longest = 240;

/** Storniert einen Eintrag im Kassenbuch. War damit ein Beleg bezahlt, ist er danach wieder offen. Lexware verlangt einen Grund. */
export async function cancelCash(page: Page, logbook: Logbook, shown: CashLine, why: string, trigger: Trigger, waitMs = 60_000): Promise<Assigned> {
  const refuse = (text: string): never => { throw new Error(`Nicht storniert: ${text}`); };
  refuseIfUnclear(logbook, { cash: true }, refuse);
  const all = await readCash(page), balance = await readCashBalance(page), now = all.find((r) => r.id === shown.id);
  if (!now || now.date !== shown.date || now.cents !== shown.cents || now.purpose !== shown.purpose) return refuse('Der Eintrag steht so nicht mehr im Kassenbuch.');
  const short = shortDay(all, balance, { date: now.date, cents: -now.cents });
  if (short) refuse(`Ohne diesen Eintrag wäre die Kasse am ${german(short.date)} im Minus.`);
  // Beim Lesen blättert er bis ans Ende. Hier bleibt er auf der Seite stehen, auf der der Eintrag steht.
  await readCash(page, shown.id);
  await page.locator(`[role=row][data-id="${shown.id}"]`).getByRole('button', { name: 'Mehr' }).click({ timeout: 10_000 }).catch(() => unknown('Menü am Kasseneintrag'));
  await permitting('Stornieren', () => page.getByRole('menuitem', { name: 'Stornieren' }).click({ timeout: 10_000 }));
  const dialog = page.getByRole('dialog').filter({ hasText: 'Kassenbucheintrag stornieren' });
  await dialog.locator('textarea[name=voidedReason]').fill(why.slice(0, longest), { timeout: 10_000 }).catch(() => unknown('Feld „Stornierungsgrund“'));
  const entry = logbook.intend({ cashCancelled: { ...shown, why }, subject: `Kasse, ${german(shown.date)}, ${euro(shown.cents)}`, trigger, reason: 'Von dir bestätigt.' });
  let result: Assigned;
  try {
    await permitting('Stornieren', () => dialog.getByRole('button', { name: /^stornieren$/i }).click({ timeout: 10_000 }));
    // Lädt die Seite zu früh neu, bricht das die Anfrage ab. Bleibt das Fenster offen, steht der Grund darin.
    const closed = await dialog.waitFor({ state: 'hidden', timeout: 30_000 }).then(() => true, (error: unknown) => { if (isStop(error) || isClosed(error)) throw error; return false; });
    const said = closed ? '' : (await page.getByRole('alert').allInnerTexts()).map((t) => t.trim()).filter(Boolean).join(' ');
    result = await lookAgain(waitMs, `${said ? `Lexware schreibt: „${said}“ ` : ''}Der Eintrag steht bisher noch im Kassenbuch.`, async () => ({ outcome: (await readCash(page)).some((r) => r.id === shown.id) ? 'failed' : 'done', detail: '' }));
  } catch (error) { result = { outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) }; }
  return logbook.finish(entry, result);
}
