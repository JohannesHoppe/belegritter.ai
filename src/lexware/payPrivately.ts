import type { Page } from 'playwright-core';
import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import type { PublicApi } from './publicApi.ts';
import { permitting } from '../core/neverPress.ts';
import { readState } from './bookVoucher.ts';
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

/** Eine Zahlung, die jemand von Hand an einem Beleg erfasst hat. */
export interface OwnPayment { voucherId: string; cents: number; date: string }

/** Die private Zahlung an einem Beleg, wenn sie die einzige ist. Zahlungen aus Bank und Kasse gehören zu ihrem Umsatz und werden dort gelöst. */
export async function readOwnPayment(api: Pick<PublicApi, 'get'>, voucherId: string): Promise<OwnPayment | undefined> {
  const { paymentItems: [only, ...more] = [] } = await api.get<{ paymentItems?: { paymentItemType: string; postingDate: string; amount: number }[] }>(`/payments/${encodeURIComponent(voucherId)}`);
  return only?.paymentItemType === 'manualPayment' && more.length === 0 ? { voucherId, cents: Math.round(Math.abs(only.amount) * 100), date: only.postingDate.slice(0, 10) } : undefined;
}

/** Nimmt eine private Zahlung zurück. Der Beleg ist danach wieder offen. */
export async function undoPrivatePayment(page: Page, api: Pick<PublicApi, 'get'>, logbook: Logbook, shown: OwnPayment, trigger: Trigger, waitMs = 60_000): Promise<Assigned> {
  const refuse = (why: string): never => { throw new Error(`Nicht zurückgenommen: ${why}`); }, { voucherId, cents, date } = shown;
  refuseIfUnclear(logbook, { voucherIds: [voucherId] }, refuse);
  const now = await readOwnPayment(api, voucherId), { state, number, name = '' } = await readState(api, voucherId);
  if (now?.cents !== cents || now.date !== date || state.status !== 'paid') refuse('Die Zahlung am Beleg hat sich in Lexware inzwischen geändert.');
  // Eine Teilzahlung hätte einen anderen Weg zurück.
  if (state.grossCents !== cents || !number) return refuse('Diese Zahlung passt nicht genau zum Beleg. Nimm sie bitte in Lexware selbst zurück.');
  await page.goto('about:blank');
  await openLexware(page, `/permalink/vouchers/view/${encodeURIComponent(voucherId)}`);
  const row = page.locator('dl').filter({ hasText: german(date) }).filter({ hasText: euro(cents).replace(/\s*€/, '') }), bin = row.locator('i.grld-icon-trash').filter({ visible: true });
  await bin.first().waitFor({ timeout: 30_000 }).catch(() => unknown('Papierkorb neben der Zahlung'));
  if (await bin.count() !== 1) unknown('genau eine Zahlung am Beleg');
  await page.locator('h1').filter({ hasText: number }).first().waitFor({ timeout: 15_000 }).catch(() => unknown(`Überschrift mit der Nummer ${number}`));
  await permitting('Löschen', () => bin.click({ timeout: 10_000 }));
  const dialog = page.locator('.modal-content').filter({ hasText: 'Zahlung löschen' }).filter({ visible: true }), yes = dialog.getByRole('button', { name: 'Löschen', exact: true });
  await yes.waitFor({ timeout: 10_000 }).catch(() => unknown('Frage „Zahlung löschen“'));
  return pay(api, logbook, [{ id: voucherId, number, name, minus: false, openCents: cents, before: state, after: { ...state, status: 'open' } }], { trigger, reason: `Die private Zahlung vom ${german(date)} hast du zurückgenommen.`, waitMs }, () => permitting('Löschen', () => yes.click({ timeout: 10_000 })));
}
