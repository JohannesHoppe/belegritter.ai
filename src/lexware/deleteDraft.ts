import type { Page } from 'playwright-core';
import { euro } from '../core/decide.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import { deleteDocument } from './bin.ts';
import { viewDraft, type DraftView } from './finishDraft.ts';
import type { PublicApi } from './publicApi.ts';
import { mailNames } from './sendSales.ts';
import type { Assigned } from './transactions.ts';

/** Löscht einen Entwurf endgültig. Gelöscht wird nur, was noch Entwurf ist und genau so aussieht, wie der Nutzer es vor seinem Ja sah. */
export async function deleteDraft(page: Page, api: Pick<PublicApi, 'get'>, logbook: Logbook, shown: DraftView, trigger: Trigger & { kind: 'user' }, { waitMs = 60_000 } = {}): Promise<Assigned> {
  const { id, kind, number, lines, customer, grossCents } = shown;
  if (number === '') throw new Error('Dieser Entwurf hat keine Nummer, an der ich ihn sicher erkenne. Lösch ihn bitte selbst in Lexware.');
  const unchanged = async () => { if (JSON.stringify(await viewDraft(api, shown)) !== JSON.stringify(shown)) throw new Error('Nicht gelöscht: Der Entwurf hat sich in Lexware inzwischen geändert. Sag es mir bitte noch einmal, dann zeige ich dir den neuen Stand.'); };
  return deleteDocument(page, api, logbook, shown, unchanged, { deleted: { id, kind, number, lines }, subject: [customer, `${mailNames[kind]} ${number}`, grossCents > 0 && euro(grossCents)].filter(Boolean).join(', '), trigger, reason: 'Von dir bestätigt.' }, waitMs);
}
