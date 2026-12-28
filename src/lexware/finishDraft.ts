import type { Page } from 'playwright-core';
import { euro } from '../core/decide.ts';
import { brokenOff, permitting } from '../core/neverPress.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import { appears, following } from './loading.ts';
import { itemAmount, itemLines, totalsIn, type FullSales, type PricedItem } from './salesItems.ts';
import type { PublicApi } from './publicApi.ts';
import { mailNames, salesPaths, type SalesKind } from './sendSales.ts';
import { lookAgain, openLexware, unknown, type Assigned } from './transactions.ts';

type Api = Pick<PublicApi, 'get'>;
interface Draft { voucherStatus: string; voucherNumber?: string; version: number; address?: { name?: string }; lineItems: PricedItem[]; taxConditions?: FullSales['taxConditions']; totalPrice?: FullSales['totalPrice'] }
/** Ein Entwurf, wie der Nutzer ihn vor dem Ja sieht. */
export interface DraftView { id: string; kind: SalesKind; number: string; customer: string; /** Ein Lieferschein nennt keine Beträge, dort steht 0. */ grossCents: number; version: number; lines: string[]; /** Rabatt, Netto und Steuer. */ totals: string[] }
/** Was Lexware vor dem Abschließen bemängelt: Angaben zum eigenen Betrieb oder für eine E-Rechnung an einen Firmenkunden. */
export type Lack = 'details' | 'eInvoice';
export interface Finished extends Assigned { number?: string; /** Nicht abgeschlossen, weil etwas fehlt. Ob es trotzdem sein soll, entscheidet der Nutzer. */ lacks?: Lack[] }

const read = (api: Api, { id, kind }: Pick<DraftView, 'id' | 'kind'>) => api.get<Draft>(`/${salesPaths[kind]}/${encodeURIComponent(id)}`);
const viewOf = ({ id, kind }: Pick<DraftView, 'id' | 'kind'>, { voucherNumber = '', address, version, lineItems, taxConditions, totalPrice }: Draft): DraftView => ({
  id, kind, number: voucherNumber, customer: address?.name ?? '', version, grossCents: Math.round((totalPrice?.totalGrossAmount ?? 0) * 100),
  lines: kind === 'deliveryNote' ? lineItems.filter((i) => i.type !== 'text').map(itemAmount) : itemLines(lineItems),
  totals: kind !== 'deliveryNote' && taxConditions && totalPrice ? totalsIn({ lineItems, taxConditions, totalPrice }) : [],
});

export async function viewDraft(api: Api, order: Pick<DraftView, 'id' | 'kind'>): Promise<DraftView> {
  const draft = await read(api, order);
  if (draft.voucherStatus !== 'draft') throw new Error('Das ist kein Entwurf mehr, sondern schon fertig.');
  return viewOf(order, draft);
}

const save = 'Abschließen + speichern';
const steps = 40_000;

/**
 * Schließt einen Entwurf ab, ohne ihn zu verschicken. Die Public API kann das nur beim Anlegen, deshalb geht es über das Formular und seine Vorschau.
 * Bemängelt Lexware dort etwas, das nicht in `despite` steht, bleibt der Entwurf ein Entwurf.
 */
