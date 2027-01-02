import type { Page } from 'playwright-core';
import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import type { PublicApi } from './publicApi.ts';
import { due, openAnew, pay, refuseIfUnclear, unknown, type Assigned } from './transactions.ts';

const words = 'Forderung ausbuchen', longest = 255;

/** Bucht aus, was an einer eigenen Rechnung noch offen ist und nicht mehr bezahlt wird. Lexware führt sie danach als bezahlt, mit dem Vermerk „uneinbringlich“. */
export async function writeOff(page: Page, api: Pick<PublicApi, 'get'>, logbook: Logbook, { id, openCents, why, date, trigger }: { id: string; openCents: number; why: string; date: string; trigger: Trigger }, waitMs = 60_000): Promise<Assigned> {
  const refuse = (text: string): never => { throw new Error(`Nicht ausgebucht: ${text}`); };
  refuseIfUnclear(logbook, { voucherIds: [id] }, refuse);
  const vouchers = await due(api, [id], openCents, 0, undefined, refuse), { number } = vouchers[0]!;
  await openAnew(page, `/permalink/vouchers/view/${encodeURIComponent(id)}`);
  await page.locator('h1').filter({ hasText: number }).first().waitFor({ timeout: 30_000 }).catch(() => unknown(`Überschrift mit der Nummer ${number}`));
  // Erst wenn dieser Knopf da ist, sind auch die Einträge im Menü daneben geladen.
  await page.getByRole('button', { name: 'Zahlung erfassen', exact: true }).first().waitFor({ timeout: 30_000 }).catch(() => unknown('Knopf „Zahlung erfassen“ an der Rechnung'));
  await page.locator('a.btn-link.dropdown-toggle').filter({ visible: true }).last().click({ timeout: 10_000 }).catch(() => unknown('Menü an der Rechnung'));
  const entry = page.getByText(words, { exact: true }).filter({ visible: true }).first();
  await entry.waitFor({ timeout: 10_000 }).catch(() => refuse('Lexware bietet das bei dieser Rechnung nicht an, etwa bei Bauleistungen nach § 13b. Eine eigene Rechnung gleichst du dann mit einer Gutschrift aus.'));
  await entry.click({ timeout: 10_000 });
  const window = page.frameLocator('iframe[src*="irrecoverablereceivables"]').getByRole('dialog').filter({ hasText: number });
  await window.waitFor({ timeout: 30_000 }).catch(() => unknown(`Fenster „${words}“`));
  // „500,00 €“ steckt auch in „1.500,00 €“.
  const amounts: string[] = (await window.innerText()).replace(/\s/g, ' ').match(/[\d.]+,\d\d €/g) ?? [];
  if (!amounts.includes(euro(openCents).replace(/\s/g, ' '))) refuse('Im Fenster von Lexware steht ein anderer Betrag.');
  const day = window.getByRole('textbox', { name: 'Buchungsdatum' });
  await day.fill(german(date), { timeout: 10_000 });
  await day.press('Tab');
  if (await day.inputValue() !== german(date)) unknown('Buchungsdatum');
  await window.getByRole('textbox', { name: /^Beschreibung/ }).fill(why.slice(0, longest), { timeout: 10_000 });
  return pay(api, logbook, vouchers, { trigger, reason: `Als uneinbringlich ausgebucht: ${why}`, waitMs }, () => window.getByRole('button', { name: /^ausbuchen$/i }).click({ timeout: 10_000 }));
}
