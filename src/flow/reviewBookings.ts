import { isDeepStrictEqual } from 'node:util';
import { decide, type Share } from '../core/decide.ts';
import type { Entry } from '../core/books.ts';
import { readState } from '../lexware/bookVoucher.ts';
import { readEntries } from '../lexware/readBooks.ts';
import type { LogEntry } from '../storage/logbook.ts';
import { receiptFrom, type Flow } from './processReceipts.ts';

export interface Review {
  /** So viele Rückfragen zu früheren Buchungen sind jetzt offen. */
  asked: number;
  /** Anders gebucht als nach den heutigen Regeln, aber in Lexware gesperrt, weil schon bezahlt. */
  locked: string[];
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
  const { companyName } = await api.get<{ companyName: string }>('/profile');
  const entries = new Map((await readEntries(api)).map((e): [string, Entry] => [e.id, e]));
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const review: Review = { asked: 0, locked: [], unread: 0 };
  const asked = new Set<string>();
  for (const booking of latestBookings(logbook.list())) {
    mayContinue();
    const entry = entries.get(booking.voucherId);
    if (!entry) continue;
    const text = texts.ofVoucher(entry.id);
    if (text === undefined) { review.unread++; continue; }
    const receipt = receiptFrom(entry, text, companyName);
    const { shares, contact } = decide(receipt, { rules: rules.list().map((r) => r.rule), booked: [], today });
    if (same(shares, booking.after.items)) continue;
    const { state } = await readState(api, entry.id, categories);
    if (!same(state.items, booking.after.items)) continue;
    if (state.status !== 'open') { review.locked.push(booking.subject); continue; }
    const decision = { action: 'ask' as const, shares, ...(contact !== undefined ? { contact } : {}), corrects: booking.id, questions: [{ reason: 'correction' as const, message: explain(booking, shares) }] };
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
function latestBookings(log: ReturnType<Flow['logbook']['list']>): LogEntry[] {
  const latest = new Map<string, LogEntry>();
  for (const e of log) if ('voucherId' in e && e.outcome === 'done' && !isDeepStrictEqual(e.before.items, e.after.items)) latest.set(e.voucherId, e);
  return [...latest.values()];
}

function explain(booking: LogEntry, shares: Share[]): string {
  const was = `Gebucht ist der Beleg als ${names(booking.after.items)}${booking.trigger.kind === 'rule' ? `, nach deiner damaligen Regel ${booking.trigger.rules.map((r) => `„${r.text}“`).join(' und ')}` : ''}.`;
  return shares.length === 0 ? `${was} Nach deinen heutigen Regeln wüsste ich dafür keine Kategorie.` : `${was} Nach deinen heutigen Regeln wäre es ${names(shares)}.`;
}