export async function finishDraft(page: Page, api: Api, logbook: Logbook, shown: DraftView, despite: Lack[], trigger: Trigger & { kind: 'user' }, { waitMs = 60_000, settleMs = 6000, own = { saved: false } }: { waitMs?: number; settleMs?: number; /** Merkt sich über einen Neuanfang hinweg, dass Belegritter selbst gespeichert hat. */ own?: { saved: boolean } } = {}): Promise<Finished> {
  const same = (now: DraftView) => JSON.stringify([now.customer, now.grossCents, now.lines]) === JSON.stringify([shown.customer, shown.grossCents, shown.lines]);
  const changed = (): never => { throw new Error('Nicht abgeschlossen: Der Entwurf hat sich in Lexware inzwischen geändert. Sag es mir bitte noch einmal, dann zeige ich dir den neuen Stand.'); };
  const before = await viewDraft(api, shown);
  // Die Vorschau speichert den Entwurf und zählt dabei die Version hoch.
  if ((!own.saved && before.version !== shown.version) || !same(before)) changed();

  await page.goto('about:blank');
  await openLexware(page, `/permalink/${salesPaths[shown.kind]}/edit/${encodeURIComponent(shown.id)}`);
  const button = (name: RegExp) => page.getByRole('button', { name }).filter({ visible: true }).first();
  const next = button(/^weiter zur vorschau$/i), withoutEInvoice = button(/^weiter ohne e-rechnung$/i), later = button(/^mache ich später$/i), others = button(/^select merge strategy$/i);
  await next.waitFor({ timeout: steps }).catch(() => unknown('Knopf „Weiter zur Vorschau“'));
  // Aus diesen beiden Auskünften macht Lexware den Kasten mit den fehlenden Angaben. Bei einem vollständigen Betrieb fragt die Seite nicht jedes Mal.
  const checks = following(page, ({ pathname }) => /\/(firstTimeUseSettings\/?|company-operational-status)$/.test(pathname));
  // Speichert den Entwurf noch einmal so, wie er ist, und zeigt ihn.
  own.saved = true;
  await permitting('Weiter zur Vorschau', () => next.click({ timeout: 10_000 }));
  const lacks = new Set<Lack>(), refused = () => [...lacks].some((l) => !despite.includes(l));
  await withoutEInvoice.or(others).first().waitFor({ timeout: steps }).catch(() => unknown('Vorschau des Entwurfs'));
  if (await withoutEInvoice.isVisible()) {
    lacks.add('eInvoice');
    if (refused()) return { outcome: 'failed', detail: '', lacks: [...lacks] };
    await withoutEInvoice.click({ timeout: 10_000 });
    await others.waitFor({ timeout: steps }).catch(() => unknown('Vorschau des Entwurfs'));
  }
  // Fehlen Angaben zum Betrieb, steht das in einem Kasten. Beim ersten Mal fragt Lexware zusätzlich in einem Fenster.
  const box = page.getByText(/fehlen noch .{0,30}angaben/i).filter({ visible: true }).first();
  const complains = box.or(later);
  // Bleibt der Kasten aus, zählt das erst, wenn Lexware die Antwort auch bekommen hat.
  if (!await appears(complains, settleMs) && await checks.settled().catch((cause: unknown) => { throw new Error('Nicht abgeschlossen: Lexware sagt gerade nicht, ob noch Angaben fehlen. Versuch es bitte in ein paar Minuten noch einmal.', { cause }); })) await appears(complains);
  checks.stop();
  if (await box.isVisible() || await later.isVisible()) lacks.add('details');
  if (refused()) return { outcome: 'failed', detail: '', lacks: [...lacks] };
  if (await later.isVisible()) await later.click({ timeout: 10_000 });
  const ready = await viewDraft(api, shown);
  if (!same(ready)) changed();

  // Der große Knopf merkt sich die letzte Wahl des Nutzers, etwa „Per E-Mail senden“. Dann steht das reine Speichern im Menü daneben. Gedrückt wird nur, was wörtlich so heißt.
  const words = /^abschlie(ß|ss)en \+ speichern$/i, main = button(words);
  let press = main;
  if (!await main.isVisible()) {
    await others.click({ timeout: 10_000 });
    press = page.getByRole('menuitem', { name: words });
    await press.waitFor({ timeout: 10_000 }).catch(() => unknown(`Eintrag „${save}“`));
  }
  const entry = logbook.intend({ finished: { id: shown.id, kind: shown.kind }, subject: [shown.customer, mailNames[shown.kind], shown.grossCents > 0 && euro(shown.grossCents)].filter(Boolean).join(', '), trigger, reason: 'Von dir bestätigt.' });
  let result: Assigned, number = '';
  try {
    await permitting(save, () => press.click({ timeout: 10_000 }));
    result = await lookAgain(waitMs, 'Lexware führt den Beleg bisher noch als Entwurf.', async () => {
      const now = await read(api, shown);
      if (now.voucherStatus === 'draft') return { outcome: 'failed', detail: '' };
      number = now.voucherNumber ?? '';
      return same(viewOf(shown, now)) ? { outcome: 'done', detail: '' } : { outcome: 'unclear', detail: 'Der Beleg ist abgeschlossen, sieht aber anders aus als vorher. Sieh ihn dir bitte in Lexware an.' };
    });
  } catch (error) { result = brokenOff(error); }
  result = await logbook.finish(entry, result);
  return { ...result, ...(number ? { number } : {}) };
}
