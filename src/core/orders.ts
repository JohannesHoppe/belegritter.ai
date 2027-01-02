import type { MealFacts } from './mealAllowance.ts';
import type { OwnReceipt } from './ownReceipt.ts';
import type { Tax } from './withoutReceipt.ts';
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
import type { PaymentTerms, Performed, SalesWish } from './salesDraft.ts';
import type { ReturnKind } from './returned.ts';
import type { SeriesWish } from './series.ts';
import type { StandingWish } from './standing.ts';
import type { Takings } from './takings.ts';
import type { TripFacts } from './trip.ts';

/** Woran der Nutzer einen Beleg, eine Zahlung oder einen Kontakt festmacht. Was fehlt, ist egal. */
export interface Which {
  name?: string;
  /** Beleg- oder Kundennummer. Passt keine dazu, wird nichts gefunden. */
  number?: string;
  /** `JJJJ-MM-TT` oder `MM-TT` */
  day?: string;
  cents?: number[];
  newest?: true;
}
type Nothing = Record<never, never>;
type OneMonth = { /** Ohne Angabe der letzte Monat. */ period?: Period };
type Contact = { facts: ContactFacts; /** Steht die Anschrift nicht dabei, kommt sie aus dem Impressum dieser Webseite. */ site?: string };

/** Was jedes Kommando braucht, in festen Feldern. Der Assistent füllt sie über seine Werkzeuge. Kein Code liest sie aus einem Satz. */
interface Fields {
  help: Nothing; status: Nothing; openQuestions: Nothing; notes: { name?: string };
  fetchFromBank: Nothing; readTransactions: Nothing; searchMail: Nothing; searchAmazon: Nothing; checkBooks: Nothing; previewReceipts: Nothing; suggestRules: Nothing;
  uploadReceipts: Nothing; bookReceipts: Nothing; linkTransactions: Nothing; reviewBookings: Nothing;
  show: Which & { kind: 'document' | 'transaction'; /** Die Arten der Belegliste von Lexware. */ types?: string[]; drafts?: true; period?: Period; /** Der Assistent sieht nur selbst nach. Dann springt beim Nutzer kein Fenster auf. */ quiet?: true };
  openInvoices: { name?: string }; prepareTransfers: { name?: string }; unpaidBills: { name?: string };
  readMonth: OneMonth; exportMonth: OneMonth; prepareVat: OneMonth; fetchBwa: OneMonth;
  sumPeriod: { period: Period; name?: string; /** Nur Ausgaben dieser Buchungskategorie. */ category?: string };
  collectBinder: { period?: Period; kind: 'expenses' | 'income' | 'all'; name?: string; category?: string };
  recallWork: { days?: Days; /** Nur, was ohne Rückfrage geschah. */ alone: boolean };
  explainBooking: Which;
  splitPrivate: Which; /** `cents` sind die Zinsen, die Tilgung ist der Rest der Rate. */ splitLoan: Which; release: Which & { /** Die Zahlung, an der der Knopf steht. */ id?: string }; /** `numbers` sind die Nummern der Belege, alles andere meint die Zahlung. */ linkPayment: Omit<Which, 'number'> & { numbers: string[]; /** Was fehlt, ist Skonto, der Beleg ist damit ganz bezahlt. */ discount?: true }; paidPrivately: { receipts?: Which[] }; complain: Which;
  /** Hält fest, was der Nutzer zu einer Zahlung sagt, nur auf diesem Rechner. `settled`: Jemand anders hat sie gebucht. `until`: alle bis zu diesem Tag. */
  remarkPayment: Which & { text: string; settled?: true; until?: string; back?: true; /** Die Zahlung, an der der Knopf steht. */ id?: string };
  hideTransaction: Which & { back?: true; doubled?: true; private?: true };
  addContact: Contact & { name?: string; role?: 'customer' | 'vendor'; person?: { salutation?: string } };
  editContact: Which & Contact;
  archiveContact: Which & { back?: boolean; doubled?: true };
  rebook: Which & { category: string; /** Nur bei einem Geschäftsessen. */ meal?: { occasion: string; guests: string } };
  /** Mit Namen nur die Zahlungen von oder an ihn. */
  confirmPayments: { name?: string };
  bookTogether: { as?: 'fees' | 'private' | 'tax'; /** Welche Steuer. Ohne sie zählt der Verwendungszweck. */ tax?: Tax; name?: string; /** Statt `name`, wenn es mehrere sind. */ names?: string[]; days?: Days };
  bookTransit: Which & { private?: true; withdrawn?: true; cash?: { direction?: 'out' | 'in' } };
  bookPayout: { /** Belegnummern aus der Auszahlung. */ numbers: string[]; /** Der Nutzer hat die Abrechnung eingefügt. Sie bleibt auf diesem Rechner, denn darin stehen fremde Kunden. */ pasted?: true; day?: string; cents?: number; provider?: string; tax?: FeeTax };
  bookTrip: { facts: TripFacts; /** Warum es keine solche Fahrt ist. */ no?: string };
  bookMeals: { facts: MealFacts; /** Warum es dafür keine Pauschale gibt. */ no?: string };
  ownReceipt: { own: OwnReceipt; category: string };
  taxReceipt: Nothing;
  reviewTaxes: { period: Period }; showOutlook: Nothing;
  bookTakings: { takings: Takings };
  /** `why` geht als Grund an Lexware. */
  cancelCash: Which & { on?: string; why?: string };
  cashEntry: Which & { move: CashWish; /** `JJJJ-MM-TT` */ on?: string };
  checkBalance: { month?: string; actualCents?: number; /** Name des Kontos oder „Kasse“. Ohne ihn alle. */ account?: string };
  showCash: { days?: Period };
  readCompany: object;
  settleReturn: Which & { kind: ReturnKind };
  draftStanding: { wish: StandingWish };
  newRule: { rule: Rule; /** Wortlaut der Regel, an deren Stelle sie tritt. */ replaces?: string; /** Weitere Regeln aus demselben Satz. Ein Ja gilt für alle. */ more?: { rule: Rule; replaces?: string }[] };
  fixRule: { name?: string; category: string };
  remember: { text: string };
  draftSales: { wish: SalesWish };
  changeDraft: { id: string; kind: SalesWish['kind']; version: number; fields: ItemsWish };
  cancelInvoice: Which & { reason: string }; writeOff: Which & { reason: string }; /** Was der Kunde zu einem Angebot gesagt hat. */ markQuote: Which & { as: 'accepted' | 'rejected' };
  creditInvoice: Which;
  sendDocument: Which & { types: string[]; what: string; /** Eine Mahnung oder Erinnerung. */ letter?: true };
  draftLikeLast: Contact & Performed & { kind: SalesWish['kind']; customer?: string; isNew: boolean; like?: string; changes?: NamedItemsWish };
  invoiceFromQuote: Which & Performed & { /** So viele einzelne Termine hat der Nutzer genannt. */ sessions?: number; terms?: PaymentTerms; target: Target; from?: Origin | 'deliverynote'; changes?: NamedItemsWish };
  furtherDocument: Which & { target: Target; from?: Origin | 'deliverynote'; changes?: NamedItemsWish };
  finishDraft: Which & { types: string[] };
  deleteDraft: Which & { types: string[] };
  deleteReceipt: Which;
  undoPrivate: Which;
  downPayment: Which & { wish: DownPaymentWish };
  closingInvoice: Which;
  seriesInvoice: Which & { wish: SeriesWish }; /** Ohne `next` wird die Serie angehalten. */ changeSeries: Which & { next?: string };
  remind: Which & { wish: ReminderWish };
  taxNumber: { number: string };
}
export type OrderName = CommandName | 'taxNumber';
/** Ein Auftrag. `said` sind die Worte des Nutzers, sie stehen später im Logbuch. `unseen`: Nur der Assistent bekommt die Auskunft, der Nutzer sieht erst dessen Antwort. */
export type OrderOf<K extends OrderName> = { command: K; said: string; unseen?: true } & Fields[K];
export type Order = { [K in OrderName]: OrderOf<K> }[OrderName];

/** Lässt weg, was niemand angegeben hat. */
export const given = <T extends object>(fields: T): { [K in keyof T]?: Exclude<T[K], undefined> } => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };

/** Kommandos ohne weitere Angaben. Nur sie stehen auf Knöpfen und laufen auch ohne Assistenten. */
export const pressable = ['openQuestions', 'uploadReceipts', 'bookReceipts', 'previewReceipts', 'readTransactions', 'linkTransactions', 'searchMail', 'searchAmazon', 'openInvoices', 'unpaidBills', 'readMonth', 'fetchBwa', 'prepareVat', 'exportMonth', 'suggestRules', 'checkBooks', 'reviewBookings'] as const satisfies CommandName[];
export type PressName = (typeof pressable)[number];
