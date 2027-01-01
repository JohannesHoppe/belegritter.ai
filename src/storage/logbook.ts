import type { OwnReceipt } from '../core/ownReceipt.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { Transfer } from '../core/transfer.ts';
import type { Trip } from '../core/trip.ts';
import type { StandingWish } from '../core/standing.ts';
import type { BankLine } from '../core/bankFile.ts';
import { appendOnly, openDatabase } from './database.ts';
import type { Device } from './questionStore.ts';

/** Was an einem Beleg steht, soweit Belegritter es ändern kann. */
export interface VoucherState { status: string; grossCents: number; /** Was noch zu zahlen ist. Steht nur bei Teilzahlungen, denn sonst sagt es der Stand. */ openCents?: number; /** Kennung des Kontakts oder, beim Sammellieferanten, der Name am Beleg. */ contact: string; number?: string; /** Die Beschreibung am Beleg. */ remark?: string; items: { category: string; taxPercent: number; grossCents: number; taxCents: number }[] }

/** Der Wortlaut der Regel zum Zeitpunkt der Aktion, auch wenn sie später geändert wird. */
export type Trigger = { kind: 'rule'; rules: { id: number; version: number; text: string }[] } | { kind: 'user'; device: Device } | /** Belegritter allein, weil Name, Betrag und Tag eindeutig passten. */ { kind: 'match' };

export interface Intent {
  voucherId: string;
  /** Für Menschen lesbar: „Turmfunk Telekom GmbH, Nr. 0815, 39,90 €“. */
  subject: string;
  before: VoucherState;
  after: VoucherState;
  trigger: Trigger;
  reason: string;
  model?: string;
  /** Der Umsatz, der den Beleg bezahlt. */
  paidBy?: string;
  /** Was von diesem Umsatz danach offen bleibt, mit seinem Vorzeichen. */
  leftCents?: number;
  /** Der Eintrag, den dieser berichtigt. */
  corrects?: number;
}
/** Neue Umsätze auf dem Bankkonto oder Einträge im Kassenbuch. `already` zählt, was genauso schon vorher dort stand. */
export interface Movements { place: 'bank' | 'cash'; subject: string; lines: (BankLine & { already: number })[]; trigger: Trigger; reason: string }
/** Ein Beleg, der als Datei zu Lexware ging. Am Fingerabdruck erkennt Belegritter ihn wieder. */
export interface Upload { file: string; sha256: string; subject: string; trigger: Trigger; reason: string }
/** Ein Umsatz, der ohne Beleg eine Kategorie bekommt, ganz oder zum Teil. Dann bleibt `leftCents` offen. */
export interface Categorized { transaction: BankLine & { id: string }; category: string; partCents?: number; leftCents?: number; subject: string; trigger: Trigger; reason: string }
/** Ein Kontakt entstand oder bekam neue Angaben. Ohne `id` ist er neu. */
export interface ContactEdited { contactEdit: { id?: string; name: string; changes: string[]; /** Der Stand davor. Lexware zählt ihn bei jeder Änderung hoch. */ version?: number }; subject: string; trigger: Trigger; reason: string }
/** Ein Kontakt kam ins Archiv, mit `back` wieder heraus. */
export interface Archiving { archiving: { id: string; name: string; number: string }; back?: true; subject: string; trigger: Trigger; reason: string }
/** Ein ausgeblendeter Umsatz zählt in Lexware nicht mehr mit. `back` heißt, er wurde wieder eingeblendet. */
export interface Hiding { hidden: BankLine & { id: string }; back?: true; subject: string; trigger: Trigger; reason: string }
/** Ein Umsatz, dessen Zuordnungen gelöst werden. `was` nennt sie so, wie Lexware sie zeigte. */
export interface Released { released: BankLine & { id: string }; was: string[]; subject: string; trigger: Trigger; reason: string }
/** Eine Zahlungserinnerung oder Mahnung, die als Entwurf in Lexware liegt. */
export interface Reminder { invoiceId: string; openCents: number; title?: string; /** Was vorher schon an der Rechnung lag. Nur etwas Neues beweist, dass dieses Schreiben ankam. */ known?: string[]; feeCents?: number; subject: string; trigger: Trigger; reason: string }
/** Ein Beleg für einen Kunden, von Belegritter angelegt. */
export interface Sales { salesKind: 'invoice' | 'quotation' | 'orderConfirmation' | 'deliveryNote' | 'creditNote' | 'downPayment' | 'closing' | 'series'; contactId: string; grossCents: number; /** Der Beleg, aus dem dieser entsteht, meist ein Angebot. */ quoteId?: string; /** Die Rechnung, die der Entwurf ersetzt oder berichtigt. */ basedOn?: string; subject: string; trigger: Trigger; reason: string }
/** Eine regelmäßige Ausgabe, als Entwurf eines Dauerbelegs angelegt. */
export interface Standing { standing: StandingWish & { account: string }; subject: string; trigger: Trigger; reason: string }
/** Ein Monat, den Lexware für die Steuerkanzlei als Datei zusammengestellt hat. */
export interface Exported { month: string; subject: string; trigger: Trigger; reason: string }
/** Ein Abruf neuer Umsätze bei der Bank, für die in Lexware ausgewählten Konten. */
export interface BankFetch { bankAccounts: string[]; subject: string; trigger: Trigger; reason: string }
/** Eine Überweisung, die in Lexware als Vorlage am Beleg liegt. Übermittelt wird sie nur vom Nutzer. */
export interface Prepared { preparedFor: string; transfer: Transfer; subject: string; trigger: Trigger; reason: string }
/** Ein Beleg, per E-Mail an den Kunden verschickt, oder die Reklamation einer E-Rechnung beim Lieferanten. */
export interface Mailed { mail: { id: string; kind: 'invoice' | 'quotation' | 'orderConfirmation' | 'deliveryNote' | 'creditNote' | 'dunning' | 'downPayment' | 'complaint'; to: string[]; subject: string; text: string; /** So oft führte Lexware den Beleg davor schon als verschickt. */ before?: number }; subject: string; trigger: Trigger; reason: string }
/** `lines`: die Positionen eines Entwurfs, bei einem doppelten Eingangsbeleg (`receipt`) der, der blieb. Lexware kennt ihn danach nicht mehr, hier lässt es sich noch nachlesen. */
export interface DeletedDocument { deleted: { id: string; kind: string; number: string; lines: string[] }; subject: string; trigger: Trigger; reason: string }
/** Ein Eintrag, der im Kassenbuch storniert wurde. `why` steht als Grund in Lexware. */
export interface CashCancelled { cashCancelled: BankLine & { id: string; why: string }; subject: string; trigger: Trigger; reason: string }
/** Eine Serie, die angehalten wurde oder ab `next` weiterläuft. */
export interface SeriesChanged { seriesChange: { id: string; next?: string }; subject: string; trigger: Trigger; reason: string }
/** Was der Kunde zu einem Angebot gesagt hat, in Lexware am Angebot eingetragen. */
export interface QuoteMarked { marked: { id: string; number: string; as: 'accepted' | 'rejected' }; subject: string; trigger: Trigger; reason: string }
/** Ein Entwurf, abgeschlossen und nicht verschickt. */
export interface FinishedDraft { finished: { id: string; kind: string }; subject: string; trigger: Trigger; reason: string }
/** Positionen, Preise oder Rabatt eines Entwurfs, geändert über das Formular. */
export interface DraftChanged { draftChange: { id: string; kind: 'invoice' | 'quotation'; /** Der Stand davor. Lexware zählt ihn bei jedem Speichern hoch. */ version: number; grossCents: number; beforeCents: number; changes: string[] }; subject: string; trigger: Trigger; reason: string }
/** Eine Rechnung, die in Lexware storniert ist. Das lässt sich nicht zurücknehmen. */
export interface Cancelled { cancelled: { id: string; number: string; /** Der Grund, der in Lexware steht. */ note: string }; subject: string; trigger: Trigger; reason: string }
/** Eine Fahrt mit dem privaten Auto, gebucht als Ausgabe und meist auch als Privateinlage. */
export interface TripBooked { trip: Trip & { number: string }; subject: string; trigger: Trigger; reason: string }
/** Der Beleg zu einer Steuervorauszahlung. */
export interface TaxBooked { taxBill: { number: string; name: string; cents: number; /** JJJJ-MM-TT */ due: string }; subject: string; trigger: Trigger; reason: string }
/** Eine Ausgabe ohne Beleg, gebucht mit einem Eigenbeleg. */
export interface OwnBooked { own: OwnReceipt & { number: string; category: string }; subject: string; trigger: Trigger; reason: string }
/** Einnahmenbelege nach dem Kassenbericht eines Tages. */
export interface TakingsBooked { takings: { date: string; vouchers: { number: string; cents: number; /** Betrag vor der Berichtigung. */ wasCents?: number }[] }; subject: string; trigger: Trigger; reason: string }
export type Outcome = 'done' | 'failed' | 'unclear';
/** Lexware zeigt eine Änderung manchmal erst nach Minuten. Was dann noch fehlt, ist gescheitert. Früher gilt es als offen, sonst ginge es womöglich ein zweites Mal hinaus. */
export const failedAfterMs = 10 * 60_000;
export const recent = (entry: { at: string }, now: number): boolean => now - Date.parse(entry.at) < failedAfterMs;
interface Recorded { id: number; at: string; outcome?: Outcome; detail?: string }
export type LogEntry = Intent & Recorded;
export type MovementEntry = Movements & Recorded;
export type UploadEntry = Upload & Recorded;
export type CategorizedEntry = Categorized & Recorded;
export type ReleasedEntry = Released & Recorded;
export type HidingEntry = Hiding & Recorded;
export type ArchivingEntry = Archiving & Recorded;
export type ContactEditedEntry = ContactEdited & Recorded;
export type ReminderEntry = Reminder & Recorded;
export type SalesEntry = Sales & Recorded;
export type StandingEntry = Standing & Recorded;
export type ExportedEntry = Exported & Recorded;
export type BankFetchEntry = BankFetch & Recorded;
export type PreparedEntry = Prepared & Recorded;
export type MailedEntry = Mailed & Recorded;
export type FinishedDraftEntry = FinishedDraft & Recorded;
export type DeletedEntry = DeletedDocument & Recorded;
export type CashCancelledEntry = CashCancelled & Recorded;
export type QuoteMarkedEntry = QuoteMarked & Recorded;
export type SeriesChangedEntry = SeriesChanged & Recorded;
export type DraftChangedEntry = DraftChanged & Recorded;
export type CancelledEntry = Cancelled & Recorded;
export type TripEntry = TripBooked & Recorded;
export type TakingsEntry = TakingsBooked & Recorded;
export type OwnEntry = OwnBooked & Recorded;
export type TaxEntry = TaxBooked & Recorded;
export type AnyEntry = LogEntry | OwnEntry | TaxEntry | MovementEntry | UploadEntry | CategorizedEntry | ReleasedEntry | HidingEntry | ArchivingEntry | ContactEditedEntry | FinishedDraftEntry | DeletedEntry | CashCancelledEntry | QuoteMarkedEntry | SeriesChangedEntry | DraftChangedEntry | ReminderEntry | SalesEntry | StandingEntry | ExportedEntry | BankFetchEntry | PreparedEntry | MailedEntry | CancelledEntry | TripEntry | TakingsEntry;

export const logMigrations = [`
  CREATE TABLE intents (id INTEGER PRIMARY KEY, at TEXT NOT NULL, trigger TEXT NOT NULL, content TEXT NOT NULL) STRICT;
  CREATE TABLE results (id INTEGER PRIMARY KEY, intent_id INTEGER NOT NULL REFERENCES intents (id), at TEXT NOT NULL, outcome TEXT NOT NULL CHECK (outcome IN ('done', 'failed', 'unclear')), detail TEXT NOT NULL) STRICT;
  ${appendOnly('intents', ['id'], 'Logbucheinträge')}
  ${appendOnly('results', ['id'], 'Logbucheinträge')}
  CREATE TRIGGER results_final BEFORE INSERT ON results
  WHEN EXISTS (SELECT 1 FROM results WHERE intent_id = NEW.intent_id AND outcome <> 'unclear') BEGIN SELECT RAISE(ABORT, 'Das Ergebnis steht schon fest'); END;
`];

const select = `
  SELECT i.id, i.at, i.content, r.outcome, r.detail FROM intents i
  LEFT JOIN results r ON r.id = (SELECT MAX(id) FROM results WHERE intent_id = i.id)`;

/** Das Logbuch: Jede Änderung in Lexware steht hier, bevor sie geschieht, und ihr Ergebnis danach. Nichts wird je geändert oder gelöscht. */
export class Logbook {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;
  /** Läuft vor jedem neuen Eintrag. Wirft es, unterbleibt auch die Änderung, denn ohne Eintrag schreibt nichts in Lexware. So wirkt ein Stopp an jeder Stelle. */
  beforeWriting: () => void = () => {};

