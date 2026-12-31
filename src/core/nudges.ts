import type { Entry } from './books.ts';
import { dayOf } from './day.ts';

/** Eine Frage, die Belegritter von sich aus stellt. `key` merkt er sich, damit er sie nie zweimal stellt. */
export type Nudge = { key: string; id: string; number?: string } & ({ about: 'overdue'; days: number } | { about: 'accepted' } | { about: 'unanswered'; days: number } | { about: 'taxReceipt' });

export interface NudgeFacts {
  today: string;
  /** Steuervorauszahlungen, zu denen in Lexware noch der Beleg fehlt. */
  taxes?: string[];
  invoices: { id: string; number?: string; openCents: number; daysOverdue: number; receivedCents?: number; creditMissing?: true; reminder?: 'possible' | 'done' }[];
  /** Woraus eine Rechnung werden kann. */
  sources: Entry[];
  transactions: { cents: number; openCents?: number; purpose: string; state: string }[];
}

/** Eine Überweisung braucht ein paar Tage, und bis sie in Lexware steht, vergeht noch einer. */
const graceDays = 7;
const answerDays = 14;
/** Was länger liegt, hat der Nutzer vermutlich längst abgehakt oder anders gelöst. */
const forgottenDays = 90;
const age = (day: string, today: string) => Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);

/** Wonach Belegritter fragen könnte, das Dringendste zuerst: Steuern mit festem Termin, dann Geld, das fehlt, dann Aufträge ohne Rechnung, dann Angebote ohne Antwort. */
export function nudgesFor({ today, taxes = [], invoices, sources, transactions }: NudgeFacts): Nudge[] {
  const received = transactions.filter((t) => t.cents > 0 && t.state !== 'assigned');
  // Liegt das Geld vermutlich schon auf dem Konto, wäre eine Erinnerung peinlich.
  const maybePaid = (i: NudgeFacts['invoices'][number]) => !!i.receivedCents || received.some((t) => (t.openCents ?? t.cents) === i.openCents || (!!i.number && t.purpose.includes(i.number)));
  const quotes = sources.filter((e) => e.type === 'quotation').map((e) => ({ ...e, days: age(e.date ?? dayOf(e.created), today) })).filter((e) => e.days <= forgottenDays).sort((a, b) => b.days - a.days);
  const named = (e: { id: string; number?: string }) => ({ id: e.id, ...(e.number ? { number: e.number } : {}) });
  return [
    ...taxes.map((id) => ({ key: `steuerbeleg:${id}`, id, about: 'taxReceipt' as const })),
    ...invoices.filter((i) => i.reminder === 'possible' && i.daysOverdue >= graceDays && !i.creditMissing && !maybePaid(i)).sort((a, b) => b.openCents - a.openCents).map((i) => ({ key: `overdue:${i.id}`, ...named(i), about: 'overdue' as const, days: i.daysOverdue })),
    ...quotes.filter((e) => e.status === 'accepted').map((e) => ({ key: `accepted:${e.id}`, ...named(e), about: 'accepted' as const })),
    ...quotes.filter((e) => e.status === 'open' && e.days >= answerDays).map((e) => ({ key: `unanswered:${e.id}`, ...named(e), about: 'unanswered' as const, days: e.days })),
  ];
}
