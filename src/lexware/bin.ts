import type { Page } from 'playwright-core';
import { NeverPressed, permitting } from '../core/neverPress.ts';
import { explain } from '../core/words.ts';
import type { DeletedDocument, Logbook } from '../storage/logbook.ts';
import { LexwareError, type PublicApi } from './publicApi.ts';
import { salesPaths, type SalesKind } from './sendSales.ts';
import { lookAgain, openLexware, unknown, type Assigned } from './transactions.ts';

type Api = Pick<PublicApi, 'get'>;
/** `receipt` ist ein Eingangsbeleg. */
export type Deletable = SalesKind | 'receipt';
const word = 'Löschen';
const steps = 40_000;
const pathOf = ({ id, kind }: { id: string; kind: Deletable }, view = '') => `${kind === 'receipt' ? 'vouchers' : salesPaths[kind]}${view}/${encodeURIComponent(id)}`;

/** Ob Lexware den Beleg nicht mehr kennt. Jede andere Störung ist keine Antwort und wird weitergereicht. */
export async function isGone(api: Api, what: { id: string; kind: Deletable }): Promise<boolean> {
  try { await api.get(`/${pathOf(what)}`); return false; } catch (error) {
    if (error instanceof LexwareError && error.status === 404) return true;
    throw error;
  }
}

/**
 * Drückt den Papierkorb auf der Seite eines Belegs und sieht danach nach. Die Public API kann nichts löschen.
 * `unchanged` wirft, wenn der Beleg nicht mehr so aussieht, wie der Nutzer ihn vor seinem Ja sah. Es läuft am Anfang und unmittelbar vor dem letzten Klick.
 */
export async function deleteDocument(page: Page, api: Api, logbook: Logbook, what: { id: string; kind: Deletable; number: string }, unchanged: () => Promise<void>, intent: DeletedDocument, waitMs: number): Promise<Assigned> {
  await unchanged();
  await page.goto('about:blank');
  await openLexware(page, `/permalink/${pathOf(what, '/view')}`);
  const bin = page.locator(`[tooltip="${word}"]`).filter({ visible: true });
  await bin.first().waitFor({ timeout: steps }).catch(() => unknown('Papierkorb des Belegs'));
  if (await bin.count() !== 1) unknown('genau ein Papierkorb');
  if (!page.url().includes(what.id)) unknown('Seite genau dieses Belegs');
  // Dahinter kann noch ein Wort stehen, etwa „archiviert“. RE-10 steht aber auch in RE-101.
  const heading = (await page.locator('h1').filter({ visible: true }).allTextContents()).join(' ').replace(/\s+/g, ' ').split('|').at(-1)!.trim();
  if (what.number && !`${heading} `.startsWith(`${what.number.replace(/\s+/g, ' ').trim()} `)) unknown(`Überschrift mit der Nummer ${what.number}`);
  await permitting(word, () => bin.click({ timeout: 10_000 }));
  const dialog = page.getByRole('dialog').filter({ hasText: 'Beleg löschen' }).filter({ visible: true }), ok = dialog.getByRole('button', { name: /^ok$/i });
  await ok.waitFor({ timeout: 10_000 }).catch(() => unknown('Frage „Beleg löschen“'));
  await unchanged();
  const entry = logbook.intend(intent);
  let result: Assigned;
  try {
    await ok.click({ timeout: 10_000 });
    result = await lookAgain(waitMs, 'Lexware führt den Beleg bisher noch.', async () => ({ outcome: await isGone(api, what) ? 'done' : 'failed', detail: '' }));
  } catch (error) { result = { outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) }; }
  return logbook.finish(entry, result);
}
