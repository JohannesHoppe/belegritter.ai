import type { Page } from 'playwright-core';
import { NeverPressed } from '../core/neverPress.ts';
import { explain } from '../core/words.ts';
import type { Logbook, QuoteMarked, Trigger } from '../storage/logbook.ts';
import type { PublicApi } from './publicApi.ts';
import { lookAgain, openLexware, unknown, type Assigned } from './transactions.ts';

export type QuoteAnswer = QuoteMarked['marked']['as'];
const words: Record<QuoteAnswer, string> = { accepted: 'Als angenommen markieren', rejected: 'Als abgelehnt markieren' };

/** Trägt am Angebot ein, was der Kunde geantwortet hat. Das kann nur die Oberfläche, nicht die Public API. */
export async function markQuote(page: Page, api: Pick<PublicApi, 'get'>, logbook: Logbook, { id, number, customer, as }: { id: string; number: string; customer: string; as: QuoteAnswer }, trigger: Trigger, waitMs = 60_000): Promise<Assigned> {
  const status = async () => (await api.get<{ voucherStatus: string }>(`/quotations/${encodeURIComponent(id)}`)).voucherStatus, before = await status();
  if (before === as) throw new Error(`Nicht geändert: Das Angebot ist schon als ${as === 'accepted' ? 'angenommen' : 'abgelehnt'} eingetragen.`);
  if (before === 'draft') throw new Error('Nicht geändert: Das Angebot ist noch ein Entwurf.');
  await page.goto('about:blank');
  await openLexware(page, `/permalink/quotations/view/${encodeURIComponent(id)}`);
  await page.locator('h1').filter({ hasText: number }).first().waitFor({ timeout: 30_000 }).catch(() => unknown(`Überschrift mit der Nummer ${number}`));
  const menu = page.locator('a.btn-link.dropdown-toggle').filter({ visible: true }).last(), mark = page.getByText(words[as], { exact: true }).filter({ visible: true }).first();
  await menu.waitFor({ timeout: 30_000 }).catch(() => unknown('Menü am Angebot'));
  // „Angenommen“ ist je nach Stand der große Knopf, das andere steht im Menü daneben.
  if (!(await mark.isVisible())) await menu.click({ timeout: 10_000 });
  await mark.waitFor({ timeout: 10_000 }).catch(() => unknown(`„${words[as]}“ am Angebot`));
  const entry = logbook.intend({ marked: { id, number, as }, subject: `Angebot ${number}, ${customer}`, trigger, reason: 'Von dir bestätigt.' });
  let result: Assigned;
  try {
    await mark.click({ timeout: 10_000 });
    result = await lookAgain(waitMs, 'Am Angebot steht bisher noch der alte Stand.', async () => ({ outcome: await status() === as ? 'done' : 'failed', detail: '' }));
  } catch (error) { result = { outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) }; }
  return logbook.finish(entry, result);
}
