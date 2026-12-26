import type { Page } from 'playwright-core';
import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import type { PublicApi } from './publicApi.ts';
import { due, openLexware, pay, refuseIfUnclear, unknown, type Assigned } from './transactions.ts';

const words = 'Zahlung erfassen';

/** Füllt das Fenster „Zahlung erfassen“ an einem Beleg aus. Das kann nur die Oberfläche, nicht die Public API. Zurück kommt der letzte Klick, der noch aussteht. */
export async function openPrivatePayment(page: Page, { id, number, cents, date }: { id: string; number: string; cents: number; date: string }): Promise<() => Promise<void>> {
  await page.goto('about:blank');
  await openLexware(page, `/permalink/vouchers/view/${encodeURIComponent(id)}`);
  const open = page.getByRole('button', { name: words, exact: true }).first();
  await open.waitFor({ timeout: 30_000 }).catch(() => unknown(`Knopf „${words}“ am Beleg`));
  await open.click({ timeout: 10_000 });
  const dialog = page.locator('.modal-content').filter({ hasText: `Zahlung für ${number} erfassen` });
  await dialog.waitFor({ timeout: 15_000 }).catch(() => unknown(`Fenster „Zahlung für ${number} erfassen“`));
  await dialog.getByText('Privat', { exact: true }).click({ timeout: 10_000 });
  const day = dialog.locator('#postingDate'), amount = dialog.locator('#amount');
  await day.fill(german(date), { timeout: 10_000 });
  await day.press('Tab');
  if (await day.inputValue() !== german(date)) unknown('Zahldatum');
  if (await amount.inputValue() !== euro(cents).replace(/\s*€/, '')) unknown('Betrag der Zahlung');
  return () => dialog.getByRole('button', { name: words, exact: true }).click({ timeout: 10_000 });
}

/** Erfasst einen offenen Eingangsbeleg als privat bezahlt, so wie der Nutzer ihn gesehen und bestätigt hat. */
export async function payPrivately(page: Page, api: Pick<PublicApi, 'get'>, logbook: Logbook, { voucherId, cents, date, trigger }: { voucherId: string; cents: number; date: string; trigger: Trigger }, waitMs = 60_000): Promise<Assigned> {
  const refuse = (why: string): never => { throw new Error(`Nicht als bezahlt erfasst: ${why}`); };
  refuseIfUnclear(logbook, { voucherIds: [voucherId] }, refuse);
  const vouchers = await due(api, [voucherId], -cents, 0, undefined, refuse);
  const click = await openPrivatePayment(page, { id: voucherId, number: vouchers[0]!.number, cents, date });
  return pay(api, logbook, vouchers, { trigger, reason: `Du hast gesagt, dass du ihn privat bezahlt hast. Zahldatum ${german(date)}.`, waitMs }, click);
}
