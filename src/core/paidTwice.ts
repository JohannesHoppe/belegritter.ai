import type { BankLine } from './bankFile.ts';
import { euro } from './decide.ts';
import { german } from './day.ts';
import { fold } from './rules.ts';
import { daysBetween } from './period.ts';

type Row = BankLine & { id: string; state: string; /** Jemand anders hat sie gebucht. */ settled?: true };
/** Zwei Abbuchungen, von denen eine zu viel sein könnte. */
export interface PaidTwice { ids: [string, string]; message: string }

/** Monatlich Wiederkehrendes liegt weiter auseinander. */
const closeDays = 20;
/** Zweimal für 15 € am selben Automaten ist Alltag. */
const fromCents = 10_000;
/** Rechnungsnummern und Monate im Verwendungszweck. Stehen dort zwei verschiedene, sind es zwei Rechnungen. */
const numbers = (purpose: string) => (purpose.match(/\d+/g) ?? []).join(' ');

/**
 * Derselbe Empfänger bekam in kurzem Abstand zweimal denselben Betrag, und mindestens eine der beiden Zahlungen ist noch ungeklärt. Sobald beide zugeordnet oder abgehakt sind, ist auch das geklärt.
 * Wer öfter als zweimal so kurz hintereinander bezahlt wird, bekommt sein Geld wohl wöchentlich.
 */
export function findPaidTwice(rows: Row[]): PaidTwice[] {
  const groups = Map.groupBy(rows.filter((r) => r.cents <= -fromCents && r.name), (r) => `${fold(r.name)}\n${r.cents}`);
  return [...groups.values()].flatMap((group) => {
    const sorted = group.toSorted((a, b) => a.date.localeCompare(b.date));
    const close = sorted.flatMap((second, i) => { const first = sorted[i - 1]; return first && daysBetween(first.date, second.date) <= closeDays ? [[first, second] as const] : []; });
    const [pair] = close;
    if (!pair || close.length > 1) return [];
    const [first, second] = pair;
    if (numbers(first.purpose) !== numbers(second.purpose) || [first, second].every((r) => r.state === 'assigned' || r.settled)) return [];
    const when = first.date === second.date ? `am ${german(first.date)} zweimal` : `am ${german(first.date)} und am ${german(second.date)} jeweils`;
    return [{ ids: [first.id, second.id], message: `An ${second.name} gingen ${when} ${euro(-second.cents)}. Ist das doppelt bezahlt?` }];
  });
}
