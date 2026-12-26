import type { ItemsWish, NamedItemsWish } from './applyItems.ts';
import type { CashWish } from './cash.ts';
import type { Origin, Target } from './carryForward.ts';
import type { CommandName } from './commands.ts';
import type { ContactFacts } from './contactFacts.ts';
import type { DownPaymentWish } from './downPayment.ts';
import type { FeeTax } from './payout.ts';
import type { Days, Period } from './period.ts';
import type { ReminderWish } from './reminder.ts';
import type { Rule } from './rules.ts';
import type { SalesWish } from './salesDraft.ts';
import type { SeriesWish } from './series.ts';
import type { StandingWish } from './standing.ts';
import type { TripFacts } from './trip.ts';

/** Woran der Nutzer einen Beleg, eine Zahlung oder einen Kontakt festmacht. Was fehlt, ist egal. */
export interface Which {
  name?: string;
  /** Beleg- oder Kundennummer. Passt keine dazu, wird nichts gefunden. */
  number?: string;
  /** Text, in dem eine Nummer stehen kann. Passt keine dazu, zählt der Name. */
  numberIn?: string;
  /** `JJJJ-MM-TT` oder `MM-TT` */
  day?: string;
  cents?: number[];
  newest?: true;
}
type Nothing = Record<never, never>;
type OneMonth = { /** Ohne Angabe der letzte Monat. */ period?: Period };
type Contact = { facts: ContactFacts; /** Steht die Anschrift nicht dabei, kommt sie aus dem Impressum dieser Webseite. */ site?: string };
/** Ein fertiger Wunsch oder die Frage, die dazu noch offen ist. */
type Asked<T> = T | { unclear: string };

/** Was jedes Kommando braucht, in festen Feldern. Der Assistent füllt sie über seine Werkzeuge, ohne ihn liest `readOrder` sie aus dem Satz. */
interface Fields {
  help: Nothing; status: Nothing; openQuestions: Nothing; notes: { name?: string };
  fetchFromBank: Nothing; readTransactions: Nothing; searchMail: Nothing; searchAmazon: Nothing; checkBooks: Nothing; previewReceipts: Nothing; suggestRules: Nothing;
  uploadReceipts: Nothing; bookReceipts: Nothing; linkTransactions: Nothing; reviewBookings: Nothing;
  show: Which & { kind: 'document' | 'transaction'; /** Die Arten der Belegliste von Lexware. */ types?: string[]; drafts?: true; period?: Period };
  openInvoices: { name?: string }; prepareTransfers: { name?: string };
  readMonth: OneMonth; exportMonth: OneMonth; prepareVat: OneMonth; fetchBwa: OneMonth;
  collectBinder: { period?: Period; kind: 'expenses' | 'income' | 'all'; name?: string; category?: string };
  recallWork: { days?: Days; /** Nur, was ohne Rückfrage geschah. */ alone: boolean };
  explainBooking: Which;
  splitPrivate: Which; release: Which; paidPrivately: Which; complain: Which;
  hideTransaction: Which & { back?: true; doubled?: true; private?: true };
  addContact: Contact & { name?: string; role?: 'customer' | 'vendor'; person?: { salutation?: string } };
  editContact: Which & Contact;
  archiveContact: Which & { back?: boolean; doubled?: true };
  rebook: Which & { /** Worin die neue Kategorie steht. */ to: string; category?: string };
  bookTogether: { as?: 'fees' | 'private'; name?: string; days?: Days };
  bookTransit: Which & { private?: true; withdrawn?: true; cash?: { direction?: 'out' | 'in' } };
  bookPayout: { /** Nummern, Anbieter und Beträge, wie der Nutzer sie nennt, oder die eingefügte Abrechnung. */ told: string[]; day?: string; provider?: string; tax?: FeeTax };
  bookTrip: { facts: TripFacts; /** Warum es keine solche Fahrt ist. */ no?: string };
  cashEntry: Which & { move: CashWish; /** `JJJJ-MM-TT` */ on?: string };
  checkBalance: { /** `where` ist ein Kontoname und kein Satz. Passt er nicht, wird gefragt. */ strict?: true; month?: string; actualCents?: number; /** Worin das Konto genannt ist, das Wichtigste zuerst. */ where: string[]; /** Solange der Betrag noch kommen kann, bleibt das gemerkt. */ keep?: string };
  settleReturn: Which & { /** Worin steht, ob doppelt, zu viel oder Rücklastschrift. */ why: string };
  draftStanding: { wish: Asked<StandingWish> };
  newRule: { rule: Rule } | { text: string };
  fixRule: { name?: string; category?: string; /** Worin die richtige Kategorie steht. */ to: string };
  remember: { text: string };
  draftSales: { wish: SalesWish } | { text: string };
  changeDraft: { id: string; kind: SalesWish['kind']; version: number; fields: ItemsWish } | (Which & { text: string });
  cancelInvoice: Which & { reason: string };
  creditInvoice: Which;
  sendDocument: Which & { types: string[]; what: string; /** Eine Mahnung oder Erinnerung. */ letter?: true };
  draftLikeLast: Contact & { kind: SalesWish['kind']; customer?: string; isNew: boolean; like?: string; changes?: string | NamedItemsWish };
  invoiceFromQuote: Which & { target: Target; from?: Origin | 'deliverynote' };
  furtherDocument: Which & { target: Target; from?: Origin | 'deliverynote' };
  finishDraft: Which & { types: string[] };
  downPayment: Which & { wish: DownPaymentWish };
  closingInvoice: Which;
  seriesInvoice: Which & { wish: Asked<SeriesWish> };
  remind: Which & { wish: Asked<ReminderWish> };
  taxNumber: { number: string };
}
export type OrderName = CommandName | 'taxNumber';
/** Ein Auftrag. `said` sind die Worte des Nutzers, sie stehen später im Logbuch. */
export type OrderOf<K extends OrderName> = { command: K; said: string } & Fields[K];
export type Order = { [K in OrderName]: OrderOf<K> }[OrderName];

/** Lässt weg, was niemand angegeben hat. */
export const given = <T extends object>(fields: T): { [K in keyof T]?: Exclude<T[K], undefined> } => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };
