import { numberKey } from './decide.ts';
import { similarCompany } from './rules.ts';

/** Ein Eingangsbeleg, wie er in Lexware liegt, mit allen Namen, unter denen sein Lieferant bekannt ist. */
export interface ReceiptCard { id: string; type: string; status: string; names: string[]; number?: string; date?: string; created: string; grossCents: number; /** Fehlt bei ungeprüften Belegen. */ openCents?: number }
/** `drop` ist derselbe Beleg noch einmal. `keep` bleibt. */
export interface ReceiptPair { drop: ReceiptCard; keep: ReceiptCard }

/** Schon eine Teilzahlung heißt, dass am Beleg etwas hängt. */
const untouched = (c: ReceiptCard) => c.status === 'unchecked' || (['open', 'overdue'].includes(c.status) && c.openCents === c.grossCents);
const rank = (c: ReceiptCard) => (c.status === 'unchecked' ? 2 : untouched(c) ? 1 : 0);
const same = (a: ReceiptCard, b: ReceiptCard) => a.type === b.type && a.grossCents === b.grossCents && !!a.number && !!b.number && numberKey(a.number) === numberKey(b.number) && a.names.some((x) => b.names.some((y) => similarCompany(x, y)));

/**
 * Derselbe Beleg mehrfach: gleicher Lieferant, gleiche Nummer, gleicher Betrag. Ähnliches genügt hier nicht, denn das andere Stück wird gelöscht.
 * Es bleibt der bezahlte vor dem gebuchten vor dem ungebuchten, sonst der ältere. Sind beide bezahlt, gibt es nichts zu löschen.
 */
export function doubledReceipts(cards: ReceiptCard[]): ReceiptPair[] {
  const kept: ReceiptCard[] = [];
  return cards.filter((c) => c.status !== 'voided').toSorted((a, b) => rank(a) - rank(b) || a.created.localeCompare(b.created)).flatMap((c) => {
    const keep = kept.find((k) => same(k, c));
    if (!keep) kept.push(c);
    return keep && untouched(c) ? [{ drop: c, keep }] : [];
  });
}
