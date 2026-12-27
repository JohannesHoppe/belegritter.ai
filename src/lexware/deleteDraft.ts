import type { Page } from 'playwright-core';
import { euro } from '../core/decide.ts';
import { NeverPressed, permitting } from '../core/neverPress.ts';
import { explain } from '../core/words.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import { viewDraft, type DraftView } from './finishDraft.ts';
import { LexwareError, type PublicApi } from './publicApi.ts';
import { mailNames, salesPaths, type SalesKind } from './sendSales.ts';
import { lookAgain, openLexware, unknown, type Assigned } from './transactions.ts';

type Api = Pick<PublicApi, 'get'>;
const word = 'Löschen';
const steps = 40_000;

/** Ob Lexware den Beleg nicht mehr kennt. Jede andere Störung ist keine Antwort und wird weitergereicht. */
export async function isGone(api: Api, { id, kind }: { id: string; kind: SalesKind }): Promise<boolean> {
  try { await api.get(`/${salesPaths[kind]}/${encodeURIComponent(id)}`); return false; } catch (error) {
    if (error instanceof LexwareError && error.status === 404) return true;
    throw error;
  }
}

/** Löscht einen Entwurf endgültig. Gelöscht wird nur, was noch Entwurf ist und genau so aussieht, wie der Nutzer es vor seinem Ja sah. Die Public API kann nichts löschen, deshalb geht es über die Seite des Belegs. */
export async function deleteDraft(page: Page, api: Api, logbook: Logbook, shown: DraftView, trigger: Trigger & { kind: 'user' }, { waitMs = 60_000 } = {}): Promise<Assigned> {
  const same = async () => { if (JSON.stringify(await viewDraft(api, shown)) !== JSON.stringify(shown)) throw new Error('Nicht gelöscht: Der Entwurf hat sich in Lexware inzwischen geändert. Sag es mir bitte noch einmal, dann zeige ich dir den neuen Stand.'); };
  if (shown.number === '') throw new Error('Dieser Entwurf hat keine Nummer, an der ich ihn sicher erkenne. Lösch ihn bitte selbst in Lexware.');
  await same();
  await page.goto('about:blank');
  await openLexware(page, `/permalink/${salesPaths[shown.kind]}/view/${encodeURIComponent(shown.id)}`);
  const bin = page.locator(`[tooltip="${word}"]`).filter({ visible: true });
  await bin.first().waitFor({ timeout: steps }).catch(() => unknown('Papierkorb des Belegs'));
  if (await bin.count() !== 1) unknown('genau ein Papierkorb');
  // Als ganzes Wort: RE-10 steht auch in RE-101.
  const heading = (await page.locator('h1').filter({ visible: true }).allTextContents()).join(' ').split(/[\s|]+/);
  if (!heading.includes(shown.number)) unknown(`Überschrift mit der Nummer ${shown.number}`);
  await permitting(word, () => bin.click({ timeout: 10_000 }));
  const dialog = page.getByRole('dialog').filter({ hasText: 'Beleg löschen' }).filter({ visible: true }), ok = dialog.getByRole('button', { name: /^ok$/i });
  await ok.waitFor({ timeout: 10_000 }).catch(() => unknown('Frage „Beleg löschen“'));
  await same();
  const entry = logbook.intend({ deleted: { id: shown.id, kind: shown.kind, number: shown.number, lines: shown.lines }, subject: [shown.customer, `${mailNames[shown.kind]} ${shown.number}`, shown.grossCents > 0 && euro(shown.grossCents)].filter(Boolean).join(', '), trigger, reason: 'Von dir bestätigt.' });
  let result: Assigned;
  try {
    await ok.click({ timeout: 10_000 });
    result = await lookAgain(waitMs, 'Lexware führt den Entwurf bisher noch.', async () => ({ outcome: await isGone(api, shown) ? 'done' : 'failed', detail: '' }));
  } catch (error) { result = { outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) }; }
  return logbook.finish(entry, result);
}
