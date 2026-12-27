import type { Rule } from '../core/rules.ts';
import type { About } from '../knowledge/trades.ts';
import type { Paper, Recipient } from './paper.ts';

export type Sender = Pick<Paper, 'supplier' | 'address' | 'iban'>;
/** Ein Beleg der Geschichte. Tage zählen rückwärts ab heute. */
export type Told = Omit<Paper, 'date'> & { daysAgo: number };
export const bill = (sender: Sender, daysAgo: number, number: string, text: string, netCents: number, taxPercent = 19): Told => ({ ...sender, daysAgo, number, positions: [{ text, netCents, taxPercent }] });
export interface PracticeLine { daysAgo: number; name: string; purpose: string; cents: number; account?: string }

/** Was erst nach einer Weile dazukommt, wie im Alltag: Der Nutzer hat etwas gescannt, oder die Bank liefert neue Umsätze. */
export interface Arrival { afterMinutes: number; papers?: Told[]; transactions?: PracticeLine[] }

/** Ein erfundener Betrieb zum Üben, mit allem, was in seinem Lexware steht. */
export interface Business extends Recipient {
  about?: About;
  /** Der Unternehmenstyp wie in Lexware. Ohne Angabe ist es ein Einzelunternehmen. */
  legalForm?: string;
  /** Längst gebucht und bezahlt. */
  booked: { paper: Told; category: string }[];
  /** Gebucht, aber noch nicht bezahlt. */
  unpaid: { paper: Told; category: string }[];
  /** Ungeprüft in Lexware. */
  waiting: Told[];
  /** Liegt im Belegordner. */
  inFolder: Told[];
  /** Steuersatz der eigenen Rechnungen und Angebote. Ohne Angabe 19. */
  salesTax?: number;
  /** Weist als Kleinunternehmer keine Umsatzsteuer aus. */
  smallBusiness?: true;
  /** Weist keine Umsatzsteuer aus, weil seine Leistungen steuerfrei sind. Der Text steht auf jeder Rechnung. */
  taxFree?: string;
  quote: { number: string; customer: string; daysAgo: number; items: { name: string; quantity: number; unit: string; unitCents: number }[] };
  invoices: { id: string; number: string; customer: string; grossCents: number; daysAgo: number; dueDaysAgo: number }[];
  transactions: PracticeLine[];
  /** Das Kassenbuch. Ohne Angabe hat der Betrieb noch keines eröffnet. */
  cash?: { openingCents: number; entries: { daysAgo: number; category: string; note: string; cents: number }[] };
  contacts: string[];
  rules: Rule[];
  later?: Arrival[];
}
