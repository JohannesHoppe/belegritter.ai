import { isTaxFree, type TaxSettings } from '../core/taxFree.ts';
import { isDeepStrictEqual } from 'node:util';
import { decide, type Share } from '../core/decide.ts';
import { isBusinessMeal, mealMissing, mealOnReceipt } from '../core/businessMeal.ts';
import type { Entry } from '../core/books.ts';
import { applyPrivateRules } from '../core/privatePayments.ts';
import type { Rule } from '../core/rules.ts';
import { readState } from '../lexware/bookVoucher.ts';
import { readEntries } from '../lexware/readBooks.ts';
import type { LogEntry } from '../storage/logbook.ts';
import { receiptFrom, withReading, type Flow } from './processReceipts.ts';

export interface Review {
  /** So viele Rückfragen zu früheren Buchungen sind jetzt offen. */
  asked: number;
  /** Anders gebucht als nach den heutigen Regeln, aber in Lexware gesperrt, weil schon bezahlt. */
  locked: string[];
  /** Zahlungen, die eine frühere Regel als privat gebucht hat und die heutigen nicht mehr. Lösen kann sie nur der Nutzer. */
  payments: string[];
  /** Zu diesen Buchungen fehlt der gelesene Text. */
  unread: number;
}

type Lines = { category: string; taxPercent: number; grossCents: number }[];
const lines = (items: Lines) => items.map(({ category, taxPercent, grossCents }) => ({ category, taxPercent, grossCents: Math.abs(grossCents) }))
  .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
const same = (a: Lines, b: Lines) => isDeepStrictEqual(lines(a), lines(b));
const names = (items: Lines) => [...new Set(items.map((i) => i.category))].join(' und ');

/**
 * Vergleicht, was Belegritter gebucht hat, mit den heutigen Regeln. Wo sie zu etwas anderem kämen, entsteht eine Rückfrage; geändert wird hier nichts.
 * Was der Nutzer inzwischen selbst umgebucht hat, bleibt unberührt.
 */
export async function reviewBookings({ api, rules, questions, logbook, texts, today }: Omit<Flow, 'readFile'>, mayContinue: () => void = () => {}): Promise<Review> {
  const profile = await api.get<{ companyName: string } & TaxSettings>('/profile'), { companyName } = profile;
  const entries = new Map((await readEntries(api)).map((e): [string, Entry] => [e.id, e]));
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const review: Review = { asked: 0, locked: [], payments: nowWrong(logbook, rules.list()), unread: 0 };
  const asked = new Set<string>();
  for (const booking of latestBookings(logbook.list())) {
    mayContinue();
    const entry = entries.get(booking.voucherId);
    if (!entry) continue;
    const text = texts.ofVoucher(entry.id);
    if (text === undefined) { review.unread++; continue; }
    const receipt = withReading(receiptFrom(entry, text, companyName), texts.reading(entry.id));
    const { shares, contact } = decide(receipt, { rules: rules.list().map((r) => r.rule), booked: [], today, taxFree: isTaxFree(profile) });
    if (same(shares, booking.after.items)) continue;
    // Was der Nutzer ohne Regel selbst entschieden hat, stellt keine Regel infrage.
    if (shares.length === 0 && booking.trigger.kind === 'user') continue;
    const { state } = await readState(api, entry.id, categories);
    // Hat der Nutzer die Datei getauscht, sagt der Text der alten nichts mehr über diesen Beleg.
    texts.keepOnly(entry.id, (await api.get<{ files: string[] }>(`/vouchers/${entry.id}`)).files);
    if (texts.ofVoucher(entry.id) !== text) { review.unread++; continue; }
    if (!same(state.items, booking.after.items)) continue;
    if (state.status !== 'open') { review.locked.push(booking.subject); continue; }
    const eaten = shares.some((s) => isBusinessMeal(s.category)) && !state.remark?.trim() && !mealOnReceipt(text);
    const decision = { action: 'ask' as const, shares, ...(contact !== undefined ? { contact } : {}), corrects: booking.id, questions: [{ reason: 'correction' as const, message: explain(booking, shares) }, ...(eaten ? [{ reason: 'meal' as const, message: mealMissing }] : [])] };
    if (questions.wasLeft(receipt)) continue;
    questions.ask(receipt, decision);
    asked.add(entry.id);
    review.asked++;
  }
  // Was nach den heutigen Regeln wieder stimmt, braucht keine Antwort mehr.
  for (const { receipt, decision } of questions.open()) if (decision.corrects !== undefined && !asked.has(receipt.id)) questions.drop(receipt.id);
  return review;
}

/** Je Beleg die letzte gelungene Buchung auf Kategorien. Verknüpfte Zahlungen ändern keine Kategorie und zählen nicht. */
export function latestBookings(log: ReturnType<Flow['logbook']['list']>): LogEntry[] {
  const latest = new Map<string, LogEntry>();
  for (const e of log) if ('voucherId' in e && e.outcome === 'done' && !isDeepStrictEqual(e.before.items, e.after.items)) latest.set(e.voucherId, e);
  return [...latest.values()];
}

function nowWrong(logbook: Flow['logbook'], rules: { id: number; rule: Rule }[]): string[] {
  const released = logbook.released();
  return logbook.list().flatMap((e) => {
    if (!('transaction' in e) || e.outcome !== 'done' || e.trigger.kind !== 'rule' || (released.get(e.transaction.id) ?? 0) > e.id) return [];
    const [today] = applyPrivateRules([e.transaction], [{ kind: 'none', missing: true, message: '' }], rules);
    return today!.kind === 'category' ? [] : [e.subject];
  });
}

function explain(booking: LogEntry, shares: Share[]): string {
  const was = `Gebucht ist der Beleg als ${names(booking.after.items)}${booking.trigger.kind === 'rule' ? `, nach deiner damaligen Regel ${booking.trigger.rules.map((r) => `„${r.text}“`).join(' und ')}` : ''}.`;
  return shares.length === 0 ? `${was} Nach deinen heutigen Regeln wüsste ich dafür keine Kategorie.` : `${was} Nach deinen heutigen Regeln wäre es ${names(shares)}.`;
}