  /** Klärt einen unklaren Ausgang sofort, wenn nur etwas dazwischenkam. Ohne Antwort bleibt es dabei. */
  whenUnclear: (id: number) => Promise<{ outcome: Outcome; detail: string } | undefined> = () => Promise.resolve(undefined);

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#now = now;
    this.#db = openDatabase(path, logMigrations);
  }

  intend(intent: Intent | Movements | Upload | Categorized | Released | Hiding | Archiving | ContactEdited | FinishedDraft | DeletedDocument | CashCancelled | QuoteMarked | SeriesChanged | DraftChanged | Reminder | Sales | Standing | Exported | BankFetch | Prepared | Mailed | Cancelled | TripBooked | TakingsBooked | OwnBooked | TaxBooked): number {
    this.beforeWriting();
    const { lastInsertRowid } = this.#db.prepare('INSERT INTO intents (at, trigger, content) VALUES (?, ?, ?)').run(this.#now().toISOString(), intent.trigger.kind, JSON.stringify(intent));
    return Number(lastInsertRowid);
  }

  /** „Unklar“ darf später aufgeklärt werden, alles andere steht fest. */
  conclude(id: number, outcome: Outcome, detail = ''): void {
    this.#db.prepare('INSERT INTO results (intent_id, at, outcome, detail) VALUES (?, ?, ?, ?)').run(id, this.#now().toISOString(), outcome, detail);
  }

  /** Hält das Ergebnis einer Änderung fest und gibt zurück, was am Ende gilt. */
  async finish<T extends { outcome: Outcome; detail: string }>(id: number, result: T): Promise<Omit<T, 'outcome' | 'detail'> & { outcome: Outcome; detail: string }> {
    this.conclude(id, result.outcome, result.detail);
    return result.outcome === 'unclear' ? { ...result, ...await this.whenUnclear(id) } : result;
  }

  entry(id: number): AnyEntry | undefined { return this.#read(`${select} WHERE i.id = ?`, id)[0]; }

  /** Änderungen an Belegen, von denen offen ist, ob Lexware sie ausgeführt hat, etwa nach einem Absturz. */
  unresolved(): LogEntry[] { return this.open().filter((e) => 'voucherId' in e); }
  /** Dasselbe für Umsätze und Kasse. Aufklären lässt sich das nur im Browserfenster. */
  unresolvedMovements(): MovementEntry[] { return this.open().filter((e) => 'place' in e); }
  unresolvedCategories(): CategorizedEntry[] { return this.open().filter((e) => 'transaction' in e); }
  unresolvedReleases(): ReleasedEntry[] { return this.open().filter((e) => 'released' in e); }
  unresolvedHidings(): HidingEntry[] { return this.open().filter((e) => 'hidden' in e); }
  unresolvedUploads(): UploadEntry[] { return this.open().filter((e) => 'sha256' in e); }
  unresolvedReminders(): ReminderEntry[] { return this.open().filter((e) => 'invoiceId' in e); }
  unresolvedSales(): SalesEntry[] { return this.open().filter((e) => 'salesKind' in e); }
  /** Was kein späteres Nachsehen aufklärt und ohne Ergebnis blieb, weil Belegritter dabei beendet wurde. */
  interrupted(): AnyEntry[] { return this.open().filter((e) => e.outcome === undefined && ('archiving' in e || 'contactEdit' in e || 'finished' in e || 'deleted' in e || 'cashCancelled' in e || 'marked' in e || 'seriesChange' in e || 'draftChange' in e || 'standing' in e || 'salesKind' in e || 'month' in e || 'bankAccounts' in e || 'preparedFor' in e || 'mail' in e || 'cancelled' in e || 'trip' in e || 'own' in e || 'taxBill' in e || 'takings' in e)); }
  unresolvedStanding(): StandingEntry[] { return this.open().filter((e) => 'standing' in e); }
  /** Umsätze, bei denen der Nutzer eine Zuordnung gelöst hat, mit dem letzten Eintrag dazu. */
  released(): Map<string, number> { return new Map(this.list().flatMap((e) => ('released' in e && e.outcome === 'done' ? [[e.released.id, e.id]] : []))); }
  transfers(): PreparedEntry[] { return this.list().filter((e) => 'preparedFor' in e); }
  mails(): MailedEntry[] { return this.list().filter((e) => 'mail' in e); }
  takings(): TakingsEntry[] { return this.list().filter((e) => 'takings' in e); }
  trips(): TripEntry[] { return this.list().filter((e) => 'trip' in e); }
  uploads(): UploadEntry[] { return this.list().filter((e) => 'sha256' in e); }
  exports(): ExportedEntry[] { return this.list().filter((e) => 'month' in e); }
  /** Alles, dessen Ausgang noch offen ist. */
  open(): AnyEntry[] { return this.#read(`${select} WHERE r.outcome IS NULL OR r.outcome = 'unclear' ORDER BY i.id`); }

  /** Einträge eines Zeitraums, Ende ausgeschlossen. „Was hast du letzte Woche allein gebucht?“ fragt mit `trigger: 'rule'`. */
  list({ from = new Date(0), to = new Date('9999-12-31'), trigger }: { from?: Date; to?: Date; trigger?: Trigger['kind'] } = {}): AnyEntry[] {
    return this.#read(`${select} WHERE i.at >= ? AND i.at < ? AND (? IS NULL OR i.trigger = ?) ORDER BY i.id`, from.toISOString(), to.toISOString(), trigger ?? null, trigger ?? null);
  }

  /** Alles, was eine Regel ausgelöst hat, in jeder ihrer Fassungen. */
  byRule(ruleId: number): AnyEntry[] {
    return this.list({ trigger: 'rule' }).filter((e) => e.trigger.kind === 'rule' && e.trigger.rules.some((r) => r.id === ruleId));
  }

  close(): void { this.#db.close(); }

  #read(sql: string, ...values: (string | number | null)[]): AnyEntry[] {
    return (this.#db.prepare(sql).all(...values) as { id: number; at: string; content: string; outcome: Outcome | null; detail: string | null }[])
      .map((row) => ({ ...JSON.parse(row.content) as Intent | Movements | Upload | Categorized | Released | Hiding | Archiving | ContactEdited | FinishedDraft | DeletedDocument | CashCancelled | QuoteMarked | SeriesChanged | DraftChanged | Reminder | Sales | Standing | Exported | BankFetch | Prepared | Mailed | Cancelled | TripBooked | TakingsBooked, id: row.id, at: row.at, ...(row.outcome ? { outcome: row.outcome } : {}), ...(row.detail ? { detail: row.detail } : {}) }));
  }
}
