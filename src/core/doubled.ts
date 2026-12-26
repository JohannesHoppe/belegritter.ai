import type { BankLine } from './bankFile.ts';
import { fold } from './rules.ts';

type Row = BankLine & { id: string; account: string; state: 'open' | 'suggested' | 'partial' | 'assigned' };
/** Von zwei gleichen Umsätzen bleibt `keep` stehen. */
export interface Double<T extends Row = Row> { hide: T; keep: T }

/** Woran schon etwas hängt, bleibt stehen, danach das mit einem Vorschlag von Lexware. */
const rank = { assigned: 0, partial: 1, suggested: 2, open: 3 };
/**
 * Umsätze, die auf demselben Konto mehrfach stehen: gleicher Tag, Betrag und Name. Der Zweck darf nur abweichen (`loose`), wenn der Nutzer den Umsatz genannt hat, denn Bank und Datei schreiben ihn manchmal verschieden.
 * Sind mehrere davon schon zugeordnet, lässt sich nur der Rest ausblenden. `stuck` zählt diese überzähligen.
 */
export function findDoubles<T extends Row>(rows: T[], loose = false): { doubles: Double<T>[]; stuck: T[] } {
  const groups = Map.groupBy(rows, (r) => [r.account, r.date, r.cents, fold(r.name), ...(loose ? [] : [fold(r.purpose)])].join('\n'));
  const doubles: Double<T>[] = [], stuck: T[] = [];
  for (const group of groups.values()) {
    const [keep, ...rest] = group.toSorted((a, b) => rank[a.state] - rank[b.state]);
    for (const row of rest) if (rank[row.state] > 1) doubles.push({ hide: row, keep: keep! }); else stuck.push(row);
  }
  return { doubles, stuck };
}

const notNow = /(?<!\p{L})(?:regel|merk|notier|warum|wieso)/iu;
const other = /(?<!\p{L})(?:beleg|rechnung|bezahlt|überwiesen|abgebucht)/iu;
const hiding = /(?<!\p{L})(?:ausblend|ausgeblendet|auszublenden|blende?(?!\p{L}).*(?<!\p{L})aus(?!\p{L}))/iu;
const again = /(?<!\p{L})(?:einblend|einzublenden|blende?(?!\p{L}).*(?<!\p{L})(?:wieder )?ein[.!]?$)/iu;
const doubled = /(?<!\p{L})(?:doppelt|zweimal|zwei mal)/iu;
export const saysDoubled = (text: string): boolean => doubled.test(text);
/** Will der Nutzer Ausgeblendetes zurück? */
export const wantsBack = (text: string): boolean => again.test(text.trim());
/** Kleine Modelle halten „doppelt“ für eine doppelte Zahlung, die zurückgehen soll. */
export const meansHide = (text: string): boolean => !text.trim().endsWith('?') && !notNow.test(text) && (hiding.test(text) || wantsBack(text) || (!other.test(text) && /umsatz|umsätze/iu.test(text) && saysDoubled(text)));
