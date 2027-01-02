import type { OwnPlan } from '../lexware/ownReceipt.ts';
import type { TaxReceiptPlan } from '../lexware/taxReceipt.ts';
import { rateId } from '../core/taxPlan.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { isStatement, type FeeTax, type PayoutPlan } from '../core/payout.ts';
import { gaveUp, type Assistant, type Lacks, type OpenWork, type Past, type Shown, type Steps } from '../agent/assistant.ts';
import type { Said } from '../agent/tools.ts';
import type { MindName } from '../agent/providers.ts';
import type { FollowUpStore } from '../storage/followUpStore.ts';
import { Aliases } from '../core/aliases.ts';
import { performed, termsText, type PaymentTerms, type Performed, type SalesTexts, type SalesWish } from '../core/salesDraft.ts';
import type { BankLine } from '../core/bankFile.ts';
import { describeLine } from '../core/returned.ts';
import type { HiddenTransaction, Transaction } from '../lexware/transactions.ts';
import type { Origin, Target } from '../core/carryForward.ts';
import { openFirst, saleNames, type Differs, type Source } from '../lexware/carryForward.ts';
import { hasFacts, type ContactFacts } from '../core/contactFacts.ts';
import type { ContactEdit } from '../lexware/editContact.ts';
import { doubledContacts, isCollective, planArchive, type ContactCard } from '../core/doubledContacts.ts';
import { needsAsset, tooSmallForAsset } from '../core/assets.ts';
import { agrees, startsWithYes, commands, onlyReal, wantsDiscard, wantsResume, wantsStop, type CommandName } from '../core/commands.ts';
import { given, type Order, type OrderOf, type PressName, type Which } from '../core/orders.ts';
import { siteIn } from '../core/imprint.ts';
import { nextSteps, topics } from '../core/nextSteps.ts';
import { documentLabel } from '../flow/viewDocument.ts';
import { fuelStations } from '../core/catalog.ts';
import { german, dayOf } from '../core/day.ts';
import { euro, minComparisons, onlyCompanyCar, owedCents, remindOfUsual, storedAmount } from '../core/decide.ts';
import { monthLabel, openPeriod, shiftDay, shiftMonth, type Period } from '../core/period.ts';
import { accountFor, feeAccount, isFee, isTaxOffice, isWage, loanParts, taxes, taxOf, type Tax } from '../core/withoutReceipt.ts';
import { companyKey, fold, bothWays, containsName, groupIban, plain, type Rule } from '../core/rules.ts';
import { describeItems, type RebookPlan } from '../flow/rebook.ts';
import { bwaPeriod } from '../lexware/bwa.ts';
import type { TransferRow } from '../flow/transfers.ts';
import { isCredit, isExpense, isIncome, unpaid, type Entry } from '../core/books.ts';
import type { Follow, InvoiceView } from '../lexware/correctInvoice.ts';
import { kindOf, mailNames, type MailOrder, type MailPreview, type SalesKind } from '../lexware/sendSales.ts';
import { CustomerAbroad, type Template } from '../lexware/salesDraft.ts';
import { saleAbroad } from '../core/tripAbroad.ts';
import type { DraftChange, DraftItems } from '../lexware/changeDraft.ts';
import type { CashLine } from '../lexware/cancelCash.ts';
import type { QuoteAnswer } from '../lexware/markQuote.ts';
import type { OwnPayment } from '../lexware/payPrivately.ts';
import { stateWord } from '../lexware/bookVoucher.ts';
import { receiptLine, type DoubledReceipt } from '../lexware/deleteReceipt.ts';
import type { DraftView, Lack } from '../lexware/finishDraft.ts';
import { mutesNudge, type Proposal } from '../core/muted.ts';
import type { ReminderPlan } from '../lexware/reminder.ts';
import { compareBalance } from '../core/balance.ts';
import type { ClosingPlan, DownPaymentPlan, Project } from '../lexware/downPayment.ts';
import type { Complaint } from '../lexware/complaint.ts';
import { rhythm, type RunningSeries, type SeriesPlan } from '../lexware/series.ts';
import type { TakingsPlan } from '../lexware/takings.ts';
import type { TripPlan } from '../lexware/trip.ts';
import { describeItem, partCents, takingsName, tipsCategory } from '../core/takings.ts';
import { awayText, coversDays, mealCategory, mealCents, mealDays, mealSpan, mealSums, noMeals } from '../core/mealAllowance.ts';
import { tripCents, type Trip } from '../core/trip.ts';
import { isDeposit, shortDay, privateCash } from '../core/cash.ts';
import { cashSideOf, transitAccount } from '../core/transit.ts';
import { factsLines, factsText } from '../core/companyFacts.ts';
import { isCorporation } from '../core/legalForm.ts';
import type { ReminderWish } from '../core/reminder.ts';
import type { TransferOrder } from '../lexware/prepareTransfer.ts';
import type { StandingPlan } from '../lexware/standingDraft.ts';
import type { ChatStore, Plan } from '../storage/chatStore.ts';
import type { NoteStore } from '../storage/noteStore.ts';
import { Busy, type Live } from './live.ts';
import type { Nudge } from '../core/nudges.ts';
import { referencesOf, withSources } from '../knowledge/sources.ts';
import { tips } from '../knowledge/tips.ts';
import { isStop, LexwareError, troubleIn, Stopped } from '../lexware/publicApi.ts';
import { LimitReached, NoAnswer } from '../agent/ledger.ts';
import type { ChatMessage, ChatPage, ChatTarget, InvoiceRow, LogRow, Meal, NewJob, NoteRow, QuestionRow, ReadAgain, ReceiptRow, SalesPreview, TransactionRow, Viewable } from './protocol.ts';
import type { Named } from '../flow/processReceipts.ts';
import { tradeText } from '../knowledge/trades.ts';
import type { AboutStore } from './aboutStore.ts';
import { type InnerJob, Refused, readOnlyText, type Outcome, type LinkPlan, type RuleFix, type Workbench } from './workbench.ts';
import { allOf, besideList, besideQuestion, explain, oneOrMany, unasked } from '../core/words.ts';

type Message = Omit<ChatMessage, 'id' | 'at'>;
/** Was nach einem Ja geschieht. Die Felder bleiben dabei, denn Entwürfe überstehen keinen Neustart. */
export type ChatTask =
  | { kind: 'job'; order: NewJob; /** Läuft vorher. Klappt es nicht, bleibt der zweite Auftrag liegen. */ first?: NewJob }
  | { kind: 'remind'; plan: ReminderPlan }
  | { kind: 'split'; transaction: string; partCents: number; shownCents: number }
  | { kind: 'loan'; transaction: string; interestCents: number; shownCents: number }
  | { kind: 'linkPayment'; transaction: string; vouchers: string[]; plan: LinkPlan }
  | { kind: 'release'; transaction: string; was: string[] }
  | { kind: 'hide'; rows: { hide: Transaction; keep?: Transaction }[] }
  | { kind: 'contact'; edit: ContactEdit }
  | { kind: 'archive'; contacts: ContactCard[]; back: boolean }
  | { kind: 'showAgain'; transaction: HiddenTransaction }
  | { kind: 'together'; transactions: string[]; as: 'fees' | 'private' | 'tax'; /** Nur bei `tax`. */ tax?: Tax }
  | { kind: 'confirmPayments'; /** `shown` hat der Nutzer vor seinem Ja gelesen. */ payments: { id: string; shown: string; label: string }[] }
  | { kind: 'return'; order: Parameters<Workbench['bookReturn']>[0] }
  | { kind: 'complaint'; complaint: Complaint }
  | { kind: 'changeSeries'; series: RunningSeries; next?: string }
  | { kind: 'series'; plan: SeriesPlan; withoutEInvoice?: true }
  | { kind: 'projectInvoice'; plan: DownPaymentPlan | ClosingPlan }
  | { kind: 'markQuote'; quote: { id: string; number: string; customer: string; as: QuoteAnswer } }
  | { kind: 'writeOff'; invoice: { id: string; label: string; openCents: number }; reason: string }
  | { kind: 'cancelCash'; line: CashLine; why: string }
  | { kind: 'cash'; label: string; entry: Parameters<Workbench['enterCash']>[0] }
  | { kind: 'undoPrivate'; payment: OwnPayment; label: string }
  | { kind: 'paidPrivately'; vouchers: { id: string; label: string; cents: number; date: string }[] }
  | { kind: 'trip'; plan: TripPlan }
  | { kind: 'own'; plan: OwnPlan }
  | { kind: 'taxReceipt'; plans: TaxReceiptPlan[] }
  | { kind: 'takings'; plan: TakingsPlan }
  | { kind: 'payout'; plan: PayoutPlan<Transaction>; tax: FeeTax }
  | { kind: 'transit'; transfers: string[][]; enter: boolean; /** So viel weniger kam auf der Bank an, als aus der Kasse ging. */ lost?: number }
  | { kind: 'question'; id: number; label: string; as: string; /** Dazu fehlt danach noch die Anlage. */ asset?: true; meal?: Meal } & Named
  | { kind: 'readAgain'; id: number; /** Der Anbieter und das Modell, nach denen gefragt war. Nur dafür gilt das Ja. */ to?: string }
  | { kind: 'rebook'; plan: RebookPlan; text: string }
  | { kind: 'standing'; plan: StandingPlan }
  | { kind: 'transfers'; transfers: TransferOrder[] }
  | { kind: 'taxNumber'; number: string }
  | { kind: 'carryForward'; source: Source; target: Target; grossCents: number; customer: string; differs?: Differs }
  | { kind: 'changeDraft'; change: DraftChange }
  /** Mehrere Belege, die nur auf eine Regel warten. `as` ist, was der Nutzer sah. */
  | { kind: 'usual'; rows: { id: number; as: string }[] }
  | { kind: 'finish'; draft: DraftView; despite: Lack[] }
  | { kind: 'deleteDraft'; draft: DraftView }
  | { kind: 'deleteReceipt'; doubled: DoubledReceipt }
  | { kind: 'likeLast'; template: Template; contact: { id?: string; name: string; edit?: ContactEdit }; texts: SalesTexts & Performed }
  | { kind: 'mail'; mail: MailPreview; /** Zu dieser Rechnung gehört das Mahnschreiben. */ invoice?: string }
  | { kind: 'cancel'; invoice: InvoiceView; reason: string }
  | { kind: 'followUp'; invoice: InvoiceView; follow: Follow }
  | { kind: 'fixRule'; fix: RuleFix }
  | { kind: 'rules'; rules: { rule: Rule; replaces?: number }[]; /** Für alle gilt das weiter reichende Ja. */ alone?: true }
  | { kind: 'rule'; draft: string; meaning: string; rule: Rule; /** Die Regel, an deren Stelle sie tritt. */ replaces?: number; /** Der Nutzer will danach nicht mehr gefragt werden. */ alone?: true }
  | { kind: 'note'; text: string }
  /** Nach der Notbremse weiterarbeiten. */
  | { kind: 'goOn' }
  /** Eine Nachricht, die beim Beenden noch keine Antwort hatte. */
  | { kind: 'again'; message: string }
  | { kind: 'sales'; text: string; preview: SalesPreview; wish: SalesWish };

/** Merkt sich, was schon gesagt ist. Höchstens ein Hinweis am Tag, jeder nur einmal. */
export interface Hints { hinted(key: string): boolean; hintedOn(day: string): boolean; hint(key: string, day: string): void }

export interface ChatTools {
  store: ChatStore<Message, ChatTask>;
  notes: NoteStore;
  workbench: Workbench;
  live: Live;
  /** Versteht, was der Nutzer schreibt. Ohne ihn gehen nur die Knöpfe. */
  assistant?: Assistant | undefined;
  /** Womit der Assistent denkt, für die Anzeige der laufenden Aufgaben. */
  mind?: MindName | undefined;
  /** Lässt den Assistenten weiterarbeiten, nachdem die Notbremse ihn angehalten hat. */
  goOn?: () => void;
  followUps: FollowUpStore;
  /** Welche Hinweise der Nutzer schon bekommen hat. Fehlt er, gibt es keine. */
  hints?: Hints;
  /** Was der Nutzer über seinen Betrieb gesagt hat. */
  about?: Pick<AboutStore, 'now'> & { sensitive?: boolean };
  today: () => string;
  /** So lange wartet der Assistent auf ein Ergebnis, bevor er etwas anderes sagt. Kurze Aufträge brauchen so keine Ankündigung. */
  patienceMs?: number;
}

/** Der Tag stand schon anders in Lexware. */
const isCorrected = (plan: TakingsPlan) => plan.vouchers.some((v) => v.was || v.correction);
const goOnText = 'Weiterarbeiten';
/** Danach ist etwas beim Kunden, festgeschrieben oder endgültig weg. */
const needsButton = (task: ChatTask): boolean => ['mail', 'cancel', 'writeOff', 'finish', 'deleteDraft', 'deleteReceipt', 'followUp', 'complaint'].includes(task.kind) || (task.kind === 'carryForward' && task.target !== 'invoice') || (task.kind === 'job' && task.order.job === 'exportMonth');

const maybePaidText = 'Achtung: Die Umsätze konnte ich gerade nicht lesen. Vielleicht hat der Kunde schon bezahlt.';

/** Davon hat der Nutzer im Gespräch noch nichts gelesen. */
const unread = (s: Shown) => s.id === undefined && !s.told && !s.later;

/** Was ein Auftrag gezeigt hat. `page` führt den Nutzer zu den Einzelheiten. */
type Seen = Shown & { page?: ChatTarget };
interface Watched { /** Der Assistent sieht nur für sich nach. */ unseen?: true; shown: Seen[]; running: Promise<unknown>[]; /** Angaben, die sich die KI selbst dazugedacht hat. */ unheard: string[] }
/** Welcher Auftrag gerade etwas zeigt. Mehrere laufen nebeneinander, und jeder sammelt nur sein eigenes Ergebnis. */
const watching = new AsyncLocalStorage<Watched | undefined>();
const pageSize = 50;
const ideas = 4;
/** So viele der neuesten Buchungen gelten als eben geschehen. Steht dasselbe schon davor im Logbuch, war es nicht das erste Mal. */
const justNow = 30;
/** So viele Nachrichten sieht der Assistent im Wortlaut. Ältere sucht er sich selbst. */
const remembered = 40;
/** Von so vielen Runden sieht er auch noch, was er nachsah und tat. */
const roundsKept = 8;
/**
 * Wie viel der Assistent vom Ende einer wachsenden Liste liest: mindestens `least`. Der Anfang rückt nur alle `step` Einträge weiter.
 * Der Zwischenspeicher der Anbieter greift, solange eine Anfrage genauso beginnt wie die vorige. Rutschte der Anfang jedes Mal, kostete das ganze Gespräch bei jedem Satz den vollen Preis.
 */
export const steady = (total: number, least: number, step: number): number => (total <= least ? least : least + (total - least) % step);
const shown = 10;
/** So viele Zahlungen passen in eine Frage, die der Nutzer noch ganz liest. */
const atOnce = 25;
/** Die Belege einer Sammelfrage stehen je Lieferant in einer Zeile. Ein kleiner Rest passt deshalb noch dazu und spart eine zweite Frage. */
const usualAtOnce = <T>(all: T[]): T[] => all.length <= atOnce + shown ? all : all.slice(0, atOnce);
const openLine = (e: Entry) => `${e.name}${e.number ? `, Nr. ${e.number}` : ''}${e.date ? `, ${german(e.date)}` : ''}, ${euro(e.openCents!)}`;
/** Je Gruppe gleicher Kontakte fragt er Lexware nach den Belegen, das dauert. */
const contactsAtOnce = 10;
/** Wie diese Zahlungen zusammen heißen, eine und mehrere. */
const kindsOf = (lines: { cents: number }[]): [string, string] => (lines.every((l) => l.cents < 0) ? ['Abbuchung', 'Abbuchungen'] : lines.every((l) => l.cents > 0) ? ['Eingang', 'Eingänge'] : ['Zahlung', 'Zahlungen']);
const withPurpose = (l: BankLine) => `${describeLine(l)}${l.purpose ? ` (${l.purpose})` : ''}`;
const thisSale: Record<SalesKind, string> = { invoice: 'diese Rechnung', quotation: 'dieses Angebot', orderConfirmation: 'diese Auftragsbestätigung', deliveryNote: 'diesen Lieferschein', creditNote: 'diese Gutschrift', downPayment: 'diese Abschlagsrechnung' };
const ofSale: Record<SalesKind, string> = { invoice: 'der Rechnung', quotation: 'des Angebots', orderConfirmation: 'der Auftragsbestätigung', deliveryNote: 'des Lieferscheins', creditNote: 'der Gutschrift', downPayment: 'der Abschlagsrechnung' };
const theSale: Record<SalesKind, string> = { invoice: 'die Rechnung', quotation: 'das Angebot', orderConfirmation: 'die Auftragsbestätigung', deliveryNote: 'den Lieferschein', creditNote: 'die Gutschrift', downPayment: 'die Abschlagsrechnung' };
/** Was in der Belegliste kein Entwurf mehr ist. */
const finishedStates = ['open', 'overdue', 'paid', 'paidoff', 'accepted', 'rejected', 'voided'];
const lackWords: Record<Lack, string> = {
  details: 'Ich habe angehalten: Lexware meldet, dass für ein ordnungsgemäßes Geschäftsdokument noch Angaben zu deinem Betrieb fehlen, zum Beispiel deine Firmenanschrift. Du trägst sie in Lexware ein: Entwurf bearbeiten, Weiter zur Vorschau, Angaben ergänzen.',
  eInvoice: 'Ich habe angehalten: Der Kunde ist eine Firma, und für eine E-Rechnung fehlen noch Angaben. Lexware zeigt sie dir, wenn du den Entwurf bearbeitest und auf Weiter zur Vorschau gehst. Ohne sie entsteht eine gewöhnliche Rechnung als PDF.',
};
/** Eine Nachricht samt dem, was nur der Assistent dazu erfährt. `own`: Das hat das Modell geschrieben, nicht der Code. */
type Heard = Message & { known?: string[]; own?: true };
/** So viele Treffer einer Suche bekommt der Assistent zu lesen. */
const shownToAssistant = 15;
/** Bei höchstens so vielen Treffern erfährt der Assistent auch, was auf den Belegen zu Steuer und Zahlung steht. */
const fewFound = 5;
/** So nennt Lexware selbst den Stand eines Belegs. */
const statusWords: Record<string, string> = { draft: 'Entwurf', open: 'offen', paid: 'bezahlt', paidoff: 'bezahlt', voided: 'storniert', transferred: 'überwiesen', sepadebit: 'Lastschrift', overdue: 'überfällig', accepted: 'angenommen', rejected: 'abgelehnt', unchecked: 'noch nicht gebucht' };
/** Was vom Plan noch offen ist, mit den Nummern aus dem Plan. */
const openSteps = (plan: Plan | undefined): string[] => (plan?.steps ?? []).flatMap((s, i) => (s.done ? [] : [`${i + 1}. ${s.text}`]));
const short = (title: string) => (title.length > 80 ? `${title.slice(0, 79).trimEnd()}…` : title);
const named = ({ supplier, grossCents }: { supplier: string; grossCents?: number }) => `${supplier}${grossCents === undefined ? '' : `, ${euro(grossCents)}`}`;
const cut = (items: string[]) => (items.length > shown ? [...items.slice(0, shown), `und ${items.length - shown} weitere`] : items);
/** Das Modell hängt an den Namen manchmal die Kategorie an, etwa „Mustertel Telekommunikation“. Steht der ganze Name nirgends, zählen die Einträge mit den meisten Wörtern daraus. */
function bestNamed(rows: LogRow[], name: string): LogRow[] {
  const whole = rows.filter((e) => plain(e.subject).includes(plain(name)));
  if (whole.length > 0) return whole;
  const words = name.split(/\s+/).filter((w) => w.length >= 3);
  const hits = rows.map((e) => words.filter((w) => containsName(e.subject, w)).length);
  const most = Math.max(0, ...hits);
  return most === 0 ? [] : rows.filter((_, i) => hits[i] === most);
}
/** Ohne Namen passt jeder Beleg. */
const calledLike = (name?: string) => (e: Entry, alsoCalled: string): boolean => !name || plain(`${e.name} ${alsoCalled}`).includes(plain(name));

/** Was die genannte Nummer trägt. */
function numberedIn<T extends { number?: string }>(all: T[], { number }: Which): T[] {
  return number === undefined ? [] : all.filter((e) => !!e.number && e.number.length >= 3 && (containsName(number, e.number) || containsName(e.number, number)));
}
/** Welche Umsätze der Nutzer meint: nach dem Namen und, wenn genannt, nach dem Tag. */
function meant({ name, day }: Which): (line: { name: string; purpose: string; date: string }) => boolean {
  // Am Umsatz steht meist die Marke und nicht „Tankstelle“.
  const names = name && /^tank/i.test(name) ? [name, ...fuelStations] : [];
  return (line) => (!day || line.date.endsWith(day)) && (!name || fold(`${line.name} ${line.purpose}`).includes(fold(name)) || names.some((n) => containsName(line.name, n)));
}
const unfinished: Record<LogRow['outcome'], string> = { done: '', failed: ' (nicht geklappt)', unclear: ' (Ergebnis unklar)' };

/** Folgt auf das Ja zu „Ohne Rückfrage buchen“, denn beim ersten Mal kommt oft trotzdem noch eine Frage. */
const aloneFrom = ` Was danach eindeutig ist, buche ich ohne Rückfrage. Kenne ich von einem Lieferanten noch keine ${minComparisons} Rechnungen, zeige ich dir seine Belege trotzdem vorher.`;

/** Das Gespräch: Der Assistent macht aus dem, was der Nutzer schreibt, feste Aufträge. Was in Lexware etwas ändert, wartet auf ein Ja. */
export class Chat {
  readonly #tools: ChatTools;
  #reading = 0;
  #closed = false;
  #queue: Promise<void> = Promise.resolve();
  /** Die Regeln aus der letzten Begründung. Darauf bezieht sich „Diese Regel war falsch“. */
  #explained: string[] = [];
  /** Was zuletzt gefragt war. Danach richten sich die Vorschläge. */
  #last: CommandName | undefined;

  readonly #aliases = new Aliases();
  /** Was ein Kommando zeigt, während der Assistent darauf wartet, samt der Arbeit, die noch läuft. */
  get #watched(): Watched | undefined { return watching.getStore(); }
  /** Der Satz, mit dem der Nutzer den laufenden Auftrag gegeben hat. Er steht später im Logbuch. */
  #cause: string | undefined;
  /** Im Hintergrund fertig geworden, und der Assistent weiß es noch nicht. */
  #results: Shown[] = [];
  /** Die letzte Nachricht beim Halt. Weiter geht es erst nach einem späteren Wort des Nutzers. */
  #haltedAt = 0;
  /** Ein Halt hat den Assistenten beim Nachdenken unterbrochen. */
  #interrupted = false;
  /** Bis hierher hat der Assistent das Gespräch gelesen. */
  #read: number;

  /** Die zuletzt eingefügte Abrechnung. Sie bleibt auf diesem Rechner. */
  #statement: string | undefined;
  /** Darauf hat der Nutzer nur getippt. Es ist schon beantwortet, wenn der Assistent das Gespräch liest. */
  readonly #pressed = new Set<number>();

  constructor(tools: ChatTools) {
    this.#tools = tools;
    tools.store.interruptRunning();
    const last = tools.store.list({ limit: 1 }).at(-1);
    this.#read = last?.id ?? 0;
    // Steht die Nachricht des Nutzers noch ganz unten, kam das Beenden der Antwort zuvor. Von selbst fängt er damit nicht an, inzwischen kann alles anders sein.
    if (last?.by === 'user') this.#ask({ text: `Auf deine letzte Nachricht habe ich nicht mehr geantwortet, weil ich beendet wurde: „${short(last.text)}“ Soll ich mich jetzt darum kümmern?`, yes: 'Ja, jetzt' }, { kind: 'again', message: last.text });
  }

  page({ before, search }: { before?: number | undefined; search?: string | undefined } = {}): ChatPage {
    const found = this.#tools.store.list({ limit: pageSize + 1, ...(before === undefined ? {} : { before }), ...(search ? { search } : {}) });
    return { waiting: this.#tools.store.waiting(), messages: found.slice(-pageSize), more: found.length > pageSize, thinking: this.#reading > 0, ideas: nextSteps(this.#tools.workbench.situation(), this.#last).slice(0, ideas).map(({ command }) => ({ press: command, text: commands[command].say })) };
  }

  /** Nimmt den Satz an und kommt sofort zurück. Die Antwort steht danach im Gespräch. */
  say(said: string): void {
    // Eingefügtes vom Mac kann „ö“ als o mit zwei Punkten enthalten. Kein Vergleich mit einem Wort träfe dann.
    const text = said.normalize('NFC');
    const { store, live } = this.#tools;
    const statement = isStatement(text);
    if (statement) this.#statement = text;
    store.add({ by: 'user', text: statement ? `${text.slice(0, text.search(/\n|\d[.,]\d\d/)).slice(0, 200).trimEnd()} (Abrechnung eingefügt, ${text.split('\n').length} Zeilen. Sie bleibt auf diesem Rechner.)`.trim() : text });
    if (wantsStop(text)) {
      if (live.paused) return this.#say({ text: 'Ich habe schon angehalten.' });
      if (!live.busy && live.activity.works.length === 0) return this.#say({ text: 'Gerade läuft nichts, was ich anhalten könnte.' });
      return this.halt();
    }
    if (live.paused && wantsResume(text)) { this.resume(); return this.#say({ text: 'Es geht weiter.' }); }
    if (live.paused && wantsDiscard(text)) { this.discard(); return this.#say({ text: 'Verworfen. Was schon fertig war, bleibt.' }); }
    const meant = agrees(text) ? this.#lastAsked() : undefined;
    if (meant !== undefined) return void this.answer(meant, true).catch((error: unknown) => { this.#failed(error); });
    if (this.#tools.workbench.over) return this.#say({ text: this.#tools.workbench.over, page: 'overview' });
    const { assistant } = this.#tools;
    if (!assistant) return this.#say({ text: 'Damit ich dich verstehe, brauche ich eine KI. Richte sie einmal ein, das dauert ein paar Minuten. Die Knöpfe unter dem Eingabefeld gehen auch ohne.', page: 'assistant' });
    this.#next(() => this.#assist(assistant));
  }

  /** Ein Knopf sagt schon genau, was der Nutzer will. */
  press({ press: command, month }: { press: PressName; month?: string | undefined }): void {
    void this.order({ command, said: month ? `Exportiere ${monthLabel(month)} für den Steuerberater` : commands[command].say, ...(month ? { period: { from: month, to: month } } : {}) });
  }

  /** Der Knopf „Stimmt nicht?“ an einer Zahlung. */
  pressRelease(id: string): void {
    const line = this.#tools.workbench.assignedTo((l) => 'id' in l && l.id === id)[0];
    void this.order({ command: 'release', id, said: line ? `Die Zahlung ${line.name} vom ${german(line.date)} über ${euro(Math.abs(line.cents))} ist falsch zugeordnet.` : 'Diese Zahlung ist falsch zugeordnet.' });
  }

  /** Der Knopf „Ist doch noch offen“ an einer abgehakten Zahlung. */
  pressReopen(id: string): void {
    const line = this.#tools.workbench.transactions().find((l) => l.id === id);
    void this.order({ command: 'remarkPayment', id, text: '', back: true, said: line ? `Die Zahlung ${line.name} vom ${german(line.date)} über ${euro(Math.abs(line.cents))} ist doch noch offen.` : 'Diese Zahlung ist doch noch offen.' });
  }

  /** Der Knopf „Kam aus der Kasse“ an einer Bareinzahlung. */
  pressDeposit(id: string): void {
    const line = this.#tools.workbench.transactions().find((l) => l.id === id && l.fromCash);
    if (!line) return this.#say({ text: 'Diese Einzahlung ist schon zugeordnet.', page: 'transactions' });
    void this.order({ command: 'bookTransit', day: line.date, cents: [line.cents], cash: { direction: 'in' }, said: `Die Einzahlung vom ${german(line.date)} über ${euro(line.cents)} kam aus der Kasse.` });
  }

  /** Der Knopf „Falsch eingetragen?“ an einem Kasseneintrag im Logbuch. */
  pressCash(entry: number): void {
    const line = this.#tools.workbench.cashEntered().get(entry);
    if (!line) return this.#say({ text: 'Dieser Eintrag ist schon storniert.', page: 'log' });
    void this.order({ command: 'cancelCash', on: line.date, cents: [Math.abs(line.cents)], said: `Der Eintrag im Kassenbuch vom ${german(line.date)} über ${euro(Math.abs(line.cents))} stimmt nicht.` });
  }

  /** Führt einen fertigen Auftrag aus. Er wartet auf kein Modell und braucht keinen Assistenten. */
  async order(order: Order): Promise<void> {
    const { store, live } = this.#tools;
    this.#pressed.add(store.add({ by: 'user', text: order.said }));
    this.#changed();
    try { await live.apart(() => watching.run(undefined, () => this.#carry(order))); } catch (error) { this.#failed(error); }
  }

  /** Ein Satz nach dem anderen. */
  #next(work: () => Promise<void>): void {
    this.#reading++;
    this.#changed();
    // Wer das anstößt, sammelt damit nicht auch, was hier gezeigt wird.
    watching.run(undefined, () => this.#tools.live.apart(() => {
      this.#queue = this.#queue.then(async () => {
        try { if (!this.#closed) await work(); } catch (error) { this.#failed(error); } finally {
          this.#reading--;
          this.#changed();
        }
      });
    }));
  }

  /** Der Assistent denkt mit und benutzt die Kommandos als Werkzeug. `news` ist, was seit seiner letzten Antwort geschah. */
  async #assist(assistant: Assistant, news?: string, { pickUp = false, again = false, unasked = false } = {}): Promise<void> {
    const { store, workbench, live, today } = this.#tools, counts = store.counts(), rows = store.list({ limit: steady(counts.messages, remembered, 20) }), fresh = rows.filter((m) => m.by === 'user' && m.id > this.#read && !this.#pressed.has(m.id));
    // Sagt der Nutzer etwas, während der Assistent noch denkt, liest er es beim nächsten Schritt, sonst kommt es nach seiner Antwort dran. Hat er es schon gelesen, ist nichts mehr zu tun.
    if (!news && !pickUp && fresh.length === 0) return;
    // Ein Durchgang holt alles ab, was inzwischen fertig ist.
    if (pickUp && this.#results.length === 0) return;
    this.#read = rows.at(-1)?.id ?? this.#read;
    // Er liest auch die Nachricht von vor dem Beenden mit. Die Frage danach hat sich damit erledigt.
    for (const { id } of store.waiting()) if (store.task(id)?.kind === 'again') store.settle(id, 'withdrawn');
    const told = (list: Heard[]): Said => list.flatMap(({ by, text, items = [], known = items, own, state }) => [
      { by: by === 'user' || own ? by : 'program', text: [text, ...known, ...(state === 'withdrawn' ? ['(Diese Frage ist zurückgenommen. Der Nutzer hat sie nicht beantwortet.)'] : [])].join('\n') },
      // Wie der Nutzer geantwortet hat, steht sonst nirgends. Es sind seine Worte, also stehen sie auch als seine da.
      ...(state === 'accepted' || state === 'declined' ? [{ by: 'user' as const, text: `(Antwort auf diese Frage: ${state === 'accepted' ? 'Ja' : 'Nein'})` }] : []),
    ]);
    const after = rows.at(-1)?.id ?? 0, rounds = store.rounds(rows[0]?.id ?? 0, steady(counts.rounds, roundsKept, 4)), produced: number[] = [], lists: string[][] = [];
    // Schwieg er in der Runde davor, hängt diese an derselben Nachricht. Was er dort nachsah, soll bleiben, nur nicht endlos.
    const quiet = rounds.filter((r) => r.after === after && r.steps.length <= 40);
    // Was ein Werkzeug gezeigt hat, steht schon in dessen Ergebnis. Als eigener Satz des Modells verleitete es dazu, Fragen selbst zu schreiben, statt das Werkzeug zu nehmen.
    const inSteps = new Set([...rounds.flatMap((r) => r.shown), ...this.#results.flatMap((s) => s.id ?? [])]);
    // „Das kommt dran, sobald …“ verschwindet wieder. Die Schritte danach hängen dann an der Nachricht davor.
    const anchor = (after: number) => rows.findLast((m) => m.id <= after)?.id;
    const past = (list: (Heard & { id: number })[]): Past[] => list.flatMap((row) => [
      ...(inSteps.has(row.id) ? told([row]).slice(1) : told([row])),
      ...rounds.filter((r) => anchor(r.after) === row.id).map((r) => ({ steps: r.steps as Steps })),
    ]);
    // Bei vielen Zwischenfragen fällt der Auftrag selbst aus dem Fenster der letzten Nachrichten. Der Plan bleibt.
    const { plan } = store;
    const planned = plan ? [{ by: 'user' as const, text: `(Hinweis vom Belegritter: Dein offener Plan vom ${german(plan.day)} zu „${short(plan.said)}“:\n${plan.steps.map((s, i) => `${i + 1}. ${s.text}${s.done ? ' (erledigt)' : ''}`).join('\n')}\nGeht es dem Nutzer gerade um etwas anderes, erledige zuerst das.)` }] : [];
    /** Was fertig ist, kommt in jeder Runde mit, auch wenn der Nutzer inzwischen selbst etwas geschrieben hat. */
    const arrived = [...this.#results], waits = again || fresh.length > 0;
    const onlyNow = [...[arrived.length > 0 && this.#finishedText(arrived, waits), news].flatMap((text) => (text ? [{ by: 'user' as const, text }] : [])), ...planned];
    let forHim: Shown | undefined, called = false;
    /** Im Hintergrund fertig und vom Nutzer noch nicht gelesen. */
    const untold: Shown[] = [], /** In dieser Runde gezeigt. Was schon vorher dastand, zählt nicht. */ shownNow: number[] = [];
    const pickedUp = (list: Shown[]) => { untold.push(...list.filter(unread)); return noted(list); };
    const handOver = (list: Shown[]) => { forHim = list.findLast((s) => s.unseen) ?? forHim; shownNow.push(...list.flatMap((s) => s.id ?? [])); return noted(list); };
    const noted = (list: Shown[]) => { produced.push(...list.flatMap((s) => s.id ?? [])); lists.push(...list.flatMap((s) => (s.id !== undefined && s.items ? [s.items] : []))); return list; };
    // Ohne die Kontakte gingen auch die Namen von Privatkunden hinaus. Dann lieber keine Antwort.
    const relearn = async () => { this.#aliases.learn([...store.people, ...await workbench.names(this.#tools.about?.sensitive ?? false)]); };
    await relearn();
    // Ein „Ja“ führt den Auftrag von vorher weiter. Meldet sich der Assistent von selbst, hat der Nutzer dazu nichts gesagt.
    const orders = (list: Message[]) => list.findLast((m) => m.by === 'user' && !agrees(m.text))?.text;
    this.#cause = unasked ? '' : orders(fresh) ?? this.#cause ?? orders(rows) ?? '';
    const said = () => this.#cause ?? '';
    const { mind } = this.#tools;
    const found: string[] = [];
    /** Rückfragen, deren Beleg neben der Antwort stehen soll. */
    const beside = new Set<number>();
    await live.agent('Denkt nach', mind?.model, async (signal) => {
      try {
        const answer = await live.step(mind?.local ? 'local' : 'cloud', mind ? `Ich denke nach, mit ${mind.model} ${mind.local ? 'auf diesem Rechner' : `bei ${mind.company}`}.` : 'Ich denke nach.', () => assistant({
          today: today(), unasked, mutes: this.mutes, setFiler: (filer, day) => { workbench.setFiler(filer, day); }, found: (topics) => { found.push(...topics); }, practice: workbench.stage === 'practice', ...this.#business(), aliases: this.#aliases, relearn, signal,
          arrived, received: () => { this.#results = this.#results.filter((s) => !arrived.includes(s)); pickedUp(arrived); },
          results: () => pickedUp(this.#results.splice(0)), due: () => (waits || called) && shownNow.length === 0 && !forHim && untold.every((s) => arrived.includes(s)),
          overheard: () => {
            const said = store.list({ limit: remembered }).filter((m) => m.by === 'user' && m.id > this.#read && !this.#pressed.has(m.id));
            this.#read = said.at(-1)?.id ?? this.#read;
            called ||= said.length > 0;
            const more = said.filter((m) => !agrees(m.text)).map((m) => m.text);
            // Im Logbuch steht dann beides, der Auftrag und was der Nutzer dazu noch gesagt hat.
            if (more.length > 0) this.#cause = [this.#cause, ...more].filter(Boolean).join(' ');
            return said.map((m) => m.text);
          },
          keep: (steps) => { store.people = this.#aliases.people; store.keepRound({ after, steps: [...quiet.flatMap((r) => r.steps), ...steps], shown: [...quiet.flatMap((r) => r.shown), ...produced] }); },
          before: [...past([...rows.filter((m) => !fresh.includes(m)), ...fresh]), ...onlyNow], passing: onlyNow.length,
          followUps: this.followUps,
          plan: {
            keep: (steps) => { store.plan = { day: today(), said: said(), steps: steps.map((text) => ({ text, done: false })) }; return openSteps(store.plan); },
            finish: (step) => {
              const { plan } = store;
              if (!plan?.steps[step - 1]) throw new Error('Diesen Schritt gibt es im Plan nicht.');
              store.plan = { ...plan, steps: plan.steps.map((s, i) => (i === step - 1 ? { ...s, done: true } : s)) };
              return openSteps(store.plan);
            },
          },
          rules: () => workbench.rules().reverse(), search: (words) => told(store.list({ search: words, limit: 20 })), works: { list: () => this.#open(), withdraw: (id) => this.#withdraw(id), goOn: (discard) => this.#goOn(discard), accept: async (id) => handOver(await this.#accept(id, fresh)) },
          questions: {
            // Ob ein Beleg doppelt ist oder zweimal gekauft wurde, zeigt oft erst das Konto.
            list: async () => { if (workbench.questions().some((q) => q.twin)) await this.#knowPayments(); return workbench.questions(); }, left: () => workbench.leftOpen(),
            send: async (id) => handOver(await this.#collect(async () => this.#askToSend(id), 'Beleg ablesen lassen')),
            book: async (id, answer) => handOver(await this.#collect(() => this.#askToBook(id, answer), 'Rückfrage beantworten')),
            tell: async (id, told, category, unheard) => handOver(await this.#collect(async () => { this.#outdate(id); return this.#afterReading(await workbench.tellReceipt(id, told), category); }, 'Angaben übernehmen', unheard)),
            bookUsual: async () => handOver(await this.#collect(async () => this.#usualWaits() ? this.#lack('none', { text: 'Diese Sammelfrage steht dem Nutzer schon mit Knopf da, unverändert. Leg jetzt die erste der übrigen Rückfragen vor.' }) : this.#askAsUsual(), 'Wie bisher buchen')),
            leave: async (ids, finished) => {
              // Was schon beiseiteliegt, lässt sich nur noch für erledigt erklären.
              const all = () => [...workbench.questions(), ...(finished ? workbench.leftOpen().map((r) => ({ ...r, id: r.question, receipt: r.id })) : [])], rows = all().filter((q) => ids.includes(q.id));
              if (rows.length < ids.length) throw new Error('Diese Rückfrage gibt es nicht mehr. Hol die offenen neu.');
              const nameOf = (row: (typeof rows)[number]) => [row.supplier, row.number && `Nr. ${row.number}`, amountOf(row)].filter(Boolean).join(', ');
              const shown = handOver(await this.#collect(async () => {
                const names: string[] = [], missed: string[] = [];
                for (const row of rows) {
                  // Lief vorher noch ein Auftrag, kann dieselbe Frage inzwischen eine neue Nummer haben.
                  const now = all().find((q) => q.receipt === row.receipt);
                  try {
                    if (!now) throw new Error('Dazu ist keine Frage mehr offen.');
                    await workbench.answer(now.id, { answer: 'leave', ...(finished ? { finished } : {}) });
                    this.#outdate(row.id);
                    this.#outdate(now.id);
                    names.push(nameOf(row));
                  } catch (error) { if (error instanceof Stopped) throw error; missed.push(`${nameOf(row)}: ${explain(error)}`); }
                }
                if (names.length > 0) this.#say({
                  text: finished ? `Abgehakt: ${names.length === 1 ? 'Diesen Beleg' : `Diese ${names.length} Belege`} buche ich nicht, und ich frage nicht mehr danach.` : `${names.length === 1 ? 'Diesen Beleg' : `Diese ${names.length} Belege`} lasse ich erst einmal liegen. ${names.length === 1 ? 'Er ist' : 'Sie sind'} noch nicht gebucht.`,
                  items: names,
                });
                if (missed.length > 0) this.#say({ text: names.length > 0 ? 'Bei den übrigen ging es nicht:' : 'Das ging hier nicht:', items: missed });
              }, rows.length === 1 ? 'Beleg beiseitelegen' : 'Belege beiseitelegen'));
              // Wartet das Beiseitelegen noch, stimmt die Zahl erst danach.
              return { shown, ...(shown.some((s) => s.later) ? {} : { open: workbench.questions().length }) };
            },
            show: (id) => {
              if (!workbench.questions().some((q) => q.id === id)) throw new Error('Diese Rückfrage gibt es nicht mehr. Hol die offenen neu.');
              beside.add(id);
            },
            askAgain: (id) => { workbench.askAgain(id); return workbench.questions().length; },
          },
          drafts: (customer) => this.#draftsFor(customer), categories: () => workbench.categories(), pitfalls: () => workbench.pitfalls(), said,
          run: async (order, title, unheard) => handOver(await this.#collect(() => this.#carry('site' in order && order.site ? { ...order, site: this.#ownSite(order.site) } : order), title, unheard, order.command === 'taxNumber' || commands[order.command].effect === 'write' ? undefined : order.unseen)),
        }));
        // Manchmal setzt er das Zeichen fürs Schweigen vor oder hinter einen Satz. Der Nutzer liest nur den Satz.
        const words = lists.reduce(besideList, answer.replace(/^NICHTS\P{L}+(?=\p{L})/u, '').replace(/(?<=\S)\s+NICHTS\P{L}*$/u, ''));
        // Hat er eben etwas gezeigt oder gefragt, muss er nichts mehr dazu sagen.
        const asked = store.waiting().find((m) => produced.includes(m.id)), added = asked ? besideQuestion(words, [asked.text, ...asked.items ?? []].join(' ')) : words;
        const silent = /^NICHTS\W*$/.test(words) || (words !== '' && added === '');
        // Er hat nur für sich nachgesehen oder etwas Neues erfahren und dann nichts dazu gesagt. Ohne Antwort erführe es der Nutzer nie.
        const rest = !silent && words !== gaveUp ? [] : untold.length > 0 ? untold : silent && shownNow.length === 0 && forHim ? [forHim] : [];
        for (const { text, items, failed } of rest) this.#say({ text, ...(items ? { items } : {}), ...(failed ? { state: 'failed' } : {}) });
        if (!silent && added) {
          const about = produced.length > 0 ? [] : questionsToShow(workbench.questions().filter((q) => beside.has(q.id)));
          this.#say({ own: true, ...withSources(added, found), ...(asked ? { ahead: asked.id } : {}), ...(about.length > 0 ? { show: about } : {}) });
        }
    } catch (error) {
        // Ohne Antwort hat der Nutzer davon nichts erfahren. Die nächste Runde bekommt es noch einmal.
        this.#results.unshift(...untold.filter((s) => !this.#results.includes(s)));
        const message = unasked ? undefined : orders(fresh) ?? this.#cause;
        // Der Nutzer soll nicht alles noch einmal schreiben müssen.
        if (error instanceof NoAnswer && message && !signal.aborted) return this.#ask({ text: error.message, yes: 'Noch einmal versuchen' }, { kind: 'again', message });
        if (!signal.aborted) throw error;
        this.#interrupted = live.paused;
      }
    });
  }

  /** Was ein Kommando dem Nutzer zeigt, für den Assistenten. */
  async #collect(work: () => Promise<void>, title: string, unheard: string[] = [], unseen?: true, agreed = false): Promise<Shown[]> {
    const { shown, later } = await this.#watch(work, agreed, title, unheard, unseen, true);
    return later ? [...shown, { text: 'Das Ergebnis kommt von selbst, sobald es da ist.', waiting: false, later: true }] : shown;
  }

  /** Führt etwas aus und sammelt, was es zeigt. Beginnt es einen Auftrag oder muss es sich anstellen, kommt das sofort zurück, und das Ergebnis geht später an den Assistenten. `agreed`: Der Nutzer hat dazu Ja gesagt. `patient`: Was nur ein paar Sekunden dauert, wartet er noch ab. */
  async #watch(work: () => Promise<void>, agreed: boolean, title: string, unheard: string[] = [], unseen?: true, patient = false): Promise<{ shown: Shown[]; later: boolean }> {
    const watched: Watched = { shown: [], running: [], unheard, ...(unseen ? { unseen } : {}) };
    let ended = false, told: number | undefined, detach = () => {};
    // Hält der Nutzer an, darf der Assistent nicht mit dem Auftrag auf Weiter warten. Sonst bliebe auch die nächste Nachricht liegen.
    const { signal } = this.#tools.live;
    const held = new Promise<void>((resolve) => { detach = resolve; if (signal?.aborted) resolve(); else signal?.addEventListener('abort', () => { resolve(); }, { once: true }); });
    const all = watching.run(watched, async () => {
      try { await this.#inLine(work, title, detach); } catch (error) { if (!(error instanceof Stopped)) this.#failed(error); }
      if (watched.running.length > 0) detach();
      await Promise.all(watched.running);
      ended = true;
      if (told !== undefined) this.#report(watched.shown.slice(told), agreed);
    });
    await Promise.race([all, held]);
    if (!ended && patient && !signal?.aborted) {
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([all, new Promise((resolve) => { timer = setTimeout(resolve, this.#tools.patienceMs ?? 5000); })]);
      clearTimeout(timer);
    }
    if (ended) return { shown: watched.shown, later: false };
    told = watched.shown.length;
    return { shown: watched.shown.slice(), later: true };
  }

  /** Muss etwas warten, bis Lexware frei ist, steht das so lange im Gespräch. Nach einem Neustart sieht der Nutzer daran, was nicht mehr drankam. */
  async #inLine(work: () => Promise<void>, title: string, onWait = () => {}): Promise<void> {
    const { store, live } = this.#tools;
    let line: number | undefined, begun = false;
    try {
      await live.patiently(work, (job) => {
        // Ein Auftrag kündigt sich selbst an.
        if (!this.#closed && line === undefined && (job === undefined || job === 'answer')) { line = store.add({ by: 'ritter', text: `${short(title)}: ${live.paused ? 'Das kommt dran, sobald du mich weitermachen lässt.' : 'Das kommt dran, sobald der laufende Auftrag fertig ist.'}`, state: 'running' }); this.#changed(); }
        onWait();
      }, short(title), () => { begun = true; });
    } catch (error) {
      if (error instanceof Stopped && line !== undefined && !this.#closed) { store.replace(line, { by: 'ritter', text: begun ? `Abgebrochen: ${short(title)}. Was schon fertig war, bleibt.` : `Zurückgenommen: ${short(title)}. Es ist nichts geschehen.` }); line = undefined; this.#changed(); }
      throw error;
    } finally { if (line !== undefined && !this.#closed) { store.remove(line); this.#changed(); } }
  }

  /** Bricht mittendrin ab und fragt nach dem Grund. Der steht im Gespräch, damit der Assistent sich danach richten kann. */
  halt(): void {
    const { live, assistant } = this.#tools, { works } = live.activity;
    if (live.paused || (!live.busy && works.length === 0)) return;
    const inLexware = works.some((w) => w.by === 'code' && w.state === 'running');
    live.pause();
    this.#haltedAt = this.#tools.store.list({ limit: 1 }).at(-1)?.id ?? 0;
    this.#say({ text: `Angehalten.${inLexware ? ' Ich habe mittendrin abgebrochen. Bevor ich weitermache, sehe ich nach, was davon in Lexware noch angekommen ist.' : ''} ${assistant ? 'Warum hast du angehalten? Soll ich weitermachen, etwas anders machen oder es lassen?' : 'Sag „Weiter“, wenn ich weitermachen soll, oder „Alles verwerfen“.'}` });
  }

  /** Lässt nach einem Halt weitermachen, auch den Assistenten, wenn er mitten im Denken war. */
  resume(): void {
    this.#tools.live.resume();
    const { assistant } = this.#tools;
    if (assistant && this.#interrupted) this.#next(() => this.#assist(assistant, '(Hinweis vom Belegritter: Der Nutzer hatte dich angehalten und lässt dich jetzt weitermachen. Er kann inzwischen in Lexware selbst etwas geändert haben. Mach da weiter, wo du warst. Was unter „offen“ noch läuft, meldet sich von selbst, fang es nicht noch einmal an.)'));
    this.#interrupted = false;
  }

  /** Verwirft alles, was läuft und ansteht, auch den Plan des Assistenten. */
  discard(how: { spareAgents?: boolean } = {}): void {
    this.#tools.live.stop(undefined, how);
    this.#tools.store.plan = undefined;
    this.#interrupted = false;
  }

  /** Der Nutzer hat dem Assistenten gesagt, wie es nach dem Halt weitergeht. */
  #goOn(discard: boolean): string {
    const { live } = this.#tools;
    if (!live.paused) return 'Es ist nichts angehalten.';
    const said = this.#tools.store.list({ limit: remembered }).some((m) => m.by === 'user' && m.id > this.#haltedAt && !this.#pressed.has(m.id));
    if (!said) return 'Das geht erst, wenn der Nutzer nach dem Halt gesagt hat, wie es weitergeht. Warte auf ihn.';
    // Diesen Faden nimmt der Assistent gerade selbst wieder auf.
    this.#interrupted = false;
    // Er selbst muss noch antworten, vielleicht wünscht sich der Nutzer stattdessen etwas anderes.
    if (discard) this.discard({ spareAgents: true }); else live.resume();
    return discard ? 'Verworfen. Was schon fertig war, bleibt.' : 'Es geht weiter. Was schon freigegeben war, braucht kein neues Ja. Das Ergebnis kommt von selbst.';
  }

  /** Was auf den Nutzer wartet, läuft und ansteht. */
  #open(): OpenWork[] {
    const { store, live } = this.#tools;
    return [
      ...store.waiting().map((m) => ({ id: `F${m.id}`, text: [m.text, ...(m as Heard).known ?? m.items ?? []].join('\n'), state: 'wartet auf das Ja des Nutzers' })),
      ...live.activity.works.filter((w) => w.by === 'code').map((w) => ({ id: `A${w.id}`, text: w.title ?? w.job ?? '', state: w.state === 'queued' ? 'steht an' : live.paused ? 'vom Nutzer angehalten' : 'läuft gerade' })),
    ];
  }

  /** Der Nutzer hat Ja gesagt und noch etwas dazu, etwa „ja passt, und die anderen auch“. Der Assistent darf dieses Ja weitergeben. Der Code lässt es nur gelten, wenn der Satz wirklich so anfängt, nach der einzigen offenen Frage kam und nichts einschränkt. */
  async #accept(id: string, fresh: (Message & { id: number })[]): Promise<Shown[]> {
    const { store } = this.#tools, waiting = store.waiting(), asked = waiting.find((m) => `F${m.id}` === id), task = asked && store.task(asked.id), said = fresh.at(-1);
    if (!asked || !task) throw new Error('Diese Frage ist schon beantwortet. Das ist in Ordnung, erwähn es nicht. Was noch wartet, zeigt „offen“.');
    if (waiting.length > 1 || needsButton(task) || fresh.length !== 1 || !said || said.id < asked.id || !startsWithYes(said.text)) throw new Error(`Dafür braucht es den Knopf „${asked.yes ?? 'Ja'}“. Sag dem Nutzer, dass davon noch nichts geschehen ist, und leg so lange nichts Neues vor.`);
    store.settle(asked.id, true);
    this.#changed();
    return this.#collect(() => this.#carryOut(task), asked.yes ?? 'Ja', [], undefined, true);
  }

  /** Nimmt etwas zurück, das der Nutzer doch nicht will. Sagt dem Assistenten, was daraus wurde. */
  #withdraw(id: string): string {
    const { store, live } = this.#tools, found = this.#open().find((o) => o.id === id), number = Number(id.slice(1));
    if (!found) return 'Das gibt es nicht mehr. Vielleicht ist es schon erledigt, sieh im Logbuch nach.';
    if (id.startsWith('F')) {
      store.settle(number, 'withdrawn');
      this.#changed();
      return 'Zurückgenommen. Es war noch nichts geschehen.';
    }
    live.stop(number);
    return found.state === 'steht an' ? 'Zurückgenommen. Es war noch nichts geschehen.' : 'Es lief schon und ist jetzt mittendrin abgebrochen. Was bis dahin geschah, bleibt. Sieh im Logbuch nach, ob der letzte Schritt noch ankam.';
  }

  /** Etwas im Hintergrund ist fertig. Der Assistent erfährt es und macht damit weiter. */
  #report(shown: Seen[], agreed: boolean): void {
    const { assistant } = this.#tools;
    // Fragt schon die Ausführung weiter, ist wieder der Nutzer dran. Leer ist es, wenn er angehalten hat.
    if (this.#closed || shown.length === 0) return;
    // Was nach einem Ja scheitert, muss der Nutzer im Wortlaut lesen.
    if (agreed) watching.run(undefined, () => { for (const s of shown) if (s.failed) { this.#say({ text: s.text, state: 'failed', ...(s.items ? { items: s.items } : {}), ...(s.page ? { page: s.page } : {}) }); s.told = true; } });
    // Er kann inzwischen getrennt sein.
    if (!assistant) return;
    if (shown.some((s) => s.waiting)) return;
    this.#results.push(...shown);
    this.#next(() => this.#assist(assistant, undefined, { pickUp: true }));
  }

  /** Was fertig wurde, kann fremden Text enthalten. Der Assistent bekommt es deshalb als Ergebnis eines Werkzeugs und nie als Satz des Nutzers. Hier steht nur, was er damit tun soll. `waits`: Der Nutzer hat inzwischen selbst etwas geschrieben. */
  #finishedText(arrived: Shown[], waits: boolean): string {
    const questions = this.#tools.workbench.questions().length, untold = arrived.some(unread);
    return `(Hinweis vom Belegritter: ${[
      'Im Hintergrund ist etwas fertig geworden. Das Ergebnis steht direkt über diesem Hinweis. Mach jetzt mit dem Auftrag weiter, falls noch etwas offen ist.',
      untold && 'Der Nutzer hat noch nicht alles davon gesehen: Sag ihm das Wichtige aus dem, was laut Ergebnis nicht im Gespräch steht.',
      !arrived.every(unread) && `${untold ? 'Was davon schon im Gespräch steht, bestätige' : 'Das Ergebnis samt seinen Hinweisen steht schon im Gespräch: Bestätige es'} nicht noch einmal und fass es nicht zusammen. Was dort über Belege und Buchungen steht, kommt vom Programm und stimmt. Stell davon nichts richtig.`,
      questions > 0 && `Sollten Belege gebucht oder aufgeräumt werden, ${questions === 1 ? 'gehört dazu noch eine offene Rückfrage' : `gehören dazu noch ${questions} offene Rückfragen`}: Sieh mit „rueckfragen“ nach und leg dem Nutzer gleich die erste vor.`,
      'Ob in der Buchhaltung sonst noch etwas offen ist, weißt du daraus nicht, behaupte es also nicht.',
      waits ? 'Der Nutzer hat inzwischen selbst etwas geschrieben: Antworte ihm darauf.' : !untold && 'Ist zu diesem Auftrag nichts mehr zu tun, antworte nur: NICHTS',
    ].filter(Boolean).join(' ')})`;
  }

  /** Die Frage, die ein geschriebenes Ja meint: die einzige offene, und sie steht ganz unten. Stellt der Assistent sie, darf noch sein Satz dazu folgen. Sonst bestätigte ein „ok“ zu etwas Neuem eine alte Frage. Was sich nicht zurückholen lässt, braucht den Knopf. */
  #lastAsked(): number | undefined {
    const { store } = this.#tools, [only, ...more] = store.waiting(), task = only && store.task(only.id);
    if (!task || more.length > 0 || needsButton(task)) return undefined;
    const since = store.list({ limit: remembered }).slice(0, -1).filter((m) => m.id >= only.id);
    // Fragt sein Satz selbst noch etwas, ist offen, was das Ja meint. Dann braucht es den Knopf.
    if (since.at(-1)?.id !== only.id && since.at(-1)?.text.trimEnd().endsWith('?')) return undefined;
    return since[0]?.id === only.id && since.length <= (store.goesOn(only.id) ? 2 : 1) && since.every((m) => m.by === 'ritter') ? only.id : undefined;
  }

  async answer(id: number, yes: boolean, also = false): Promise<void> { await this.accept(id, yes, also)(); }

  /** Nimmt die Antwort an oder lehnt sie gleich ab. Ausgeführt wird erst mit dem Aufruf dessen, was zurückkommt. Das kann dauern, und wie es ausging, steht im Gespräch. */
  accept(id: number, yes: boolean, also = false): () => Promise<void> {
    const { store } = this.#tools;
    const asked = store.waiting().find((m) => m.id === id), title = (also ? asked?.yesAlso : asked?.yes) ?? '', settled = store.settle(id, yes);
    // Das weiter reichende Ja gilt nur, wo es auch angeboten war.
    const task = (settled?.kind === 'rule' || settled?.kind === 'rules') && also && asked?.yesAlso ? { ...settled, alone: true as const } : settled;
    if (!task) throw new Refused('settled', 'Das ist schon erledigt.');
    this.#changed();
    return () => this.#follow(id, task, yes, title);
  }

  async #follow(id: number, task: ChatTask, yes: boolean, title: string): Promise<void> {
    const { store, assistant } = this.#tools;
    if (!yes) {
      // Mitten in einem größeren Auftrag muss er wissen, dass es so nicht weitergeht.
      // Im Halt entscheidet zuerst der Nutzer, wie es weitergeht.
      if (assistant && store.goesOn(id) && !this.#tools.live.paused) this.#next(() => this.#assist(assistant, '(Hinweis vom Belegritter: Der Nutzer hat eben Nein gesagt, davon ist also nichts geschehen. Frag ihn in einem kurzen Satz, was er anders möchte, oder mach mit dem weiter, was davon nicht abhängt. Leg nicht dasselbe noch einmal vor.)'));
      return;
    }
    if (!assistant || !store.goesOn(id)) return this.#inLine(() => this.#carryOut(task), title).catch((error: unknown) => { if (!(error instanceof Stopped)) this.#failed(error); });
    const { shown, later } = await this.#watch(() => this.#carryOut(task), true, title);
    if (!later) this.#report(shown, true);
  }

  /** Wartet, bis alle Sätze gelesen sind. */
  async settled(): Promise<void> { await this.#queue; }

  /** Worauf er an einem Tag von selbst zurückkommt. Der Nutzer sieht es in der Übersicht. */
  readonly followUps = {
    list: () => this.#tools.followUps.list(),
    add: (day: string, text: string) => { this.#tools.followUps.add(day, text); this.#tools.live.send({ type: 'changed', what: ['followUps'] }); },
    remove: (id: number) => { const gone = this.#tools.followUps.remove(id); this.#tools.live.send({ type: 'changed', what: ['followUps'] }); return gone; },
  };

  readonly mutes = {
    list: () => this.#tools.notes.muted(),
    set: (what: Proposal, off: boolean) => { this.#tools.notes.mute(what, off); this.#tools.live.send({ type: 'changed', what: ['notes'] }); },
  };

  notes(): NoteRow[] { return this.#tools.notes.list(); }
  removeNote(id: number): void {
    this.#tools.notes.remove(id);
    this.#tools.live.send({ type: 'changed', what: ['notes'] });
  }

  /** Das Erste, was der Nutzer nach dem Einrichten liest. */
  async welcome(): Promise<void> {
    const { store, workbench, assistant } = this.#tools;
    if (store.list({ limit: 1 }).length > 0) return;
    const { companyName } = workbench.overview();
    const { receipts, questions } = workbench.overview().open, waiting = receipts + questions, practice = workbench.stage === 'practice';
    const found = waiting === 0 ? '' : ` ${practice ? 'Dort' : 'In deinem Lexware'} ${waiting === 1 ? 'wartet ein neuer Beleg' : `warten ${waiting} neue Belege`}.`;
    this.#say({
      text: `Schön, dass du da bist! ${practice ? `Das hier ist ${companyName}, ein erfundener Betrieb zum Üben.` : `Ich habe mir ${companyName} schon angesehen.`}${found}${workbench.stage === 'read' ? ' Vorerst sehe ich nur zu und ändere nichts in Lexware.' : ''}${assistant ? ' Sag mir, was du brauchst, oder tippe unten auf einen Vorschlag. Neue Belege gibst du mir mit der Büroklammer.' : ' Such dir bitte noch eine KI aus, etwa Mistral oder Claude. Mit ihr verstehe ich, was du schreibst, und kann dir antworten.'}`,
      ...(assistant ? {} : { page: 'assistant' as const }),
    });
  }

  /** Eine Nachricht, um die der Nutzer nicht gebeten hat. */
  tell(message: Pick<Message, 'text' | 'items' | 'page' | 'state' | 'show'>): void { this.#say(message); }

  /** Kommt auf alles zurück, was bis heute auf Wiedervorlage liegt. Ohne Assistenten steht nur da, worum es geht. */
  followUp(): void {
    const { followUps, assistant, today } = this.#tools, due = followUps.list().filter((f) => f.day <= today());
    // Gestrichen wird, bevor der Assistent anfängt: Scheitert er, steht der Text trotzdem im Gespräch und kommt nicht jede Minute wieder.
    for (const { id, text } of due) {
      this.#say({ text: `Wiedervorlage: ${text}` });
      this.followUps.remove(id);
    }
    if (!assistant || due.length === 0) return;
    const which = due.length === 1 ? 'Die Wiedervorlage in der letzten Nachricht ist' : `Die ${due.length} Wiedervorlagen in den letzten Nachrichten sind`;
    this.#next(() => this.#assist(assistant, `(Hinweis vom Belegritter: ${which} heute dran. Der Nutzer hat gerade nichts gesagt. Sieh ${due.length === 1 ? 'nach dem Stand' : 'bei jeder nach dem Stand'} und sprich ihn an.)`, { unasked: true }));
  }

  /** Sagt von sich aus einen Hinweis, sobald keine Frage mehr wartet. Sonst gälte ein geschriebenes Ja nicht mehr ihr. */
  hint({ key, topic, text }: { key: string; topic: string; text: string }): void {
    this.#next(async () => { this.#hint(key, topic, text); });
  }

  /** `atOnce`: Er passt genau zu dem, was der Nutzer gerade tut, und kommt deshalb auch, wenn es heute schon einen gab. */
  #hint(key: string, topic: string, text: string, atOnce = false): void {
    const { store, hints, today } = this.#tools;
    if (!hints || hints.hinted(key) || (!atOnce && hints.hintedOn(today())) || store.waiting().length > 0 || this.mutes.list().includes('tipps')) return;
    hints.hint(key, today());
    this.#say({ text, sources: referencesOf([topic]) });
  }

  /** Erklärt etwas, wenn es zum ersten Mal vorgekommen ist, und danach nie wieder. Solange Rückfragen offen sind, würde es beim Durchgehen stören. */
  #tip(): void {
    const { hints, workbench } = this.#tools;
    if (!hints || workbench.questions().length > 0) return;
    const booked = workbench.log().filter((e) => e.receipt && e.outcome === 'done').map((e) => e.change);
    const tip = tips.find((t) => !hints.hinted(`tipp:${t.topic}`) && booked.slice(0, justNow).some((change) => t.when.test(change)) && !booked.slice(justNow).some((change) => t.when.test(change)));
    if (tip) this.#hint(`tipp:${tip.topic}`, tip.topic, `${tip.text} Soll ich dir mehr dazu sagen?`);
  }

  /** Fragt von sich aus nach dem ersten Vorgang, bei dem es etwas zu tun gibt. Wartet schon eine Frage auf den Nutzer, stellt er keine zweite. `done` erfährt, was damit erledigt ist. */
  suggest(nudges: Nudge[], done: (key: string, asked: boolean) => void): void {
    this.#next(async () => {
      const { store, followUps, workbench } = this.#tools;
      if (store.waiting().length > 0) return;
      // Solange er nachsieht, wartet der nächste Satz des Nutzers. Der Rest kommt in der nächsten Runde dran.
      const planned = followUps.list();
      let looked = 0;
      const muted = this.mutes.list();
      for (const nudge of nudges) {
        if (mutesNudge(muted, nudge.about)) continue;
        // Darauf kommt er an dem Tag zurück, den der Nutzer genannt hat.
        if (nudge.number && planned.some((f) => containsName(f.text, nudge.number!))) continue;
        if (++looked > 5) return;
        try {
          if (!await this.#suggestOne(nudge, workbench)) continue;
        } catch (error) {
          if (error instanceof Stopped || error instanceof Busy || troubleIn(error)) return;
          if (error instanceof TypeError) throw error;
          // Lexware kommt gerade mit diesem einen Beleg nicht zurecht. In der nächsten Runde versucht er es wieder.
          if (error instanceof LexwareError) continue;
          // In Lexware ist es schon erledigt, etwa mit einer Rechnung oder einem Schreiben des Nutzers. Dazu gibt es nichts zu fragen.
          done(nudge.key, false);
          continue;
        }
        return done(nudge.key, true);
      }
    });
  }

  async #suggestOne(nudge: Nudge, workbench: ChatTools['workbench']): Promise<boolean> {
    if (nudge.about === 'overdue') {
      if (!workbench.overview().transactionsRead) return false;
      const invoice = workbench.reports().invoices.find((i) => i.id === nudge.id);
      if (!invoice) return false;
      await this.#offerReminder(invoice, { kind: 'reminder', feeCents: 0 }, `${invoice.number ? `Die Rechnung ${invoice.number}` : 'Eine Rechnung'} ist seit ${nudge.days} Tagen überfällig, und in Lexware ist sie noch nicht bezahlt. `);
      return true;
    }
    if (nudge.about === 'taxReceipt') {
      const plan = (await workbench.planTaxReceipts()).find((p) => rateId(p.rate) === nudge.id);
      if (!plan) return false;
      this.#askTaxReceipts([plan]);
      return true;
    }
    const quote = workbench.sources('invoice').find((q) => q.id === nudge.id);
    if (!quote) return false;
    const which = `${quote.number ? `Das Angebot ${quote.number}` : 'Ein Angebot'} an ${quote.name}`;
    await this.#offerCarry(quote, 'invoice', {}, nudge.about === 'accepted' ? `${which} ist angenommen, und eine Rechnung dazu finde ich nicht. ` : `${which} ist ${nudge.days} Tage alt. Hat der Kunde zugesagt? `);
    return true;
  }

  /** Die Kurzmeldung des Tages. Der Assistent macht daraus ein Gespräch. */
  greet(message: Pick<Message, 'text' | 'items' | 'page'>): void {
    this.#say(message);
    const { assistant } = this.#tools;
    if (assistant) this.#next(() => this.#assist(assistant, '(Hinweis vom Belegritter: Das ist die Kurzmeldung des Tages, der Nutzer sieht sie schon. Er hat gerade nichts gesagt. Sprich ihn in zwei bis vier Sätzen an, nenne das Dringendste und biete an, die offenen Fragen jetzt gemeinsam durchzugehen. Sieh vorher nach, worum es in den Rückfragen und bei überfälligen Rechnungen geht.)', { unasked: true }));
  }

  /** Eine Antwort des Modells kann noch unterwegs sein. Sie kommt dann nirgends mehr an. */
  close(): void {
    this.#closed = true;
    this.#tools.store.close();
    this.#tools.notes.close();
    this.#tools.followUps.close();
  }

  #changed(): void { this.#tools.live.send({ type: 'changed', what: ['chat'] }); }
  /** `known` ist, was der Assistent statt der Zeilen erfährt: mehr, etwa die Einzelheiten zu Treffern, oder weniger, etwa keinen Mailtext. */
  #say({ known, own, ...message }: Omit<Message, 'by'> & { known?: string[]; own?: true }, task?: ChatTask): void {
    if (this.#closed) return;
    // „… Ltd.“ am Satzende brächte einen zweiten Punkt mit.
    message.text = message.text.replace(/(?<!\.)\.\.(?!\.)/g, '.');
    // Ein Fehlversuch geht nur an den Assistenten. Er versucht es anders oder erklärt selbst, woran es liegt.
    if (message.state === 'failed' && this.#watched) { this.#watched.shown.push({ text: message.text, ...(message.items ? { items: message.items } : {}), ...(message.page ? { page: message.page } : {}), waiting: false, failed: true }); return; }
    if (this.#watched?.unseen && message.state === undefined) { const rows = known ?? message.items; this.#watched.shown.push({ text: message.text, ...(rows ? { items: rows } : {}), waiting: false, unseen: true }); return; }
    const waiting = message.state === 'waiting', id = this.#tools.store.add({ by: 'ritter', ...message, ...(known ? { known } : {}), ...(own ? { own } : {}) }, task, waiting && !!this.#watched);
    const items = known ?? [...message.items ?? [], ...(message.sales ? [`Gesamt ${euro(message.sales.grossCents)}, davon ${euro(message.sales.taxCents)} Umsatzsteuer`, ...(message.sales.serviceAssumed ? ['Der Nutzer hat keinen Leistungstag genannt, angenommen ist heute.'] : [])] : [])];
    this.#watched?.shown.push({ id, text: message.text, ...(items.length > 0 ? { items } : {}), waiting });
    this.#changed();
  }
  /** Der Auftrag passt so auf nichts, auf mehreres, oder es fehlt eine Angabe. Der Assistent versucht es anders oder fragt in eigenen Worten nach. Nach einem Knopf liest es der Nutzer. */
  #lack(lacks: Lacks, message: Omit<Message, 'by' | 'state'>): void {
    if (!this.#watched) return this.#say(message);
    this.#watched.shown.push({ text: message.text, ...(message.items ? { items: message.items } : {}), waiting: false, lacks });
  }
  #failed(error: unknown): void {
    // Nach einem Halt ist das eine Auskunft und kein Fehler.
    if (error instanceof Refused && error.code === 'halted') return this.#say({ text: error.message });
    if (error instanceof LimitReached && !this.#tools.store.waiting().some((m) => m.yes === goOnText)) return this.#ask({ text: `${error.message} Soll er trotzdem weiterarbeiten?`, yes: goOnText, page: 'limit' }, { kind: 'goOn' });
    this.#say({ text: error instanceof LimitReached ? `${error.message} Drück oben auf „${goOnText}“, wenn er weitermachen soll.` : explain(error), state: 'failed' });
    // Noch vor dem Auftrag ist Zeit für den Antrag. Nach dem Hotelbeleg ist es dafür meist zu spät.
    const trip = error instanceof CustomerAbroad ? saleAbroad(error.sale, this.#tools.today()) : undefined;
    if (trip) this.#hint(trip.key, trip.topic, trip.text, true);
  }
  #ask(message: Omit<Message, 'by' | 'state'> & { yes: string; known?: string[] }, task: ChatTask): void {
    const own = this.#watched?.unheard ?? [];
    const notes = own.length > 0 ? [`Bitte prüfen, das hat die KI selbst eingesetzt: ${own.join(', ')}`] : [];
    this.#say({ ...message, ...(notes.length > 0 ? { items: [...notes, ...message.items ?? []] } : {}), ...(message.known && notes.length > 0 ? { known: [...notes, ...message.known] } : {}), state: 'waiting' }, task);
  }

  /** Führt einen Auftrag aus. Was in Lexware etwas ändert, zeigt er erst und wartet auf ein Ja. */
  async #carry(order: Order): Promise<void> {
    const { workbench, today } = this.#tools;
    if (workbench.over) return this.#say({ text: workbench.over, page: 'overview' });
    if (order.command === 'taxNumber') return this.#ask({ text: `Ist ${order.number} die Steuernummer deines Betriebs? Ich setze sie in Überweisungen ans Finanzamt ein, wenn deine Regel das vorsieht. Sie bleibt auf diesem Rechner, bis du so eine Überweisung vorbereiten lässt.`, yes: 'Steuernummer merken' }, { kind: 'taxNumber', number: order.number });
    if (commands[order.command].effect === 'write' && workbench.stage === 'read') return this.#say({ text: readOnlyText });
    if (workbench.stage === 'practice' && onlyReal.has(order.command)) return this.#lack('practice', { text: `Das geht erst in deinem eigenen Lexware, denn hier ist alles erfunden: ${commands[order.command].what}.${order.command === 'deleteReceipt' ? ' Den doppelten kann ich aber beiseitelegen, sobald er unter den Rückfragen steht. Dorthin kommt er, wenn ich die neuen Belege buche.' : ''}` });
    this.#last = order.command;
    switch (order.command) {
      case 'help': return this.#help();
      case 'show': return this.#show(order);
      case 'openQuestions': return this.#openQuestions();
      case 'status': return this.#status();
      case 'openInvoices': return this.#openInvoices(order.name);
      case 'readMonth': {
        const { period } = order;
        const month = period?.from ?? shiftMonth(today().slice(0, 7), -1);
        if (period && period.from !== period.to) return this.#lack('missing', { text: 'Ich zähle immer einen Monat zusammen. Welchen möchtest du sehen?' });
        return this.#begin({ job: 'readMonth', month }, `Ich zähle ${monthLabel(month)} zusammen.`);
      }
      case 'reviewTaxes': return this.#reviewTaxes(order);
      case 'showOutlook': return this.#outlook();
      case 'sumPeriod': return this.#sumPeriod(order);
      case 'exportMonth': return this.#handOver(order.period);
      case 'prepareVat': return this.#vat(order.period);
      case 'fetchBwa': return this.#bwa(order.period);
      case 'collectBinder': {
        const { period, kind, name, category } = order;
        if (!period) return this.#lack('missing', { text: 'Aus welcher Zeit sollen die Belege sein? Sag es bitte noch einmal mit einem Monat, einem Quartal oder einem Jahr dazu.' });
        const what = [category && `Kategorie „${category}“`, name && `${kind === 'income' ? 'Kunde' : 'Name'} „${name}“`].filter(Boolean).join(', ') || { expenses: 'alle gebuchten Ausgaben', income: 'alle Einnahmen', all: 'alle Einnahmen und Ausgaben' }[kind];
        return this.#begin({ job: 'collectBinder', binder: { ...period, kind, ...(category ? { category } : {}), ...(name ? { supplier: name } : {}) } }, `Ich stelle die Mappe zusammen: ${what}, ${span(period)}.`);
      }
      case 'fetchFromBank': return this.#ask({ text: 'Soll ich Lexware die neuesten Umsätze bei deiner Bank abrufen lassen? Will die Bank eine TAN oder deine Zugangsdaten, gibst du sie selbst in Lexware ein.', yes: 'Umsätze abrufen' }, { kind: 'job', order: { job: 'fetchFromBank' } });
      case 'readTransactions': return this.#begin({ job: 'readTransactions' }, 'Ich hole die Umsätze und suche passende Belege.');
      case 'searchMail': {
        // Nach dem Postfach fragt er erst, wenn es jemand braucht.
        const mail = workbench.mailState;
        if (mail === 'unavailable') return this.#say({ text: 'Leg den Beleg bitte in deinen Belegordner, dann nehme ich ihn von dort.', page: 'receipts' });
        if (mail === 'off' || mail === 'waiting') return this.#say({ text: 'Dafür brauche ich einmal Zugang zu deinem Postfach. Ich lese nur und verschicke nichts.', page: 'mail' });
        return this.#begin({ job: 'searchMail' }, 'Ich suche in deinem Postfach.');
      }
      case 'searchAmazon': return this.#begin({ job: 'searchAmazon' }, 'Ich suche in deinen Bestellungen bei Amazon.');
      case 'checkBooks': return this.#begin({ job: 'checkBooks' }, 'Ich prüfe deinen Bestand.');
      case 'previewReceipts': return this.#begin({ job: 'previewReceipts' }, 'Ich sehe mir die neuen Belege an.');
      case 'suggestRules': return this.#begin({ job: 'suggestRules' }, 'Ich sehe nach, wie du bisher gebucht hast.');
      case 'uploadReceipts': {
        const { folder, waiting } = await workbench.inbox();
        if (waiting.length === 0) return this.#say({ text: `In deinem Ordner liegt kein neuer Beleg. Leg ihn hier hinein: ${folder}` });
        return this.#ask({ text: `${oneOrMany(waiting.length, 'Ein Beleg liegt', 'Belege liegen')} in deinem Ordner. Soll ich ${waiting.length === 1 ? 'ihn' : 'sie'} zu Lexware hochladen? Danach ${waiting.length === 1 ? 'liegt die Datei' : 'liegen die Dateien'} im Unterordner „erledigt“, gelöscht wird nichts.`, items: cut(waiting), yes: 'Belege hochladen' }, { kind: 'job', order: { job: 'uploadReceipts' } });
      }
      case 'bookReceipts': {
        const { waiting } = await workbench.inbox(), inbox = waiting.length, book: NewJob = { job: 'bookReceipts' };
        // Wer das Buchen schon verlangt hat, soll an der Frage etwas Neues sehen, nämlich welche Belege es sind.
        const rows = workbench.receipts().filter((r) => ['waiting', 'clear', 'doubtful'].includes(r.state)), fresh = rows.map(named), how = 'Was ich schon sicher kenne, buche ich gleich. Den Rest zeige ich dir vorher mit der Kategorie.', old = workbench.perhapsBooked(rows.flatMap((r) => r.date ?? []));
        const elsewhere = old ? ` Der älteste Beleg ist vom ${german(old)}. Hat bis zu einem Tag schon jemand anders gebucht, etwa eine Kanzlei? Dann nenn mir zuerst diesen Tag, damit nichts doppelt gebucht wird.` : '';
        if (inbox > 0) {
          return this.#ask({ text: `Soll ich die neuen Belege buchen? ${oneOrMany(inbox, 'Einer liegt', 'liegen')} noch in deinem Ordner, ${inbox === 1 ? 'den' : 'die'} lade ich zuerst zu Lexware hoch. ${how}${elsewhere}`, items: cut([...fresh, ...waiting.map((file) => `Im Ordner: ${file}`)]), yes: 'Hochladen und buchen' }, { kind: 'job', order: book, first: { job: 'uploadReceipts' } });
        }
        // Darf zu keinem dieser Belege eine Regel allein buchen, sieht er sie sich nur an. Gefragt wird danach, mit den Kategorien.
        // Der Auftrag liest die Liste neu und den Lieferanten vom Beleg. Findet er dabei doch etwas, das eine Regel allein buchen dürfte, fragt er trotzdem, denn so steht es hier.
        if (!workbench.mayBookAlone(rows.map((r) => r.supplier))) {
          // Die Ankündigung wird am Ende durch das Ergebnis ersetzt. Die Frage nach dem Tag muss vor dem Ja noch dastehen.
          if (elsewhere) this.#say({ text: elsewhere.trim() });
          return this.#begin({ ...book, onlyAsk: true }, 'Ich sehe mir die neuen Belege an. Bevor ich etwas buche, zeige ich dir die Kategorien.');
        }
        if (fresh.length === 0) return this.#ask({ text: `Soll ich die neuen Belege buchen? ${how}${elsewhere}`, yes: 'Belege buchen' }, { kind: 'job', order: book });
        return this.#ask({ text: `Soll ich ${fresh.length === 1 ? 'diesen Beleg' : `diese ${fresh.length} Belege`} buchen? ${how}${elsewhere}`, items: cut(fresh), yes: 'Belege buchen' }, { kind: 'job', order: book });
      }
      case 'linkTransactions': {
        const sure = workbench.transactions().filter((l) => l.state !== 'assigned' && !l.settled && l.match?.sure);
        return this.#ask({ text: 'Soll ich die Zahlungen zuordnen? Ich erledige nur, was eindeutig ist, und buche Privates nach deinen Regeln.', yes: 'Zahlungen zuordnen', ...(sure.length > 0 ? { items: ['Nach dem Stand von eben sind das:', ...cut(sure.map((l) => `${describeLine(l)}: ${l.match!.message}`))] } : {}) }, { kind: 'job', order: { job: 'linkTransactions', seen: sure.slice(0, shown).map((l) => ({ id: l.id, message: l.match!.message })) } });
      }
      case 'reviewBookings': return this.#ask({ text: 'Soll ich frühere Buchungen mit deinen heutigen Regeln vergleichen? Was nicht mehr passt, lege ich dir als Rückfrage vor.', yes: 'Buchungen vergleichen' }, { kind: 'job', order: { job: 'reviewBookings' } });
      case 'newRule': return this.#askToKeep(order);
      case 'fixRule': return this.#fixRule(order);
      case 'remember': return this.#remember(order.text);
      case 'notes': return this.#recall(order.name);
      case 'recallWork': return this.#recallWork(order);
      case 'explainBooking': return this.#explain(order);
      case 'draftSales': return this.#sales(order);
      case 'remind': return this.#remind(order);
      case 'splitPrivate': return this.#splitPrivate(order);
      case 'splitLoan': return this.#splitLoan(order);
      case 'linkPayment': return this.#linkPayment(order);
      case 'release': return this.#release(order);
      case 'addContact': return this.#addContact(order);
      case 'editContact': return this.#editContact(order);
      case 'archiveContact': return this.#archive(order);
      case 'remarkPayment': return this.#remark(order);
      case 'hideTransaction': return order.back ? this.#showAgain(order) : this.#hide(order);
      case 'rebook': return this.#rebook(order);
      case 'confirmPayments': return this.#confirmPayments(order);
      case 'bookTogether': return this.#together(order);
      case 'bookTransit': return this.#transit(order);
      case 'settleReturn': return this.#settleReturn(order);
      case 'bookPayout': return this.#payout(order);
      case 'bookTrip': return this.#trip(order);
      case 'bookMeals': return this.#meals(order);
      case 'ownReceipt': return this.#own(order);
      case 'taxReceipt': return this.#taxReceipt();
      case 'bookTakings': return this.#takings(order);
      case 'downPayment': case 'closingInvoice': return this.#projectInvoice(order);
      case 'complain': return this.#complain(order);
      case 'seriesInvoice': return this.#series(order);
      case 'changeSeries': return this.#changeSeries(order);
      case 'paidPrivately': return this.#paidPrivately(order);
      case 'undoPrivate': return this.#undoPrivate(order);
      case 'cashEntry': return this.#cash(order);
      case 'cancelCash': return this.#cancelCash(order);
      case 'checkBalance': return this.#balance(order);
      case 'showCash': return this.#showCash(order);
      case 'readCompany': return this.#readCompany();
      case 'draftStanding': return this.#standing(order);
      case 'unpaidBills': return this.#unpaid(order.name);
      case 'prepareTransfers': return this.#transfers(order.name);
      case 'draftLikeLast': return this.#likeLast(order);
      case 'invoiceFromQuote': case 'furtherDocument': return this.#carryForward(order);
      case 'changeDraft': return this.#askToChange(await workbench.planDraftChange({ id: order.id, kind: order.kind, fields: order.fields, wish: order.said }, order.version));
      case 'finishDraft': return this.#finishDraft(order);
      case 'deleteDraft': return this.#deleteDraft(order);
      case 'deleteReceipt': return this.#deleteReceipt(order);
      case 'cancelInvoice': return this.#cancelInvoice(order);
      case 'writeOff': return this.#writeOff(order);
      case 'markQuote': return this.#markQuote(order);
      case 'creditInvoice': return this.#creditInvoice(order);
      case 'sendDocument': return this.#sendDocument(order);
      default: return order satisfies never;
    }
  }

  /** Erst, was gerade sinnvoll ist, dann alles, was geht. */
  #help(): void {
    const { workbench } = this.#tools, steps = nextSteps(workbench.situation()).slice(0, 3);
    this.#say({ text: 'Das würde ich als Nächstes machen. Sag es mir oder tippe unten darauf:', items: steps.map(({ command, why }) => `${why} „${commands[command].say}“`) });
    this.#say({ text: 'Und das kann ich alles. Sag es in deinen eigenen Worten:', items: Object.entries(topics).map(([topic, names]) => `${topic}: ${names.filter((n) => workbench.stage !== 'practice' || !onlyReal.has(n)).map((n) => `„${commands[n].say}“`).join(', ')}`) });
  }

  /** Eine Rückfrage, die der Nutzer im Gespräch beantwortet hat. Vor dem Buchen sieht er noch einmal genau, was geschieht. */
  async #askToBook(id: number, { meal, ...said }: Named & { meal?: Meal; separate?: boolean }): Promise<void> {
    const { row, shares, named, doubts, needsMeal } = await this.#tools.workbench.planAnswer(id, said);
    const parts = (named?.parts ?? []).map((p) => `„${row.positions?.[p.position - 1]?.text ?? row.supplier}“ geht auf ${p.category}`);
    if (needsMeal && !meal) throw new Refused('meal', 'Zu einem Geschäftsessen gehören der Anlass und alle Teilnehmer.');
    const as = shares.map((s) => s.owed ? `${s.category}, ${euro(s.grossCents)} ohne Umsatzsteuer. Die ${s.taxPercent} %, also ${euro(owedCents(s.grossCents, s.taxPercent))}, meldest du dem Finanzamt selbst.` : `${s.category}, ${euro(s.grossCents)} mit ${s.taxPercent} % Umsatzsteuer${s.lost ? ', die du nicht zurückbekommst' : ''}`), label = `${row.supplier}${row.number ? `, Nr. ${row.number}` : ''}`;
    // Was der Nutzer nicht selbst so genannt hat, war ein Vorschlag der KI. Das steht dann im Logbuch.
    const heard = (this.#cause ?? '').toLowerCase(), suggested = [named?.category, ...(named?.parts ?? []).map((p) => p.category)].some((c) => c !== undefined && !heard.includes(c.toLowerCase())), model = suggested ? this.#tools.mind?.model : undefined;
    const asset = shares.some(needsAsset) ? true as const : undefined, small = shares.find(tooSmallForAsset);
    // Was er selbst für falsch hält, schlägt er nicht vor. Nennt der Nutzer die Kategorie, entscheidet er.
    if (suggested && small) return this.#lack('missing', { text: `„${small.category}“ zählt in Lexware zum Anlagevermögen und passt bis 250 € netto nicht. Nimm eine Kategorie, die sofort als Ausgabe zählt: für Geräte Werkzeuge und Kleingeräte, für ein Programm oder Abo eine für Lizenzen oder laufende Kosten.` });
    // Hat der Nutzer schon gesagt, dass es ein zweiter Kauf ist, fragt er nicht noch einmal danach.
    const twin = row.twin && !said.separate;
    this.#outdate(id);
    this.#ask({
      text: twin ? `Der Beleg von ${row.supplier} ist vielleicht doppelt. Soll ich ihn trotzdem buchen?` : `Soll ich diesen Beleg von ${row.supplier} so buchen?`, show: questionsToShow([row]), yes: twin ? 'Trotzdem buchen' : 'Beleg buchen',
      items: [`${label}${row.date ? `, ${german(row.date)}` : ''}`, ...parts, ...as, ...(needsMeal && meal ? mealLines(meal) : []), ...[...doubts, ...shares.filter(tooSmallForAsset).map((s) => `Bis 250 € netto ist das sofort eine Ausgabe. ${s.category} zählt in Lexware zum Anlagevermögen und passt dafür nicht.${s.category === 'Software' ? '' : ' Besser ist Werkzeuge und Kleingeräte.'}`)].map((d) => remindOfUsual(d, shares.map((s) => s.category))), ...(asset ? [toDepreciate] : [])],
    }, { kind: 'question', id, label, ...(asset ? { asset } : {}), as: [...new Set(shares.map((s) => s.category))].join(' und '), ...named, ...(model ? { model } : {}), ...(needsMeal && meal ? { meal } : {}) });
  }

  /** Ob dem Nutzer genau diese Sammelfrage schon vorliegt. Noch einmal gestellt, kämen die übrigen Belege nie dran. */
  #usualWaits(): boolean {
    const { store, workbench } = this.#tools, now = usualAtOnce(workbench.questions().filter((q) => q.asUsual)).map((q) => `${q.id} ${usualAs(q)}`).join();
    return now !== '' && store.waiting().some(({ id }) => { const task = store.task(id); return task?.kind === 'usual' && task.rows.map((r) => `${r.id} ${r.as}`).join() === now; });
  }

  /** Fragt einmal für alle Belege, bei denen nur eine Regel fehlt. Alles mit einem anderen Zweifel bleibt eine eigene Frage. */
  #askAsUsual(): void {
    const all = this.#tools.workbench.questions().filter((q) => q.asUsual), rows = usualAtOnce(all);
    if (rows.length === 0) return this.#lack('none', { text: 'Es gibt keine Rückfrage, bei der sonst alles klar ist. Geh sie einzeln durch.' });
    for (const { id } of rows) this.#outdate(id);
    this.#ask({
      text: `${rows.length === 1 ? 'Soll ich diesen Beleg' : `Soll ich diese ${rows.length} Belege`} so buchen? Die Kategorie kommt aus ${rows.length === 1 ? 'deiner Regel' : 'deinen Regeln'} oder deinen früheren Buchungen.${rows.some((q) => q.few) ? ` ${rows.length === 1 ? 'Ich frage trotzdem' : 'Ich frage einmal für alle'}, weil ich von ${new Set(rows.map((q) => q.supplier)).size === 1 ? 'diesem' : 'manchen'} Lieferanten noch zu wenig Gebuchtes zum Vergleichen habe und deshalb nicht sehe, ob ein Betrag ungewöhnlich ist.` : ''}${all.length > rows.length ? ` ${oneOrMany(all.length - rows.length, 'Ein weiterer kommt', 'weitere kommen')} danach dran.` : ''}${rows.length > shown ? ` Einzeln ansehen kannst du hier die ersten ${shown}, alle anderen unter „Rückfragen“.` : ''}`, yes: rows.length === 1 ? 'Beleg buchen' : `${rows.length} Belege buchen`, show: questionsToShow(rows),
      items: [...usualLines(rows), ...(rows.some((q) => q.doubts.some((d) => d.includes(onlyCompanyCar))) ? [`Bedenke: ${onlyCompanyCar}`] : [])],
    }, { kind: 'usual', rows: rows.map((q) => ({ id: q.id, as: usualAs(q) })) });
  }

  /** Ob die Datei eines Belegs an den KI-Anbieter darf, entscheidet der Nutzer für jeden einzeln. */
  #askToSend(id: number): void {
    const row = this.#tools.workbench.questions().find((q) => q.id === id);
    if (!row) throw new Refused('settled', 'Diese Frage ist schon erledigt.');
    if (!row.maySend) throw new Refused('readable', 'Diesen Beleg konnte ich selbst lesen. Er bleibt auf deinem Rechner.');
    const { mind } = this.#tools;
    if (!mind) throw new Refused('aiOff', 'Der Assistent ist nicht eingerichtet.');
    this.#outdate(id);
    this.#ask({
      text: `Den Beleg von ${row.supplier} kann ich nicht sicher lesen. Darf ich ihn an ${mind.company} schicken, damit ${mind.model} ihn abliest?`, show: questionsToShow([row]), yes: 'Diesen Beleg senden',
      items: row.doubts,
    }, { kind: 'readAgain', id, to: whoReads(mind) });
  }

  /** Der Nutzer hat einen Beleg auf der Seite „Rückfragen“ beantwortet. Fragt das Gespräch auch danach, gilt das nicht mehr. Für die übrigen Belege einer Sammelfrage fragt er neu. */
  answered(question: number): void {
    const { store, workbench } = this.#tools;
    const together = store.waiting().some(({ id }) => { const task = store.task(id); return task?.kind === 'usual' && task.rows.some((r) => r.id === question); });
    this.#outdate(question);
    if (together && workbench.questions().some((q) => q.asUsual)) this.#askAsUsual();
  }

  /** Will der Nutzer den Beleg anders buchen oder selbst übernehmen, gilt die vorige Frage dazu nicht mehr. */
  #outdate(question: number): void {
    const { store } = this.#tools;
    for (const { id } of store.waiting()) {
      const task = store.task(id);
      if (task?.kind === 'usual' && task.rows.some((r) => r.id === question)) store.settle(id, 'withdrawn');
      if ((task?.kind !== 'question' && task?.kind !== 'readAgain') || task.id !== question) continue;
      store.settle(id, 'withdrawn');
    }
    this.#changed();
  }

  /** Legt einen Beleg vor, dessen Angaben jetzt ein Modell oder der Nutzer geliefert hat. */
  async #afterReading({ question }: ReadAgain, category?: string): Promise<void> {
    const row = this.#tools.workbench.questions().find((q) => q.id === question);
    if (!row) return this.#say({ text: 'Dieser Beleg ist inzwischen erledigt.' });
    if ((row.proposal || category) && !row.needsMeal) return this.#askToBook(row.id, given({ category }));
    return this.#say({ text: `Der Beleg von ${row.supplier} ist erfasst. ${row.needsMeal ? 'Mir fehlen noch Anlass und Teilnehmer.' : 'Auf welche Kategorie gehört er?'}`, items: [[row.number && `Nr. ${row.number}`, row.date && german(row.date), amountOf(row)].filter(Boolean).join(', '), ...row.doubts].filter(Boolean), show: questionsToShow([row]), page: 'questions' });
  }

  #openQuestions(): void {
    const rows = this.#tools.workbench.questions();
    if (rows.length === 0) return this.#say({ text: 'Gerade ist keine Rückfrage offen.' });
    const { stage } = this.#tools.workbench, usual = rows.filter((q) => q.asUsual).length, ask = usual > 0 && stage !== 'read' && !this.#watched?.unseen;
    const rest = ask ? rows.length - usual : rows.length;
    this.#say({ text: `${oneOrMany(rows.length, 'Eine Rückfrage wartet', 'Rückfragen warten')} auf dich. Tippe auf einen Beleg, um ihn anzusehen.${ask ? ` ${usual === rows.length ? 'Es fehlt nur dein Ja, siehe unten.' : `Bei ${usual === 1 ? 'einer' : `${usual} davon`} fehlt nur dein Ja, siehe unten.`}` : ''}${rest > 1 ? ` ${ask ? 'Die anderen' : 'Alle'} können wir einzeln durchgehen, sag einfach „Geh sie mit mir durch“.` : ''}`, items: cut(rows.map((q) => `${q.supplier}: ${q.doubts.join(' ')}`)), show: questionsToShow(rows), page: 'questions' });
    if (ask) this.#askAsUsual();
  }

  /** Was ein Beleg zu Steuer und Zahlung sagt, für den Assistenten. */
  #printed(name: string, id: string): string[] {
    const remarks = this.#tools.workbench.remarks(id);
    return remarks?.length ? [`Auf dem Beleg von ${name} steht: ${remarks.map((r) => `„${r}“`).join(' ')}`] : [];
  }

  /** Was er zu passenden Belegen sagt, die noch nicht gebucht sind. Ungelesene liest er dafür: Eine fremde Bankverbindung muss auffallen, bevor der Nutzer überweist, nicht erst beim Buchen. */
  async #notBooked(fits: (row: ReceiptRow) => boolean): Promise<string[]> {
    const { workbench } = this.#tools, rows = () => workbench.receipts().filter((r) => ['waiting', 'clear', 'doubtful', 'question'].includes(r.state) && fits(r)).slice(0, fewFound);
    const unread = rows().filter((r) => r.state === 'waiting').map((r) => r.id);
    let failed = '';
    if (unread.length > 0) {
      try { await workbench.look(unread); } catch (error) {
        if (isStop(error)) throw error;
        failed = ` Lesen konnte ich ihn gerade nicht: ${explain(error)} Ob die Bankverbindung stimmt, weiß ich deshalb nicht.`;
      }
    }
    return rows().map((r) => `${[r.supplier, r.number, amountOf(r)].filter(Boolean).join(', ')}, noch nicht gebucht: ${r.reason}${r.state === 'waiting' ? failed : ''}`);
  }

  /** Sucht heraus, was der Nutzer sehen will. Ist es eindeutig, geht es gleich auf. */
  async #show({ kind, name, number, day, cents: amounts = [], newest, types, drafts, period, quiet, unseen }: OrderOf<'show'>): Promise<void> {
    const { workbench, live } = this.#tools;
    const inTime = (date?: string) => (!day || !!date?.endsWith(day)) && (!period || !!day || (!!date && date.slice(0, 7) >= period.from && date.slice(0, 7) <= period.to));
    let found: Viewable[], known: string[];
    if (kind === 'transaction') {
      if (workbench.transactions().length === 0) {
        if (!await this.#readPayments()) return;
      }
      const fits = meant(given({ day, name }));
      const lines = workbench.transactionsLike((line) => fits(line) && inTime(line.date) && (amounts.length === 0 || amounts.includes(Math.abs(line.cents))));
      found = lines.map((t) => ({ kind: 'transaction', id: t.id, label: `${t.name || t.purpose}, ${german(t.date)}, ${euro(t.cents)}` }));
      const remarks = new Map(workbench.transactions().map((t) => [t.id, [t.settled && 'abgehakt, von jemand anderem gebucht', t.remark && `Notiz: ${t.remark}`]]));
      known = lines.map((t) => [t.name, german(t.date), euro(t.cents), t.purpose, ...remarks.get(t.id) ?? []].filter(Boolean).join(', '));
      const [only] = lines;
      if (only && lines.length === 1 && this.#watched && isDeposit(only) && workbench.transactions().some((l) => l.id === only.id && l.state !== 'assigned' && !l.settled)) known.push(await this.#fromTill(only));
    } else {
      await workbench.freshen();
      const numbered = number ? workbench.documentsLike((e) => !!e.number && containsName(e.number, number)) : [];
      const entries = number ? numbered : workbench.documentsLike((e, alsoCalled) => calledLike(name)(e, alsoCalled) && (!types || types.includes(e.type)) && (!drafts || e.status === 'draft') && inTime(e.date) && (amounts.length === 0 || amounts.includes(e.grossCents)));
      found = entries.map((e) => ({ kind: 'document', id: e.id, label: documentLabel(e) }));
      known = entries.map((e) => [documentLabel(e), ...(e.openCents ? [`davon offen ${euro(e.openCents)}`] : []), statusWords[e.status] ?? e.status].join(', '));
      if (entries.length <= fewFound && this.#watched) known.push(...await this.#notBooked((r) => entries.some((e) => e.id === r.id)));
      if (entries.length <= fewFound) known.push(...entries.flatMap((e) => this.#printed(e.name, e.id)));
    }
    // Ohne die Positionen fragt der Assistent den Nutzer nach Preisen, die im Beleg stehen.
    if (kind !== 'transaction' && this.#watched && (found.length === 1 || newest) && found[0]) known.splice(1, 0, ...await workbench.soldItems(found[0].id));
    const what = kind === 'transaction' ? 'Umsatz' : 'Beleg', time = period && !day && !number ? ` (${span(period)})` : '';
    if (found.length === 0) return this.#lack('none', { text: `Dazu finde ich${time} keinen ${what}${name ? ` von oder an „${name}“` : ''}. Nenn mir bitte einen Namen, eine Nummer, einen Tag oder einen Betrag.` });
    known = [...known.slice(0, shownToAssistant), ...(known.length > shownToAssistant ? [`und ${known.length - shownToAssistant} weitere, grenz die Suche ein`] : [])];
    // Sonst schließt das Modell aus dem jüngsten Treffer, wie weit die Umsätze zurückreichen.
    if (kind === 'transaction') {
      const days = workbench.transactions().map((t) => t.date).sort();
      known = [...known, `Gelesen sind Umsätze vom ${german(days[0]!)} bis ${german(days.at(-1)!)}.`];
    }
    if (unseen && this.#watched) { this.#watched.shown.push({ text: `${oneOrMany(found.length, 'Einer passt', 'passen')}.`, items: known, waiting: false, unseen: true }); return; }
    const [first] = found;
    if (first && (found.length === 1 || newest)) {
      this.#say({ text: found.length === 1 ? `Hier ist der ${what}${time}:` : `Das ist der neueste von ${found.length}${time}:`, show: [first], known });
      if (!quiet) live.send({ type: 'show', what: first });
      return;
    }
    this.#say({ text: `Ich finde ${found.length} ${kind === 'transaction' ? 'Umsätze' : 'Belege'}${time}${found.length > shown ? `, hier sind die ${shown} neuesten` : ''}. Welchen möchtest du sehen?`, show: found.slice(0, shown), known });
  }

  /** Woher eine Bareinzahlung kam, steht oft schon im Kassenbuch. Dann fragt der Assistent den Nutzer nicht danach. */
  async #fromTill(line: { date: string; cents: number }): Promise<string> {
    try {
      const { entries } = await this.#tools.workbench.cashBook(), there = cashSideOf(line, entries.filter((e) => e.name.startsWith(transitAccount)));
      if (!there) return 'Im Kassenbuch steht kein passender Ausgang zur Bank. Frag, ob das Geld aus der Kasse kam oder eigenes Geld war.';
      const lost = -there.cents - line.cents;
      return `Im Kassenbuch steht am ${german(there.date)} schon, dass ${euro(-there.cents)} zur Bank gingen. Das passt zu dieser Einzahlung, es ist also Geld aus der Kasse und keine neue Einnahme. Sag das und frag nicht, woher es kam.${lost > 0 ? ` Auf der Bank fehlen ${euro(lost)}, sag auch das.` : ''} Biete an, die Umbuchung zu buchen.`;
    } catch (error) {
      if (isStop(error)) throw error;
      // Nicht jeder führt ein Kassenbuch in Lexware. Den Umsatz sieht der Nutzer trotzdem.
      return `Ins Kassenbuch konnte ich nicht sehen: ${explain(error)} Frag, ob das Geld aus der Kasse kam oder eigenes Geld war.`;
    }
  }

  /** Was der Assistent über diesen Betrieb von Anfang an weiß. */
  #business(): { business?: string; about?: string } {
    const { trades, text } = this.#tools.about?.now ?? { trades: [], text: '' }, facts = this.#tools.workbench.companyFacts;
    const known = [this.#tools.workbench.noPrivate ? 'Der Betrieb ist eine Gesellschaft ohne privaten Bereich: Schlag nie vor, etwas als privat zu buchen oder privat aus der Kasse zu nehmen.' : '', this.#tools.workbench.companyName ? taxText(this.#tools.workbench) : '', facts ? factsText(facts, this.#tools.workbench.taxFree) : '', this.#tools.workbench.tariffWarning ?? '', this.#tools.workbench.subscriptionFacts ?? '', tradeText(trades)].filter(Boolean).join('\n');
    return { ...(known ? { business: known } : {}), ...(text ? { about: text } : {}) };
  }

  /** Ob ein Kunde noch etwas schuldet, zeigt erst das Konto. Wer schon überwiesen hat, darf weder überfällig heißen noch eine Erinnerung bekommen. Kommt er nicht an die Umsätze, ist die Antwort Nein. */
  async #knowPayments(): Promise<boolean> {
    const { workbench } = this.#tools;
    if (workbench.overview().transactionsRead) return true;
    try {
      const { ok, stopped } = await workbench.begin({ job: 'readTransactions' });
      return ok && !stopped && workbench.overview().transactionsRead;
    } catch (error) {
      // Läuft gerade etwas anderes, antwortet er mit dem, was er weiß, und sagt dazu, was fehlt.
      if (error instanceof Busy) return false;
      throw error;
    }
  }

  /** Der Zettel zum Abschluss: alles Offene beim Namen, zuerst was neu ist, zuletzt was auf andere wartet. */
  async #status(): Promise<void> {
    const { workbench } = this.#tools;
    // Während er gefragt wird, kann etwas eingetroffen sein.
    await workbench.freshen();
    const paymentsKnown = await this.#knowPayments();
    const { open, missing, paidTwice, toPay, transactionsRead } = workbench.overview(), { waiting: files } = await workbench.inbox(), rows = workbench.receipts(), lines = workbench.transactions().filter((l) => l.state !== 'assigned' && !l.settled);
    // Was schon im Verwendungszweck steht, soll niemand im Tilgungsplan suchen.
    const rate = (l: TransactionRow) => { const parts = loanParts(l); return parts ? ` (Kreditrate, laut Verwendungszweck ${euro(parts.interestCents)} Zinsen)` : ''; };
    const paid = (l: TransactionRow) => `${l.name}, ${l.openCents === undefined ? '' : `noch ${euro(Math.abs(l.openCents))} von `}${euro(Math.abs(l.cents))} vom ${german(l.date)}${rate(l)}${l.remark ? `. Notiz: ${l.remark}` : ''}`;
    // Beleg und Abbuchung sind dieselbe Sache. Zweimal genannt sähe es nach zwei Aufgaben aus.
    const told = (r: { supplier: string; grossCents?: number }) => lines.some((l) => l.cents < 0 && -l.cents === r.grossCents && sameCustomer({ customer: l.name }, r.supplier));
    const list = (what: string, all: string[]) => (all.length > 0 ? [`${what}: ${cut(all).join('; ')}`] : []);
    const sure = lines.filter((l) => l.match?.sure), out = lines.filter((l) => !l.match?.sure && l.cents < 0), incoming = lines.filter((l) => !l.match?.sure && l.cents > 0);
    const later = this.followUps.list(), late = workbench.reports().invoices.filter((i) => i.daysOverdue > 0 && (i.receivedCents ?? 0) < i.openCents);
    const drafts = workbench.documentsLike((e) => e.status === 'draft' && ['invoice', 'quotation', 'creditnote', 'downpaymentinvoice'].includes(e.type));
    // Was nur der Nutzer kann, steht getrennt und zuerst. In einer gemischten Liste findet er seinen Teil nicht.
    const books = [
      ...list('Wartet auf deine Antwort', workbench.questions().map(named)),
      ...list('Abbuchung noch ungeklärt', out.map(paid)),
      // Wofür das Geld ist, steht oft nur im Verwendungszweck, etwa „Anzahlung Januar“.
      ...list('Eingang noch ungeklärt', incoming.map((l) => `${paid(l)}${l.purpose ? `, „${l.purpose}“` : ''}`)),
      ...list('Das machst du selbst', rows.filter((r) => r.state === 'left' && !r.finished && !told(r)).map(named)),
      ...missing.map((m) => m.message),
      ...paidTwice,
    ];
    const money = [
      ...list(paymentsKnown ? 'Überfällig, noch nicht bezahlt von deinen Kunden' : 'Überfällig laut Lexware. Die Umsätze konnte ich gerade nicht lesen, vielleicht ist das Geld schon da', late.map(invoiceLine)),
      ...(toPay.count > 0 ? [`Noch zu bezahlen: ${oneOrMany(toPay.count, 'eine Rechnung', 'Rechnungen')}, zusammen ${euro(toPay.cents)} (${cut(toPay.names).join('; ')}). Was abgebucht wird oder laut Beleg schon bezahlt ist, zählt hier nicht mit`] : []),
      ...list('Rest nach einer Teilzahlung. Nur bezahlen, wenn er nicht Skonto oder ein Guthaben ist', toPay.rests),
      ...list('Laut Beleg schon bezahlt, die Zahlung finde ich aber nicht. Womit hast du bezahlt: bar aus der Kasse, mit eigenem Geld oder mit einer Karte', toPay.untraced),
    ];
    const mine = [
      ...list('Noch nicht gebucht', rows.filter((r) => ['waiting', 'clear', 'doubtful'].includes(r.state)).map(named)),
      ...list('Im Ordner, noch nicht in Lexware', files),
      // Zwei Kunden können denselben Betrag schulden. Ohne den Beleg dahinter rät jeder, der die Liste liest.
      ...list('Passt eindeutig, muss nur noch zugeordnet werden', sure.map((l) => `${paid(l)}, ${l.match!.message.replace(/^Bezahlt /, 'bezahlt ').replace(/\.$/, '')}`)),
    ];
    const waiting = list('Noch Entwurf, der Kunde hat nichts davon', drafts.map(documentLabel));
    // Ob und wann er sie abgeben muss, steht nirgends in Lexware. Deshalb ist es ein Angebot und keine Mahnung.
    const month = shiftMonth(this.#tools.today().slice(0, 7), -1), filer = workbench.taxes().filer, vat = workbench.taxFree || filer === 'none' || later.some((f) => /voranmeldung|umsatzsteuer/i.test(f.text)) ? [] : [`Ich rechne dir die Umsatzsteuer für ${monthLabel(month)} zusammen${filer === 'advisor' ? ', bevor deine Kanzlei die Daten bekommt' : ', bevor du sie abgibst'}`];
    const under = (heading: string, all: string[]) => (all.length > 0 ? [heading, ...all] : []), unfinished = books.length + mine.length > 0;
    const items = [...under('Das musst du noch tun:', [...books, ...money]), ...under('Das erledige ich, sobald du es sagst:', [...mine, ...waiting, ...(unfinished && !transactionsRead ? ['Die Umsätze von der Bank holen und den Belegen zuordnen'] : [])]), ...under('Daran erinnere ich dich:', cut(later.map((f) => `${german(f.day)}: ${f.text}`))), ...under(unfinished ? 'Danach, wenn du magst:' : 'Wenn du magst:', vat)];
    this.#say({
      text: unfinished ? 'Das ist offen:' : !transactionsRead ? 'Bei den Belegen ist nichts offen. Die Umsätze habe ich noch nicht geholt.' : money.length + waiting.length > 0 ? 'Gebucht und zugeordnet ist alles. Das bleibt noch:' : 'Alles erledigt. Gerade ist nichts offen.',
      ...(items.length > 0 ? { items } : {}), ...(open.questions > 0 ? { page: 'questions' as const } : unfinished ? { page: 'overview' as const } : {}),
    });
  }

  async #openInvoices(name?: string): Promise<void> {
    await this.#tools.workbench.freshen();
    const paymentsKnown = await this.#knowPayments(), all = this.#tools.workbench.reports().invoices;
    const rows = name ? all.filter((i) => sameCustomer(i, name)) : all;
    if (rows.length === 0) return this.#say({ text: name ? `Von „${name}“ ist keine Rechnung offen.` : 'Niemand schuldet dir gerade Geld. Alle Rechnungen sind bezahlt.' });
    const sum = rows.reduce((total, i) => total + i.openCents, 0);
    this.#say({ text: `${oneOrMany(rows.length, 'Eine Rechnung ist', 'Rechnungen sind')} offen, zusammen ${euro(sum)}.${paymentsKnown ? '' : ' Die Umsätze konnte ich gerade nicht lesen, vielleicht ist ein Teil davon schon bezahlt.'}`, items: cut(rows.map(invoiceLine)), page: 'reports' });
  }

  async #handOver(period?: Period): Promise<void> {
    const { workbench, today } = this.#tools;
    const month = period?.from ?? shiftMonth(today().slice(0, 7), -1);
    if (period && period.from !== period.to) return this.#lack('missing', { text: 'Ich exportiere immer einen Monat. Welchen möchtest du haben?' });
    if (month >= today().slice(0, 7)) return this.#say({ text: `${monthLabel(month)} ist noch nicht vorbei. Exportiere nur abgeschlossene Monate, sonst fehlt der Kanzlei etwas oder es kommt doppelt an.` });
    await workbench.freshen();
    const { count: receipts, todos, earlier } = workbench.handover(month);
    if (receipts === 0) return this.#say({ text: `Im ${monthLabel(month)} gibt es keine gebuchten Belege.` });
    this.#ask({
      text: `Soll ich den ${monthLabel(month)} für deinen Steuerberater exportieren? Du bekommst eine ZIP-Datei mit ${oneOrMany(receipts, 'einem Beleg', 'Belegen')} und Buchungsvorschlägen. Weitergeben musst du sie selbst.`,
      items: [
        ...(earlier ? [earlier.unclear ? `Am ${german(dayOf(earlier.at))} habe ich diesen Monat schon einmal exportiert und weiß nicht, ob die Datei fertig wurde. Sieh bitte zuerst in Lexware nach.` : `Diesen Monat habe ich schon am ${german(dayOf(earlier.at))} exportiert. Liest die Kanzlei beide Dateien ein, sind die Buchungen dort doppelt.`] : []),
        ...todos.map((t) => t.message),
        'Hat deine Kanzlei in Lexware eingestellt, dass Exporte festschreiben, lassen sich die Buchungen danach nicht mehr ändern.',
      ],
      yes: 'Monat exportieren',
    }, { kind: 'job', order: { job: 'exportMonth', month } });
  }

  async #remind({ wish, ...which }: OrderOf<'remind'>): Promise<void> {
    // Gibt es schon ein Schreiben, sagt das der Plan. Vielleicht hat der Nutzer es in Lexware wieder gelöscht.
    const only = await this.#overdue(which, (i) => i.reminder === 'possible' || (i.reminder === 'done' && (wish.kind === 'dunning' || which.name !== undefined || which.number !== undefined)), wish.kind === 'dunning' ? 'Welche Rechnung soll ich anmahnen?' : 'An welche Rechnung soll ich erinnern?');
    if (only) await this.#offerReminder(only, wish);
  }

  async #offerReminder(only: InvoiceRow & { maybePaid?: true }, wish: ReminderWish, lead = ''): Promise<void> {
    const plan = await this.#tools.workbench.planReminder(only.id, wish), { title, earlier, totalCents, introduction } = plan;
    this.#ask({
      text: `${lead}Soll ich ${only.customer} diese ${title} über ${euro(totalCents)} schreiben? Ich lege sie in Lexware als Entwurf an. Verschicken ist ein eigener Schritt.`,
      items: [invoiceLine(only), ...(only.maybePaid ? [maybePaidText] : []), ...(only.creditMissing ? ['Achtung: Bevor du erinnerst, schreib dem Kunden die Rückgabe gut. Dann ist vielleicht nichts mehr offen.'] : []), ...(earlier.length > 0 ? [`Bisher geschrieben: ${earlier.map((l) => `${l.title} vom ${german(l.date)}`).join(', ')}`] : []), `Text: ${introduction}`],
      yes: wish.kind === 'dunning' ? 'Mahnung entwerfen' : 'Erinnerung entwerfen',
    }, { kind: 'remind', plan });
  }

  /** Die eine überfällige Rechnung, die der Satz meint. Sonst fragt er nach. */
  async #overdue({ name, number }: Which, fits: (i: InvoiceRow) => boolean, which: string): Promise<InvoiceRow & { /** Die Umsätze waren nicht lesbar. */ maybePaid?: true } | undefined> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const paymentsKnown = await this.#knowPayments();
    const late = workbench.reports().invoices.filter((i) => i.daysOverdue > 0 && fits(i));
    const numbered = numberedIn(late, given({ number }));
    const found = numbered.length > 0 || number ? numbered : name ? late.filter((i) => sameCustomer(i, name)) : late;
    const [only] = found;
    if (only && found.length === 1) return paymentsKnown ? only : { ...only, maybePaid: true };
    this.#say(found.length > 1 ? { text: `${which} Nenn mir bitte die Nummer.`, items: cut(found.map(invoiceLine)) }
      : { text: name || number ? `Zu „${number ?? name}“ finde ich keine überfällige Rechnung, an die ich erinnern könnte.` : 'Gerade ist keine Rechnung überfällig, an die ich erinnern könnte.', page: 'reports' });
    return undefined;
  }

  async #sendLetter(which: Which): Promise<void> {
    const { workbench } = this.#tools;
    const only = await this.#overdue(which, (i) => i.reminder !== undefined, 'Zu welcher Rechnung gehört das Schreiben?');
    if (!only) return;
    if ((only.receivedCents ?? 0) > 0) return this.#say({ text: this.#alreadyPaid(only), page: 'transactions' });
    const last = (await workbench.letters(only.id)).at(-1);
    if (!last) return this.#say({ text: `An ${only.customer} ist zu ${only.number ?? 'dieser Rechnung'} noch nichts geschrieben. Soll ich mahnen, sag es mir so: Mahn ${only.customer}.` });
    await this.#offerMail({ id: last.id, kind: 'dunning' }, `das Schreiben „${last.title}“ vom ${german(last.date)}`, undefined, only.maybePaid ? [maybePaidText] : [], only.id);
  }

  #alreadyPaid({ number, customer, receivedCents = 0 }: InvoiceRow): string { return `Zur Rechnung ${number ?? ''} liegen schon ${euro(receivedCents)} auf dem Konto. Das Schreiben an ${customer} verschicke ich deshalb nicht. Ordne die Zahlung zuerst zu.`.replace('  ', ' '); }

  async #splitPrivate(order: OrderOf<'splitPrivate'>): Promise<void> {
    const { workbench } = this.#tools;
    if (workbench.noPrivate) return this.#say({ text: workbench.noPrivate });
    const found = await this.#part(order, 'Wie viel davon war privat? Sag es mir bitte mit dem Betrag, etwa: Von der Tankstelle sind 15 € privat.');
    if (!found) return;
    const { id, partCents, wholeCents, line } = found, rest = wholeCents - partCents;
    this.#ask({ text: `Soll ich von der Zahlung an ${line.name} vom ${german(line.date)} ${euro(partCents)} als privat buchen? ${rest > 0 ? `${euro(rest)} bleiben offen, dafür brauchst du einen Beleg.` : 'Damit ist sie ganz zugeordnet.'}`, yes: 'Als privat buchen' }, { kind: 'split', transaction: id, shownCents: wholeCents, partCents });
  }

  async #splitLoan(order: OrderOf<'splitLoan'>): Promise<void> {
    const found = await this.#part(order, 'Wie viel von der Rate sind Zinsen? Das steht im Tilgungsplan deiner Bank, manchmal auch bei der Abbuchung.');
    if (!found) return;
    const { id, partCents, wholeCents, line } = found, rest = wholeCents - partCents;
    if (rest === 0) return this.#say({ text: `Bei ${line.name} sind genau ${euro(wholeCents)} offen. Wären das alles Zinsen, bliebe nichts für die Tilgung. Wie viel von der Rate sind Zinsen?`, page: 'transactions' });
    this.#ask({ text: `Soll ich die Rate an ${line.name} vom ${german(line.date)} über ${euro(wholeCents)} aufteilen?`, items: [`Zinsen: ${euro(partCents)}, eine Ausgabe`, `Tilgung: ${euro(rest)}, zählt nicht als Ausgabe`], yes: 'Rate aufteilen' }, { kind: 'loan', transaction: id, shownCents: wholeCents, interestCents: partCents });
  }

  /** Die eine offene Abbuchung, von der der genannte Betrag ein Teil ist. Sonst sagt er, was fehlt. */
  async #part({ cents: amounts = [], ...which }: Which, missing: string): Promise<ReturnType<Workbench['splittable']>[number] | undefined> {
    const { workbench } = this.#tools, { name } = which;
    if (amounts.length === 0) { this.#lack('missing', { text: missing }); return undefined; }
    if (workbench.transactions().length === 0) {
      if (!await this.#readPayments()) return undefined;
    }
    const found = workbench.splittable(amounts, meant(which)), [only] = found;
    if (!only) this.#lack('none', { text: `Ich finde keine offene Abbuchung${name ? ` von „${name}“` : ''}, von der dieser Betrag ein Teil sein kann.`, page: 'transactions' });
    else if (found.length > 1) this.#lack('several', { text: 'Welche Zahlung meinst du? Sag es mir bitte noch einmal mit dem Tag, etwa: am 14.12.', items: cut(found.map(({ line, wholeCents }) => `${line.name}, ${german(line.date)}: ${euro(wholeCents)}`)) });
    else if (only.no) this.#say({ text: only.no, page: 'transactions' });
    else return only;
    return undefined;
  }

  /** Liest die Umsätze. Gelingt es nicht, sagt er selbst, warum. */
  async #readPayments(): Promise<boolean> {
    const { ok, stopped, text } = await this.#tools.workbench.begin({ job: 'readTransactions' });
    if (ok && !stopped) return true;
    this.#say({ text, ...(ok ? {} : { state: 'failed' as const }) });
    return false;
  }

  async #linkPayment({ cents: amounts = [], numbers, discount, ...which }: OrderOf<'linkPayment'>): Promise<void> {
    const { workbench } = this.#tools, { name } = which, fits = meant(which);
    if (numbers.length === 0) return this.#lack('missing', { text: 'Zu welchem Beleg gehört die Zahlung? Nenn mir bitte seine Nummer.' });
    if (workbench.transactions().length === 0) {
      if (!await this.#readPayments()) return;
    }
    const found = workbench.transactions().filter((line) => fits(line) && (amounts.length === 0 || amounts.includes(Math.abs(line.cents)))), open = found.filter((l) => l.state !== 'assigned' && !l.settled);
    const [only = found.find((l) => l.settled) ?? found[0]] = open;
    if (!only) return this.#lack('none', { text: `Ich finde keine Zahlung${name ? ` von oder an „${name}“` : ''}, die dazu passt.`, page: 'transactions' });
    if (open.length > 1) return this.#lack('several', { text: 'Welche Zahlung meinst du? Sag es mir bitte noch einmal mit Name, Tag und Betrag.', items: cut(open.map((l) => `${l.name}, ${german(l.date)}: ${euro(l.cents)}`)) });
    await workbench.freshen();
    const vouchers: Entry[] = [];
    for (const number of numbers) {
      const named = numberedIn(workbench.documentsLike(() => true), { number }), [voucher] = named;
      if (!voucher) return this.#lack('none', { text: `Einen Beleg mit der Nummer ${number} finde ich nicht.`, page: 'receipts' });
      if (named.length > 1) return this.#say({ text: `Die Nummer ${number} gibt es mehrfach. Ordne diese Zahlung bitte in Lexware selbst zu.`, items: cut(named.map(documentLabel)) });
      if (!vouchers.some((v) => v.id === voucher.id)) vouchers.push(voucher);
    }
    // Ein Lieferdienst oder Zahlungsanbieter überweist den Umsatz abzüglich seiner eigenen Rechnung. Das ist eine Auszahlung, auch wenn sie jemand Zahlung nennt.
    if (only.cents > 0 && vouchers.some((v) => ['invoice', 'salesinvoice'].includes(v.type)) && vouchers.some((v) => v.type === 'purchaseinvoice')) return this.#payout({ command: 'bookPayout', said: which.said, numbers, day: only.date, cents: only.cents, provider: name ?? only.name });
    const ids = vouchers.map((v) => v.id), one = ids.length === 1, plan = workbench.planLink(only.id, ids, discount === true), show = vouchers.map((v): Viewable => ({ kind: 'document', id: v.id, label: documentLabel(v) }));
    if ('no' in plan) return this.#say({ text: plan.no, show });
    const { leftCents, discountCents, overCents, maybeDiscount } = plan;
    const alsoNamed = one ? workbench.transactions().filter((l) => l.id !== only.id && l.state !== 'assigned' && !l.settled && l.cents < 0 === only.cents < 0 && l.purpose.includes(numbers[0]!)) : [];
    const items = [
      ...(one ? [] : vouchers.map((v) => `${documentLabel(v)}, ${v.type.endsWith('creditnote') ? 'abgezogen' : 'offen'} ${euro(v.openCents ?? 0)}`)),
      ...(maybeDiscount ? [`Die fehlenden ${euro(leftCents)} können Skonto sein. Dann sag Nein und schreib mir „Das ist Skonto“, damit der Beleg ganz bezahlt ist.`] : []),
      ...cut(alsoNamed.map((l) => `Die Nummer ${numbers[0]!} steht auch bei der Zahlung vom ${german(l.date)} über ${euro(Math.abs(l.cents))}. Die ist noch offen.`)),
    ];
    const after = overCents ? `${one ? 'Der Beleg ist' : 'Die Belege sind'} damit bezahlt. ${euro(overCents)} bleiben an der Zahlung offen, dafür fehlt noch ein Beleg.` : leftCents > 0 ? `Sie deckt einen Teil, ${euro(leftCents)} bleiben am Beleg offen.` : discountCents > 0 ? `${euro(discountCents)} gelten als Skonto. Damit ist er ganz bezahlt.` : one ? 'Damit ist er bezahlt.' : `Es geht genau auf, damit ${vouchers.some((v) => v.type.endsWith('creditnote')) ? 'ist alles bezahlt und verrechnet' : 'sind alle bezahlt'}.`;
    this.#ask({
      text: `Soll ich die Zahlung ${only.name} vom ${german(only.date)} über ${euro(Math.abs(only.cents))} ${one ? 'diesem Beleg' : `diesen ${ids.length} Belegen`} zuordnen? ${after}`,
      ...(items.length > 0 ? { items } : {}), show, yes: overCents ? 'So weit zuordnen' : leftCents > 0 ? 'Als Teilzahlung zuordnen' : discountCents > 0 ? 'Mit Skonto zuordnen' : 'Zahlung zuordnen',
    }, { kind: 'linkPayment', transaction: only.id, vouchers: ids, plan: { leftCents, discountCents, ...(overCents ? { overCents } : {}) } });
  }

  async #release({ cents: amounts = [], id, ...which }: OrderOf<'release'>): Promise<void> {
    const { workbench } = this.#tools, { name } = which, fits = meant(which);
    const find = () => workbench.assignedTo((line) => (id === undefined ? fits(line) : line.id === id) && (amounts.length === 0 || amounts.includes(Math.abs(line.cents))));
    // Seit dem letzten Lesen kann der Nutzer selbst etwas zugeordnet haben.
    if (find().length === 0) {
      if (!await this.#readPayments()) return;
    }
    const found = find();
    const [only] = found;
    if (!only) return this.#lack('none', { text: `Ich finde keine zugeordnete Zahlung${name ? ` von oder an „${name}“` : ''}, die dazu passt.`, page: 'transactions' });
    if (found.length > 1) return this.#lack('several', { text: 'Welche Zahlung meinst du? Sag es mir bitte noch einmal mit Name, Tag und Betrag.', items: cut(found.map((l) => `${l.name}, ${german(l.date)}: ${euro(l.cents)}`)) });
    const was = await workbench.viewAssigned(only.id);
    this.#ask({ text: `Soll ich bei der Zahlung ${only.name} vom ${german(only.date)} über ${euro(Math.abs(only.cents))} ${was.length === 1 ? 'diese Zuordnung' : `${allOf(was.length).toLowerCase()} Zuordnungen`} lösen? Danach ist sie wieder offen. An deinen Belegen selbst ändert sich nichts.`, items: was, yes: 'Zuordnung lösen' }, { kind: 'release', transaction: only.id, was });
  }

  /** Notiz an einer Zahlung, oder abgehakt, weil jemand anders sie gebucht hat. In Lexware ändert sich nichts, und es lässt sich zurücknehmen. Deshalb braucht es kein Ja. */
  async #remark({ cents: amounts = [], id, text, settled, until, back, ...which }: OrderOf<'remarkPayment'>): Promise<void> {
    const { workbench } = this.#tools, fits = meant(which);
    if (!back && !settled && text === '') return this.#lack('missing', { text: 'Was soll ich mir zu der Zahlung merken?' });
    if (workbench.transactions().length === 0 && !await this.#readPayments()) return;
    const all = workbench.transactions().filter((l) => (id === undefined ? fits(l) && (until === undefined || l.date <= until) && (amounts.length === 0 || amounts.includes(Math.abs(l.cents))) : l.id === id) && (back ? l.settled ?? l.remark !== undefined : l.state !== 'assigned' && !(settled && l.settled)));
    // Was wieder offen sein soll, war abgehakt. Nur wenn nichts abgehakt ist, geht es um die Notiz selbst.
    const reopens = back && all.some((l) => l.settled), found = reopens ? all.filter((l) => l.settled) : all;
    const rows = found.map((l) => `${l.name || l.purpose}, ${german(l.date)}: ${euro(l.cents)}`);
    if (rows.length === 0) return this.#lack('none', { text: back ? 'Dazu finde ich keine Zahlung mit einer Notiz.' : 'Dazu finde ich keine offene Zahlung.', page: 'transactions' });
    if (rows.length > 1 && until === undefined) return this.#lack('several', { text: 'Welche Zahlung meinst du? Sag es mir bitte noch einmal mit Name, Tag und Betrag.', items: cut(rows) });
    // Eine Notiz macht Abgehaktes nicht wieder offen, und weder Abhaken noch Öffnen löscht eine Notiz.
    await workbench.remarkPayments(found.map((l) => ({ id: l.id, ...(back ? (reopens && l.remark ? { remark: { text: l.remark, settled: false } } : {}) : { remark: { text: text || (l.remark ?? ''), settled: settled ?? l.settled ?? false } }) })));
    const one = rows.length === 1, these = one ? 'Diese Zahlung' : `Diese ${rows.length} Zahlungen`;
    this.#say({
      text: reopens ? `${these} ${one ? 'ist' : 'sind'} wieder offen.${found.some((l) => l.remark) ? ' Was du dazu notiert hast, bleibt stehen.' : ''}` : back ? `Die Notiz ${one ? 'an dieser Zahlung' : 'an diesen Zahlungen'} ist weg.` : settled ? `Abgehakt: ${these} ${one ? 'zählt' : 'zählen'} nicht mehr als offen, und ich buche dazu nichts. In Lexware ${one ? 'bleibt sie' : 'bleiben sie'}, wie ${one ? 'sie ist' : 'sie sind'}.` : `Das steht jetzt an ${one ? 'dieser Zahlung' : 'diesen Zahlungen'}: „${text.replace(/\.$/, '')}“. Zugeordnet oder erledigt ist damit noch nichts.`,
      items: cut(rows), page: 'transactions',
    });
  }

  /** Ob zwei gleiche Zeilen eine Zahlung sind oder zwei, weiß nur der Nutzer. Deshalb sieht er beide und entscheidet. */
  async #hide({ cents: amounts = [], doubled, private: own, ...which }: OrderOf<'hideTransaction'>): Promise<void> {
    const { workbench } = this.#tools;
    if (own) return this.#say({ text: 'Private Zahlungen blende ich nicht aus, sonst stimmt dein Kontostand in den Büchern nicht mehr. Ich buche sie als privat. Sag mir dazu den Namen, etwa: Buch alle Zahlungen an das Kino als privat.' });
    if (!await this.#readPayments()) return;
    const named = meant(which), specific = which.name !== undefined || amounts.length > 0;
    const fits = (line: BankLine) => named(line) && (amounts.length === 0 || amounts.includes(Math.abs(line.cents)));
    const { doubles, stuck } = workbench.doubles(fits, specific), [only] = doubles;
    const counts = 'Ausgeblendetes zählt in deiner Buchhaltung nicht mit. Du kannst es jederzeit wieder einblenden.';
    // Lexware blendet erst aus, wenn sein eigener Vorschlag weg ist.
    const rejects = (rows: { hide: Transaction }[]) => (rows.some((r) => r.hide.state === 'suggested') ? ' Lexware hat dazu schon einen Buchungsvorschlag. Den lehne ich dafür ab.' : '');
    if (doubles.length === 1) return this.#ask({
      text: `Dieser Umsatz steht auf „${only!.hide.account}“ zweimal. Soll ich einen davon ausblenden? Sieh im Zweifel auf deinem Kontoauszug nach, ob das Geld wirklich nur einmal geflossen ist. ${counts}${rejects(doubles)}`,
      items: [`Bleibt stehen: ${withPurpose(only!.keep)}`, `Wird ausgeblendet: ${withPurpose(only!.hide)}`], yes: 'Ausblenden',
    }, { kind: 'hide', rows: doubles });
    if (only) {
      const now = doubles.slice(0, atOnce), left = doubles.length - now.length;
      return this.#ask({
        text: `Diese ${now.length} Umsätze stehen doppelt da. Soll ich sie ausblenden? Je einer davon bleibt stehen. Sieh im Zweifel auf deinem Kontoauszug nach, ob das Geld wirklich nur einmal geflossen ist. ${counts}${rejects(now)}${left > 0 ? ` ${oneOrMany(left, 'Ein weiterer kommt', 'weitere kommen')} danach dran.` : ''}`,
        items: now.map((d) => withPurpose(d.hide)), yes: `${allOf(now.length)} ausblenden`,
      }, { kind: 'hide', rows: now });
    }
    if (stuck.length > 0) return this.#say({ text: 'Diese Umsätze stehen doppelt da, sind aber beide schon zugeordnet. Lös erst bei einem die Zuordnung, dann blende ich ihn aus.', items: cut(stuck.map(withPurpose)), page: 'transactions' });
    if (doubled) return this.#lack('none', { text: `Ich finde ${specific ? 'dazu ' : ''}keinen Umsatz, der auf einem Konto zweimal mit gleichem Tag, Betrag und Namen steht.`, page: 'transactions' });
    if (!specific) return this.#lack('missing', { text: 'Welchen Umsatz soll ich ausblenden? Nenn mir bitte den Namen oder den Betrag.' });
    const found = workbench.unassigned(fits), [single] = found;
    if (!single) return this.#lack('none', { text: 'Ich finde keinen offenen Umsatz, der dazu passt. Hängt schon etwas daran, muss die Zuordnung erst gelöst werden.', page: 'transactions' });
    if (found.length > 1) return this.#lack('several', { text: 'Welchen Umsatz meinst du? Sag es mir bitte noch einmal mit Name, Tag und Betrag.', items: cut(found.map(withPurpose)) });
    this.#ask({ text: `Diesen Umsatz gibt es nur einmal. Ist das Geld wirklich geflossen, sollte er stehen bleiben. Soll ich ihn trotzdem ausblenden? ${counts}${rejects([{ hide: single }])}`, items: [withPurpose(single)], yes: 'Ausblenden' }, { kind: 'hide', rows: [{ hide: single }] });
  }

  async #addContact({ name, role, person, ...about }: OrderOf<'addContact'>): Promise<void> {
    if (!name) return this.#lack('missing', { text: 'Wie heißt der neue Kontakt? Sag es mir bitte so: Leg die Mühle Grünwald als neuen Kunden an. Anschrift und E-Mail-Adresse kannst du gleich dazusagen.' });
    if (!role) return this.#lack('missing', { text: `Ist ${name} ein Kunde oder ein Lieferant? Sag es mir bitte so: Leg ${name} als neuen Kunden an.` });
    const { facts, name: full, hints } = await this.#factsOf(about, name);
    const plan = await this.#tools.workbench.planNewContact({ name: full, role, ...(person ? { person } : {}) }, facts);
    if ('exists' in plan) return this.#say({ text: `${plan.exists.name} gibt es schon, Nr. ${plan.exists.number}${plan.exists.archived ? `. Der Kontakt liegt im Archiv. Sag: Hol den Kontakt ${plan.exists.number} aus dem Archiv` : ''}.` });
    this.#ask({ text: `Soll ich diesen Kontakt anlegen?${plan.changes.some((c) => c.startsWith('Rechnungsadresse')) ? '' : ' Die Anschrift fehlt noch, ohne sie geht keine Rechnung. Du kannst sie mir auch später sagen.'}`, items: [...plan.changes, ...hints], yes: 'Kontakt anlegen' }, { kind: 'contact', edit: plan });
  }

  /** Aufgerufen wird nur eine Seite, die der Nutzer selbst genannt hat, und genau so, wie er sie genannt hat. Sonst könnte ein Text aus einem Beleg den Assistenten dazu bringen, mit der Adresse Daten hinauszuschicken. */
  #ownSite(site: string): string {
    const hostOf = (s: string) => s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[/?#:].*$/, '').toLowerCase();
    const own = this.#tools.store.list({ limit: remembered }).filter((m) => m.by === 'user').flatMap((m) => siteIn(m.text) ?? []).findLast((s) => hostOf(s) === hostOf(site));
    if (!own) throw new Error('Diese Webseite hat der Nutzer nicht genannt. Frag ihn nach der Anschrift oder nach der Webseite.');
    return own;
  }

  /** Was über einen Kontakt bekannt ist. Fehlt die Anschrift und ist eine Webseite genannt, kommt sie aus deren Impressum. */
  async #factsOf({ facts, site }: { facts: ContactFacts; site?: string }, name: string): Promise<{ facts: ContactFacts; name: string; hints: string[] }> {
    if (facts.address || !site) return { facts, name, hints: [] };
    const { address, owner, above, others, host } = await this.#tools.workbench.imprint(site, name);
    return {
      facts: { ...facts, address }, name: owner ?? name,
      hints: [`Die Anschrift steht so im Impressum von ${host}.`, ...(above ? [`Dort steht über der Anschrift „${above}“, nicht „${name}“.`] : []), ...(others.length > 0 ? [`Dort steht noch eine andere Anschrift: ${others.slice(0, 3).map((a) => `${a.street}, ${a.zip} ${a.city}`).join('; ')}`] : [])],
    };
  }

  /** Der letzte Beleg an diesen Kunden dient als Vorlage, sonst der letzte überhaupt. */
  async #likeLast({ kind, customer, isNew, like, changes, serviceDay, serviceUntil, ...contactFacts }: OrderOf<'draftLikeLast'>): Promise<void> {
    const { workbench } = this.#tools, what = kind === 'invoice' ? 'die Rechnung' : 'das Angebot';
    if (!customer) return this.#lack('missing', { text: `Für wen soll ${what} sein? Sag zum Beispiel: Mach ${kind === 'invoice' ? 'eine Rechnung' : 'ein Angebot'} wie letztes Mal für die Mühle Grünwald.` });
    await workbench.freshen();
    const cards = (await workbench.contactCards()).filter((c) => !isCollective(c)), exact = cards.filter((c) => companyKey(c.name) === companyKey(customer));
    const all = exact.length > 0 ? exact : cards.filter((c) => containsName(c.name, customer)), known = all.filter((c) => !c.archived && c.roles.includes('customer')), [card] = known;
    if (known.length > 1) return this.#lack('several', { text: `Welchen Kunden meinst du? Sag mir bitte den ganzen Namen.`, items: cut(known.map((c) => `${c.name}${c.city ? `, ${c.city}` : ''}`)) });
    if (!card && all.length > 0) return this.#say({ text: `${all[0]!.name} gibt es schon, ${all[0]!.archived ? `aber im Archiv. Sag zuerst: Hol den Kontakt ${all[0]!.number} aus dem Archiv.` : 'aber nur als Lieferant. Mach den Kontakt in Lexware bitte zuerst auch zum Kunden.'}` });
    if (!card && !isNew) return this.#lack('none', { text: `Den Kunden „${customer}“ finde ich in Lexware nicht. Ist er neu, sag das bitte dazu, mit seiner Anschrift oder Webseite.` });

    const listed = workbench.documentsLike((e) => e.type === kind && e.status !== 'voided');
    const past = [...listed].sort((a, b) => (b.date ?? b.created).localeCompare(a.date ?? a.created) || b.created.localeCompare(a.created) || (b.number ?? '').localeCompare(a.number ?? '', 'de', { numeric: true }));
    const own = past.filter((e) => sameCustomer({ customer: e.name }, like ?? card?.name ?? customer)), last = own[0] ?? (like ? undefined : past[0]);
    if (!last) return this.#lack('none', { text: like ? `Für „${like}“ finde ich ${kind === 'invoice' ? 'keine Rechnung' : 'kein Angebot'}, das ich als Vorlage nehmen kann.`.replace('Rechnung, das', 'Rechnung, die') : `Du hast noch ${kind === 'invoice' ? 'keine Rechnung' : 'kein Angebot'} geschrieben. Nenn mir für das erste Mal bitte die Positionen mit Mengen und Preisen.` });
    const template = await workbench.viewTemplate({ id: last.id, kind }, changes);
    if (kind === 'invoice' && template.period && !serviceDay) return this.#lack('missing', { text: `Die Rechnung ${template.number} galt für einen Zeitraum. Von wann bis wann geht er diesmal? War alles an einem Tag, nenn mir nur den.`, items: cut(template.lines) });
    const when: Performed = kind === 'invoice' ? { serviceDay: serviceDay ?? this.#tools.today(), ...(serviceUntil ? { serviceUntil } : {}) } : {};

    let contact: { id?: string; name: string; city?: string; edit?: ContactEdit } | undefined = card && { id: card.id, name: card.name, ...(card.city ? { city: card.city } : {}) }, about: string[] = [];
    if (!contact) {
      const { facts, name, hints } = await this.#factsOf(contactFacts, customer);
      if (!facts.address) return this.#lack('missing', { text: `Für einen neuen Kunden brauche ich die Anschrift. Sag sie dazu, etwa „Am Wall 3, 12345 Musterstadt“ oder „Anschrift wie im Impressum auf www.beispiel.example“.` });
      const plan = await workbench.planNewContact({ name, role: 'customer' }, facts);
      if ('exists' in plan) return this.#say({ text: `${plan.exists.name} gibt es schon, Nr. ${plan.exists.number}. Sag es mir bitte noch einmal mit diesem Namen.` });
      contact = { name, city: facts.address.city, edit: plan };
      about = [...plan.changes, ...hints];
    } else if (isNew) about = [`${contact.name} steht schon in deinen Kontakten, ich lege niemanden neu an.`];
    const { left, trouble, ...texts } = await workbench.adaptTexts(template, contact.name, contact.city), before = template.texts.items ?? [];
    const renamed = (texts.items ?? before).flatMap((now, n) => (['name', 'description'] as const).flatMap((k) => (now[k] && now[k] !== before[n]?.[k] ? [{ now: now[k], was: before[n]?.[k] ?? '' }] : [])));
    const defaults = left.filter((k) => k !== 'items');
    const wording = [
      ...renamed.map(({ now, was }) => `Angepasst: „${now}“ statt „${was}“`), ...(texts.introduction ? [`Einleitung: ${texts.introduction}`] : []), ...(texts.remark ? [`Schlusstext: ${texts.remark}`] : []),
      ...(defaults.length > 0 ? [`${defaults.map((k) => (k === 'remark' ? 'Schlusstext' : 'Einleitung')).join(' und ')}: aus deinen Vorgaben in Lexware, denn der alte Text passt nur zum früheren Kunden.`] : []),
      ...(left.includes('items') ? [`Achtung: In den Positionen steht noch etwas vom früheren Kunden ${template.customer}. Ändere das danach im Entwurf.`] : []), ...(trouble ? [`Die Texte konnte ich nur grob anpassen. ${trouble}`] : []),
    ];
    const lines = template.lines.map((line) => renamed.reduce((l, { now, was }) => l.replace(was, () => now), line));
    this.#ask({
      text: `Soll ich ${contact.edit ? `${contact.name} als neuen Kunden anlegen und ` : ''}${kind === 'invoice' ? 'eine Rechnung' : 'ein Angebot'} über ${euro(template.grossCents)} ${contact.edit ? 'an ihn' : `an ${contact.name}`} entwerfen? Vorlage ist ${what} ${template.number} an ${template.customer} vom ${german(template.date)}.`,
      items: [...about, ...(template.changes ? [`Anders als in der Vorlage: ${template.changes.said.join('; ')}`] : []), ...cut(lines), ...template.totals, ...(kind === 'invoice' ? [this.#performedText(serviceDay ? when : {})] : []), ...wording],
      show: [{ kind: 'document', id: last.id, label: documentLabel(last) }], yes: contact.edit ? 'Kunde und Entwurf anlegen' : 'Entwurf anlegen',
    }, { kind: 'likeLast', template, contact, texts: { ...texts, ...when } });
  }

  /** Der Leistungstag für die Frage. Ohne Angabe gilt der heutige, und das steht dann dabei. */
  #performedText({ serviceDay, serviceUntil }: Performed): string {
    if (serviceDay) return serviceUntil ? `Geleistet vom ${german(serviceDay)} bis ${german(serviceUntil)}` : `Geliefert oder geleistet am ${german(serviceDay)}`;
    return `Geliefert oder geleistet heute, am ${german(this.#tools.today())}. War es an einem anderen Tag oder an mehreren, sag es mir vorher.`;
  }

  async #editContact({ facts: told, site, ...which }: OrderOf<'editContact'>): Promise<void> {
    const { workbench } = this.#tools, { name, number } = which;
    const cards = (await workbench.contactCards()).filter((c) => !c.archived && !isCollective(c));
    const numbered = numberedIn(cards, which), exact = cards.filter((c) => name && plain(c.name) === plain(name));
    if (numbered.length === 0 && !name && !number) return this.#lack('missing', { text: 'Um wen geht es? Nenn mir bitte den Namen dazu, wie er in deinen Kontakten steht.' });
    const found = numbered.length > 0 || number ? numbered : exact.length > 0 ? exact : cards.filter((c) => plain(c.name).includes(plain(name!))), [only] = found;
    if (!only) return this.#lack('none', { text: `Den Kontakt „${number ?? name}“ finde ich nicht.${name ? ` Ist er neu, sag: Leg ${name} als neuen Kunden an.` : ''}` });
    if (found.length > 1) return this.#lack('several', { text: 'Welchen Kontakt meinst du? Sag es mir bitte noch einmal mit der Nummer.', items: cut(found.map((c) => `${c.name}, Nr. ${c.number}${c.city ? `, ${c.city}` : ''}`)) });
    const { facts, hints } = await this.#factsOf({ facts: told, ...given({ site }) }, only.name);
    if (!hasFacts(facts)) return this.#lack('missing', { text: `Was ist neu bei ${only.name}? Sag mir die E-Mail-Adresse, die Telefonnummer oder die ganze Anschrift, etwa: Die neue Anschrift von ${only.name} ist Am Wall 3, 12345 Musterstadt.` });
    const plan = await workbench.planContactEdit(only.id, facts);
    if (plan.changes.length === 0) return this.#say({ text: `Bei ${plan.name} steht das schon genau so.` });
    this.#ask({ text: `Soll ich das bei ${plan.name} ändern? Fertige Belege bleiben, wie sie sind.`, items: [...plan.changes, ...hints, ...plan.hints], yes: 'Ändern' }, { kind: 'contact', edit: plan });
  }

  /** Welcher von gleichen Kontakten bleibt, entscheiden die Belege. Bestätigt wird jede Gruppe mit Nummern, denn die Namen sind ja gleich. */
  async #archive({ back = false, doubled, ...which }: OrderOf<'archiveContact'>): Promise<void> {
    const { workbench } = this.#tools, { name, number } = which, all = (await workbench.contactCards()).filter((c) => !isCollective(c));
    const numbered = numberedIn(all, which);
    const fits = (c: ContactCard) => (numbered.length > 0 || number ? numbered.includes(c) : !name || plain(c.name).includes(plain(name)));
    const show = (c: ContactCard) => `${c.name}, Nr. ${c.number}${c.city ? `, ${c.city}` : ''}`;
    const found = all.filter((c) => c.archived === back && fits(c)), [only] = found, specific = numbered.length > 0 || name !== undefined || number !== undefined;
    if (back) {
      if (!only) return this.#lack('none', { text: specific ? 'Im Archiv finde ich keinen Kontakt, der dazu passt.' : 'In deinem Archiv liegt kein Kontakt.' });
      if (found.length > 1) return this.#lack('several', { text: 'Welchen Kontakt soll ich zurückholen? Nenn mir bitte die Nummer.', items: cut(found.map(show)) });
      return this.#ask({ text: 'Soll ich diesen Kontakt aus dem Archiv zurückholen?', items: [show(only)], yes: 'Zurückholen' }, { kind: 'archive', contacts: [only], back });
    }
    const groups = numbered.length > 0 ? [] : doubledContacts(all).filter((g) => g.some(fits)), now = groups.slice(0, contactsAtOnce), left = groups.length - now.length;
    const documents = await workbench.countDocuments(now.flat().map((c) => c.id));
    const plans = now.map((g) => planArchive(g, documents)), contacts = plans.flatMap((p) => p.archive);
    const after = 'Die Belege bleiben, wie sie sind. Für neue Belege nimmst du dann nur noch den anderen Kontakt. Zurückholen kann ich ihn jederzeit.';
    const withCount = (c: ContactCard, counts = documents) => `Nr. ${c.number}${c.city ? `, ${c.city}` : ''} (${oneOrMany(counts.get(c.id) ?? 0, 'ein Beleg', 'Belege')})`;
    if (contacts.length > 0) return this.#ask({
      text: `${contacts.length === 1 ? 'Dieser Kontakt ist doppelt. Soll ich ihn' : `Diese ${contacts.length} Kontakte sind doppelt. Soll ich sie`} ins Archiv legen? ${after}${left > 0 ? ` ${oneOrMany(left, 'Eine weitere Gruppe kommt', 'weitere Gruppen kommen')} danach dran.` : ''}`,
      items: plans.flatMap((p) => p.archive.map((c) => `${c.name}: ${withCount(c)} ins Archiv, ${p.keep.name === c.name ? '' : `„${p.keep.name}“ `}${withCount(p.keep)} bleibt`)), yes: contacts.length === 1 ? 'Archivieren' : `${allOf(contacts.length)} archivieren`,
    }, { kind: 'archive', contacts, back });
    if (plans.length > 0) return this.#say({ text: 'Diese Kontakte gibt es einmal als Kunde und einmal als Lieferant. Das ist in Ordnung, beide werden gebraucht.', items: cut(plans.map((p) => p.keep.name)) });
    if (!specific || doubled) return this.#lack('none', { text: specific ? 'Diesen Kontakt gibt es nicht doppelt.' : 'Ich finde keine doppelten Kontakte. Soll ein bestimmter ins Archiv, sag mir seinen Namen.' });
    if (!only) return this.#lack('none', { text: 'Ich finde keinen Kontakt, der dazu passt.' });
    if (found.length > 1) return this.#lack('several', { text: 'Welchen Kontakt soll ich archivieren? Nenn mir bitte die Nummer.', items: cut(found.map(show)) });
    this.#ask({ text: 'Soll ich diesen Kontakt ins Archiv legen? Er verschwindet damit aus deiner Kontaktliste. Seine Belege bleiben, wie sie sind, und zurückholen kann ich ihn jederzeit.', items: [`${only.name}: ${withCount(only, await workbench.countDocuments([only.id]))}`], yes: 'Archivieren' }, { kind: 'archive', contacts: [only], back });
  }

  async #showAgain({ cents: amounts = [], ...which }: OrderOf<'hideTransaction'>): Promise<void> {
    const named = meant(which), all = await this.#tools.workbench.hiddenTransactions();
    const found = all.filter((l) => named(l) && (amounts.length === 0 || amounts.includes(Math.abs(l.cents)))), [only] = found;
    if (!only) return this.#lack('none', { text: all.length === 0 ? 'In Lexware ist kein Umsatz ausgeblendet.' : 'Ich finde keinen ausgeblendeten Umsatz, der dazu passt.', ...(all.length > 0 ? { items: cut(all.map(withPurpose)) } : {}) });
    if (found.length > 1) return this.#lack('several', { text: 'Welchen Umsatz soll ich wieder einblenden? Sag es mir bitte noch einmal mit Name, Tag und Betrag.', items: cut(found.map(withPurpose)) });
    this.#ask({ text: 'Soll ich diesen Umsatz wieder einblenden? Danach steht er wieder offen bei den Umsätzen.', items: [withPurpose(only)], yes: 'Einblenden' }, { kind: 'showAgain', transaction: only });
  }

  async #rebook({ said, category, meal, cents: amounts = [], ...which }: OrderOf<'rebook'>): Promise<void> {
    const { workbench } = this.#tools, { name, number, day } = which;
    await workbench.freshen();
    const numbered = numberedIn(workbench.receiptsLike(() => true), which);
    if (numbered.length === 0 && !name && !number) return this.#lack('missing', { text: 'Welchen Beleg meinst du? Nenn mir bitte den Lieferanten oder die Belegnummer.' });
    const found = numbered.length > 0 || number ? numbered : workbench.receiptsLike((e, alsoCalled) => calledLike(name)(e, alsoCalled) && (amounts.length === 0 || amounts.includes(e.grossCents)) && (!day || (e.date ?? '').endsWith(day)));
    const [only] = found;
    if (!only) return this.#lack('none', { text: `Ich finde keinen gebuchten Beleg${name ? ` von „${name}“` : ''}, der dazu passt.` });
    if (found.length > 1) return this.#lack('several', { text: 'Welchen Beleg meinst du? Sag es mir bitte noch einmal mit der Belegnummer.', items: cut(found.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).map((e) => `${e.name}, ${e.number ? `Nr. ${e.number}` : 'ohne Nummer'}${e.date ? `, ${german(e.date)}` : ''}: ${storedAmount(e)}`)) });
    const plan = await workbench.planRebook(only, category, meal);
    if (plan.needsMeal) return this.#lack('missing', { text: 'Zu einem Geschäftsessen gehören der Anlass und alle Teilnehmer. Nennst du sie mir bitte?' });
    this.#ask({
      text: `Soll ich diesen Beleg von ${plan.from} auf ${plan.to} umbuchen? Beträge und Umsatzsteuer bleiben gleich.`,
      items: [`${plan.supplier}${plan.number ? `, Nr. ${plan.number}` : ''}${only.date ? `, ${german(only.date)}` : ''}`, describeItems(plan.items), ...(plan.meal ? mealLines(plan.meal) : [])], yes: 'Umbuchen',
    }, { kind: 'rebook', plan, text: said });
  }

  async #bwa(period?: Period): Promise<void> {
    const { workbench, today } = this.#tools;
    const last = shiftMonth(today().slice(0, 7), -1);
    const wanted = bwaPeriod(period ?? { from: last, to: last });
    if (!wanted) return this.#lack('missing', { text: 'Die BWA gibt es in Lexware für einen Monat oder ein Quartal. Daneben steht immer das Jahr bis dahin. Welchen Zeitraum möchtest du?' });
    await workbench.freshen();
    const { label, file, sums } = await workbench.fetchBwa(wanted);
    const receipts = workbench.unbooked;
    this.#say({ text: `Hier ist die BWA für ${label}: ${file}`, items: [...(sums.length > 0 ? sums : ['In der Datei stehen keine Summen.']), ...(receipts > 0 ? [`${oneOrMany(receipts, 'Ein Beleg ist', 'Belege sind')} noch nicht gebucht. Was davon in diese Zeit gehört, fehlt in der BWA.`] : [])] });
  }

  async #reviewTaxes({ period }: OrderOf<'reviewTaxes'>): Promise<void> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const { seen, odd } = await workbench.reviewTaxes(period), year = period.from.slice(0, 4), sources = referencesOf(['steuern_buchen']);
    const rest = 'Steuern, die nur am Bankumsatz und ohne Beleg gebucht sind, sehe ich dabei nicht.';
    if (seen === 0) return this.#lack('none', { text: `${year}: Ich finde keinen gebuchten Beleg über Steuern. ${rest}` });
    if (odd.length === 0) return this.#say({ text: `${year}: ${seen === 1 ? 'Dein Steuerbeleg steht' : `Deine ${seen} Steuerbelege stehen alle`} unter der Kategorie, die Lexware dafür vorsieht. ${rest}`, sources });
    this.#say({
      text: `${year}: ${oneOrMany(odd.length, 'Ein Steuerbeleg steht', 'Steuerbelege stehen')} woanders, als Lexware es vorsieht. Ich ändere daran nichts. Zeig die Liste am besten deinem Steuerberater, bevor du etwas umbuchst. ${rest}`,
      items: cut(odd.map(({ entry: { name, number, date, grossCents }, categories, tax, expected }) => `${[name, number, date && german(date), euro(grossCents)].filter(Boolean).join(', ')}: steht unter „${categories.join('“ und „')}“, ${tax ? `${taxes[tax].name} gehört zu „${expected}“` : 'welche Steuer es ist, steht nicht dabei'}`)),
      sources,
    });
  }

  async #outlook(): Promise<void> {
    const { workbench } = this.#tools, practice = workbench.stage === 'practice';
    const known = await this.#knowPayments();
    // Den Kontostand liest er mit den Umsätzen. Der von gestern hilft heute nicht mehr.
    if (known && !practice && workbench.outlook().money?.day !== this.#tools.today()) await workbench.begin({ job: 'readTransactions' }).catch((error: unknown) => { if (!(error instanceof Busy)) throw error; });
    const { read, money, until, beyond, next, paid, costs, monthlyCents, otherCents, dueCents } = workbench.outlook();
    if (!read) return this.#lack('missing', { text: 'Dafür brauche ich deine Umsätze, und an die komme ich gerade nicht heran. Frag mich bitte gleich noch einmal.' });
    const often = { 1: 'jeden Monat', 3: 'alle drei Monate', 6: 'alle sechs Monate', 12: 'einmal im Jahr' } as const;
    const fixed = costs.length === 0 ? 'Feste Kosten erkenne ich in deinen Umsätzen noch nicht. Dafür muss dieselbe Abbuchung ein paarmal gekommen sein.' : `Deine festen Kosten sind im Schnitt ${euro(monthlyCents)} im Monat.`;
    const text = money && otherCents === undefined ? `Wie lange dein Geld reicht, kann ich noch nicht sagen. Dafür brauche ich deine Umsätze aus mindestens einem ganzen Monat. ${fixed}` : !money ? `${practice ? 'Einen Kontostand gibt es im Übungsbetrieb nicht' : 'In Lexware sehe ich keinen aktuellen Kontostand'}, deshalb kann ich nicht sagen, wie lange dein Geld reicht. ${fixed}`
      : `${beyond ? 'Dein Geld reicht länger als ein Jahr' : until! < this.#tools.today() ? `Dein Geld reicht gerade nicht für alles, was fällig ist${next ? `. Der größte Posten heute: ${next}` : ''}` : `Dein Geld reicht bis zum ${german(until!)}${next ? `. Danach steht an: ${next}` : ''}`}. Neue Einnahmen zähle ich dabei nicht mit. ${euro(money.cents)} hast du auf dem Konto, ${euro(dueCents)} sind für Rechnungen und Steuern offen, und neben den festen Kosten gibst du in einem üblichen Monat ${euro(otherCents ?? 0)} aus. ${paid ? `Zahlen deine Kunden pünktlich, kommen noch ${euro(paid.cents)} dazu, und es reicht ${paid.until ? `bis zum ${german(paid.until)}` : 'länger als ein Jahr'}. ` : ''}${fixed}`;
    this.#say({ text, ...(costs.length > 0 ? { items: cut(costs.map((c) => `${c.name}: ${c.varies ? 'bis zu ' : ''}${euro(c.cents)} ${often[c.every]}, wieder um den ${german(c.next)}`)) } : {}), page: 'reports' });
  }

  async #sumPeriod({ period, name, category }: OrderOf<'sumPeriod'>): Promise<void> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const { from, to } = period, year = from.slice(0, 4), when = from === `${year}-01` && to === `${year}-12` ? year : span(period);
    if (category) {
      const { count, cents: spent, categories, names, unbooked } = await workbench.spent(period, category);
      const missing = unbooked > 0 ? [`${oneOrMany(unbooked, 'Eine Ausgabe ist', 'Ausgaben sind')} noch nicht gebucht. Ob davon etwas dazugehört, steht erst danach fest.`] : [];
      if (count === 0) return this.#lack('none', { text: `${when}: Unter „${category}“ ist nichts gebucht.`, ...(missing.length > 0 ? { items: missing } : {}) });
      return this.#say({
        text: `${when}, ${categories.join(' und ')}: ${euro(spent)} aus ${oneOrMany(count, 'einem Beleg', 'Belegen')}, nach Belegdatum${workbench.taxFree ? '' : ' und mit Umsatzsteuer'}. Was noch nicht bezahlt ist, zählt mit.`,
        items: [`Gezählt habe ich: ${cut(names).join(', ')}`, ...missing],
      });
    }
    const { income, expenses, unbooked, aside, names, most, average } = await workbench.sums(period, name);
    const top = (label: string, all: typeof most.income) => (name || all.length === 0 ? [] : [`${label}: ${all.map((s) => `${s.name} ${euro(s.cents)}`).join(', ')}`]);
    const line = (label: string, { count, cents }: { count: number; cents: number }) => `${label}: ${euro(cents)} aus ${oneOrMany(count, 'einem Beleg', 'Belegen')}`;
    if (income.count + expenses.count + unbooked + aside === 0) return this.#lack('none', { text: `${when}: Dazu${name ? ` finde ich von „${name}“` : ' finde ich'} keinen gebuchten Beleg.` });
    this.#say({
      text: `${when}${name ? `, ${name}` : ''}: ${[...(income.count > 0 || !name ? [`${euro(income.cents)} Einnahmen`] : []), ...(expenses.count > 0 || !name ? [`${euro(expenses.cents)} Ausgaben`] : [])].join(' und ') || 'noch nichts gebucht'}, nach Belegdatum${workbench.taxFree ? '' : ' und mit Umsatzsteuer'}. Was noch nicht bezahlt ist, zählt mit.`,
      items: [...(name && names.length > 0 ? [`Gezählt habe ich: ${cut(names).join(', ')}`] : []), ...(income.count > 0 ? [line('Einnahmen', income)] : []), ...(expenses.count > 0 ? [line('Ausgaben', expenses)] : []), ...(average ? [`Im Schnitt je Monat, ${monthLabel(average.from)} bis ${monthLabel(average.to)}: ${[...(income.count > 0 ? [`${euro(average.incomeCents)} Einnahmen`] : []), ...(expenses.count > 0 ? [`${euro(average.expenseCents)} Ausgaben`] : [])].join(' und ')}`] : []), ...top('Am meisten kam von', most.income), ...top('Am meisten ging an', most.expenses), ...(unbooked > 0 ? [`${oneOrMany(unbooked, 'Ein Beleg ist', 'Belege sind')} noch nicht gebucht und ${unbooked === 1 ? 'fehlt' : 'fehlen'} darin.`] : []), ...(aside > 0 ? [`${oneOrMany(aside, 'Ein Beleg liegt', 'Belege liegen')} bei dir und ${aside === 1 ? 'zählt' : 'zählen'} hier nicht mit.`] : []), ...(name ? [] : ['Mitgezählt sind auch privat gebuchte Belege, Trinkgeld für Mitarbeitende und ausgebuchte Rechnungen. Zahlungen ohne Beleg, etwa Zinsen oder Kontogebühren, sind nicht dabei.'])],
    });
  }

  async #vat(period?: Period): Promise<void> {
    const { workbench, today } = this.#tools;
    if (workbench.taxFree) return this.#say({ text: `${workbench.smallBusiness ? 'Als Kleinunternehmer' : 'Mit steuerfreien Leistungen'} gibst du in der Regel keine Voranmeldung ab. Eine Ausnahme sind zum Beispiel Rechnungen aus dem Ausland, bei denen du die Umsatzsteuer selbst schuldest. Dafür erstellt Lexware keine Voranmeldung, die gibst du direkt bei ELSTER ab.` });
    const now = today().slice(0, 7), last = shiftMonth(now, -1);
    const { from, to } = period ?? { from: last, to: last };
    const quarter = Number(to.slice(5)) % 3 === 0 && shiftMonth(to, -2) === from;
    if (from !== to && !quarter) return this.#lack('missing', { text: 'Die Voranmeldung gilt für einen Monat oder ein Quartal. Welchen Zeitraum möchtest du?' });
    const label = quarter ? `${Number(to.slice(5)) / 3}. Quartal ${to.slice(0, 4)}` : monthLabel(from);
    if (to >= now) return this.#say({ text: `${label} ist noch nicht vorbei. Frag mich bitte danach noch einmal.` });
    const vat = await workbench.vat(quarter ? [from, shiftMonth(from, 1), to] : [from]);
    const time = quarter ? `das ${label}` : label;
    if (vat.count === 0) return this.#say({ text: `Für ${time} gibt es keine gebuchten Belege.`, ...(vat.todos.length > 0 ? { items: cut(vat.todos) } : {}) });
    // Im Übungsbetrieb merkt er sich keine Angaben zum echten Betrieb und fragt deshalb auch nicht.
    const { filer, guess } = workbench.taxes(), ask = !filer && workbench.stage !== 'practice', advisor = filer === 'advisor';
    const none = filer === 'none';
    const before = none ? 'Damit die Zahlen für die Umsatzsteuererklärung stimmen' : advisor ? 'Bevor deine Kanzlei die Zahlen bekommt' : filer === 'elster' ? 'Bevor du sie bei ELSTER abgibst' : 'Bevor du die Umsatzsteuer in Lexware abgibst';
    const clear = none ? 'Eine Voranmeldung gibst du nicht ab. Der Betrag zählt für deine Umsatzsteuererklärung am Jahresende.' : advisor ? 'Deine Kanzlei kann die Daten haben, sie gibt die Voranmeldung ab.' : `Abgeben kann ich sie nicht, das machst du ${filer === 'elster' ? 'bei ELSTER' : 'in Lexware'}.`;
    const sum = vat.vatCents >= 0 ? `gehen geschätzt ${euro(vat.vatCents)} ans Finanzamt` : `kommen geschätzt ${euro(-vat.vatCents)} vom Finanzamt zurück`, open = vat.todos.length > 0;
    this.#say({
      // Die Antwort steht vorn. Ohne Tageseinnahmen gäbe es nur eine falsche Zahl, deshalb steht dann keine da.
      text: vat.withoutTakings ? `Wie viel Umsatzsteuer für ${time} ans Finanzamt geht, kann ich noch nicht sagen, denn deine Tageseinnahmen sind noch nicht gebucht.${open ? ' Vor dem Abgeben ist noch offen:' : ''}`
        : `Für ${time} ${sum}, nach heutigem Stand.${open ? ` ${before}, ist noch etwas offen:` : ` Offenes habe ich nichts gefunden. ${clear}`}`,
      items: [
        ...cut(vat.todos), ...(vat.withoutTakings ? [] : [`Umsatzsteuer aus Einnahmen: ${euro(vat.incomeTaxCents)}, aus Ausgaben: ${euro(vat.expenseTaxCents)}`,
          'Ich schätze nach Belegdatum. Zählt bei dir der Tag der Zahlung oder hast du Belege aus dem Ausland, kommt Lexware auf andere Zahlen.']),
        none ? 'Bekommst du Post vom Finanzamt, dass du doch Voranmeldungen abgeben sollst, sag mir bitte Bescheid.' : filer === 'advisor' || filer === 'elster' ? 'Gib mir danach bitte das PDF der Voranmeldung. Es ist der Beleg für die Zahlung ans Finanzamt, und ich erkenne es von selbst.' : 'Gibst du sie in Lexware ab, schreibt Lexware alle Buchungen dieser Zeit fest.',
        ...(ask ? [`Sag mir bitte noch einmal kurz: Wer gibt deine Voranmeldung ab, dein Steuerberater, du mit Lexware oder du bei ELSTER? Oder hat dich das Finanzamt davon befreit?${guess === 'advisor' ? ' Ich vermute, dein Steuerberater, denn du exportierst die Monate für ihn.' : ''} Dann richte ich mich danach.`] : []),
      ],
    });
  }

  async #standing({ wish }: OrderOf<'draftStanding'>): Promise<void> {
    const plan = await this.#tools.workbench.planStanding(wish);
    this.#ask({
      text: 'Soll ich diesen Dauerbeleg als Entwurf anlegen? Lexware bucht ihn erst regelmäßig, wenn du ihn dort selbst aktivierst.',
      items: [`${plan.label}: ${euro(plan.cents)} an ${plan.supplier}`, `Kategorie: ${plan.account}`, `Umsatzsteuer: ${plan.tax === 'Keine' ? 'keine' : plan.tax.replace('%', ' %')}${wish.tax ? '' : ', so gibt Lexware es vor'}`, `Rhythmus: ${/Tage/.test(plan.interval) ? `alle ${plan.interval}` : plan.interval}, zuerst am ${german(plan.first)}`],
      yes: 'Entwurf anlegen',
    }, { kind: 'standing', plan });
  }

  async #transfers(name?: string): Promise<void> {
    const { workbench } = this.#tools;
    // Eine frische Abbuchung kann eine Rechnung schon bezahlt haben. Eine zweite Überweisung wäre echtes Geld.
    const { ok, stopped } = await workbench.begin({ job: 'readTransactions' });
    if (stopped) return this.#say({ text: 'Angehalten.' });
    const { rows, left } = await workbench.planTransfers(name), fresh = name ? await this.#notBooked((r) => containsName(r.supplier, name)) : [];
    if (rows.length === 0) return this.#say({ text: name ? `Von „${name}“ ist kein ${fresh.length > 0 ? 'gebuchter ' : ''}Beleg offen.` : 'Es gibt nichts zu überweisen. Kein gebuchter Beleg ist noch offen.', ...(fresh.length > 0 ? { items: fresh } : {}) });
    const ready = rows.flatMap(({ voucherId, supplier, number, plan }) => (plan.action === 'prepare' ? [{ voucherId, supplier, ...(number ? { number } : {}), transfer: plan.transfer }] : []));
    const unsure = rows.filter((r) => r.plan.action === 'ask'), none = rows.filter((r) => r.plan.action === 'none');
    const rest = [...fresh, ...restLines(unsure, none, left), ...(ok ? [] : [unreadPayments])];
    if (ready.length > 0) {
      return this.#ask({
        text: `Soll ich ${ready.length === 1 ? 'diese Überweisung' : `diese ${ready.length} Überweisungen über zusammen ${euro(ready.reduce((sum, r) => sum + r.transfer.cents, 0))}`} in Lexware vorbereiten? An die Bank geht nichts. Übermitteln musst du sie dort selbst.`,
        ...forBoth((told) => [...ready.map((o) => orderLine(o, told)), ...rest]), yes: ready.length === 1 ? 'Überweisung vorbereiten' : `${allOf(ready.length)} vorbereiten`,
      }, { kind: 'transfers', transfers: ready });
    }
    // Einzeln gefragt, reicht das Ja des Nutzers, sofern keine Angabe fehlt.
    const [only] = unsure;
    if (only && unsure.length === 1 && only.plan.action === 'ask' && only.plan.transfer) {
      const order = { voucherId: only.voucherId, supplier: only.supplier, ...(only.number ? { number: only.number } : {}), transfer: only.plan.transfer };
      return this.#ask({ text: `${only.plan.why.join(' ')} Soll ich die Überweisung trotzdem vorbereiten? An die Bank geht nichts.`, ...forBoth((told) => [orderLine(order, told), ...fresh, ...(ok ? [] : [unreadPayments])]), yes: 'Überweisung vorbereiten' }, { kind: 'transfers', transfers: [order] });
    }
    this.#say({ text: unsure.length > 0 ? 'Eindeutig ist keine Überweisung. Nenn mir einen Lieferanten, dann gehen wir ihn einzeln durch.' : 'Es gibt nichts zu überweisen.', items: rest });
  }

  /** Was der Nutzer noch bezahlen muss. Vorbereitet wird dabei nichts. */
  async #unpaid(name?: string): Promise<void> {
    const { workbench, today } = this.#tools;
    // Eine frische Abbuchung kann eine Rechnung schon bezahlt haben.
    const { ok, stopped } = await workbench.begin({ job: 'readTransactions' });
    if (stopped) return this.#say({ text: 'Angehalten.' });
    const { rows, left } = await workbench.planTransfers(name), unbooked = name ? 0 : workbench.unbooked;
    const fresh = name ? await this.#notBooked((r) => containsName(r.supplier, name)) : [], more = [...fresh, ...(ok ? [] : [unreadPayments]), ...(unbooked > 0 ? [`${oneOrMany(unbooked, 'Ein Beleg ist', 'Belege sind')} noch nicht gebucht. Auch ${unbooked === 1 ? 'das kann eine offene Rechnung' : 'darunter können offene Rechnungen'} sein.`] : [])];
    if (rows.length === 0) return this.#say({ text: name ? `Von „${name}“ ist kein ${fresh.length > 0 ? 'gebuchter ' : ''}Beleg offen.` : 'Du musst gerade nichts bezahlen. Alle gebuchten Belege sind bezahlt.', ...(more.length > 0 ? { items: more } : {}) });
    const pay = rows.filter((r) => r.plan.action === 'prepare'), unsure = rows.filter((r) => r.plan.action === 'ask'), none = rows.filter((r) => r.plan.action === 'none');
    const line = (r: TransferRow) => `${r.supplier}${r.number ? `, ${r.number}` : ''}: ${euro(r.openCents)}${r.due ? (r.due < today() ? `, war am ${german(r.due)} fällig` : `, fällig am ${german(r.due)}`) : ''}`;
    // Fehlt eine Zahlung, ist die Rechnung offen, oder das Geld kam aus einer anderen Quelle, etwa bar oder vor dem ältesten gelesenen Umsatz.
    const oldest = workbench.transactions().map((l) => l.date).sort()[0], before = oldest !== undefined && pay.some((r) => r.due !== undefined && r.due < oldest);
    if (before) more.unshift(`Deine Umsätze reichen nur bis zum ${german(oldest)} zurück. Was vorher bezahlt wurde, sehe ich nicht.`);
    const text = pay.length > 0 ? `Zu ${oneOrMany(pay.length, 'einer Rechnung', 'Rechnungen')} über ${pay.length === 1 ? '' : 'zusammen '}${euro(pay.reduce((sum, r) => sum + r.openCents, 0))} finde ich keine Zahlung. Hast du sie nicht anders bezahlt, musst du sie noch überweisen.` : unsure.length > 0 ? `Bei ${oneOrMany(unsure.length, 'einer offenen Rechnung', 'offenen Rechnungen')} musst du selbst hinsehen.` : unbooked > 0 ? 'Für die gebuchten Rechnungen musst du gerade nichts überweisen.' : 'Überweisen musst du gerade nichts.';
    this.#say({ text, items: [...pay.map(line), ...restLines(unsure, none, left), ...more] });
  }

  /** Fragt einmal für alle Zahlungen, bei denen nur das Ja fehlt. Bleibt an Beleg oder Zahlung etwas offen, entscheidet er das einzeln. */
  async #confirmPayments({ name }: OrderOf<'confirmPayments'>): Promise<void> {
    const { workbench } = this.#tools;
    if (!await this.#readPayments()) return;
    const fits = meant(given({ name })), waiting = workbench.transactions().filter((l) => l.confirm && fits(l)), all = waiting.filter((l) => ['link', 'private'].includes(l.confirm!)), now = all.slice(0, atOnce);
    const single = waiting.length - all.length, apart = single > 0 ? `${oneOrMany(single, 'Eine Zahlung braucht', 'Zahlungen brauchen')} ein eigenes Ja, etwa wegen Skonto oder einer Teilzahlung. Du findest sie unter „Umsätze“.` : '';
    if (now.length === 0) return this.#lack('none', { text: apart || `Es gibt keine Zahlung${name ? ` von oder an „${name}“` : ''}, bei der nur noch dein Ja fehlt.`, page: 'transactions' });
    const label = (l: TransactionRow) => `${l.name}, ${german(l.date)}, ${euro(l.cents)}`;
    this.#ask({
      text: `Soll ich ${now.length === 1 ? 'diese Zahlung' : `diese ${now.length} Zahlungen`} so zuordnen?${all.length > now.length ? ` Die übrigen ${all.length - now.length} kommen danach.` : ''}${apart && ` ${apart}`}`,
      items: now.map((l) => `${label(l)}: ${unasked(l.match!.message)}`), yes: now.length === 1 ? 'Zahlung zuordnen' : 'Alle zuordnen',
    }, { kind: 'confirmPayments', payments: now.map((l) => ({ id: l.id, shown: l.match!.message, label: label(l) })) });
  }

  async #together({ as, name, names = name ? [name] : [], days, tax: wanted }: OrderOf<'bookTogether'>): Promise<void> {
    const { workbench } = this.#tools;
    if (!as) return this.#say({ text: 'Ohne Beleg buche ich auf einmal nur Kontogebühren, Steuern und Privates. Für alles andere brauchst du einen Beleg.' });
    if (workbench.noPrivate && (as === 'private' || wanted === 'income')) return this.#say({ text: workbench.noPrivate });
    if (as === 'private' && names.length === 0) return this.#lack('missing', { text: 'Welche Zahlungen waren privat? Sag es mir bitte mit dem Namen, etwa: Buch alle Zahlungen an das Kino als privat.' });
    // Für „alle“ zählt der heutige Stand.
    if (!await this.#readPayments()) return;
    const fits = names.map((n) => ({ name: n, is: meant({ name: n }) })), named = (line: BankLine) => names.length === 0 || fits.some(({ is }) => is(line));
    // Nennt der Nutzer die Bank, zählt sein Wort, auch wenn der Zweck nicht nach einer Gebühr klingt.
    const byWord = as === 'fees' && names.length > 0 && workbench.withoutReceipt((line) => isFee(line) && named(line)).length === 0;
    const found = workbench.withoutReceipt((line) => (as === 'fees' ? (byWord || isFee(line)) && named(line) : as === 'tax' ? (names.length > 0 ? named(line) : isTaxOffice(line)) && (!wanted || (taxOf(line) ?? wanted) === wanted) : named(line)) && (!days || (line.date >= days.from && line.date <= days.to)), as === 'private');
    if (as === 'tax' && found.length === 0) return this.#lack('none', { text: 'Ich finde keine offene Abbuchung ans Finanzamt oder an die Gemeinde. Passt sie schon zu einem Beleg, etwa aus deiner Voranmeldung in Lexware, ordne sie ihm zu.', page: 'transactions' });
    // Eine Frage gilt für eine Steuer. Welche es ist, steht im Verwendungszweck, oder der Nutzer sagt es.
    const tax = wanted ?? (as === 'tax' ? taxOf(found[0]!) : undefined);
    if (as === 'tax' && !tax) return this.#lack('missing', { text: 'Welche Steuer war das: Umsatzsteuer, Gewerbesteuer, Einkommensteuer oder Kfz-Steuer? Im Verwendungszweck steht es nicht eindeutig, auf dem Bescheid schon.', items: cut(found.map(withPurpose)) });
    if (workbench.noPrivate && tax === 'income') return this.#say({ text: workbench.noPrivate });
    const what = as === 'fees' ? 'Kontogebühren' : tax ? taxes[tax].name : 'privat';
    if (found.length === 0) return this.#lack('none', { text: `Ich finde keine offene ${as === 'private' ? 'Zahlung' : 'Abbuchung'} ohne Beleg, ${as === 'fees' ? 'die nach Kontogebühren aussieht' : `die zu ${names.map((n) => `„${n}“`).join(' oder ')} passt`}. Wo Lexware selbst etwas vorschlägt, entscheidest du dort.`, page: 'transactions' });
    // Der Nutzer bestätigt nur, was er ganz gesehen hat.
    const now = found.filter((l) => !tax || wanted || taxOf(l) === tax).slice(0, atOnce), left = found.length - now.length;
    const sum = euro(now.reduce((s, l) => s + Math.abs(l.cents), 0)), [one, many] = kindsOf(now), mixed = now.some((l) => l.cents > 0) && now.some((l) => l.cents < 0);
    const nothing = names.length > 1 ? fits.filter(({ is }) => !found.some(is)).map((n) => `Zu „${n.name}“ finde ich nichts Offenes ohne Beleg.`) : [];
    const twice = await workbench.privatelyPaid(now);
    this.#ask({
      text: `Soll ich ${now.length === 1 ? `diese${one === 'Eingang' ? 'n' : ''} ${one} über ${sum}` : `diese ${now.length} ${many}${mixed ? '' : ` über zusammen ${sum}`}`} als ${what} buchen, ohne Beleg und ohne Umsatzsteuer?${as === 'fees' ? ` In Lexware heißt die Kategorie „${feeAccount}“. Weist die Abrechnung Umsatzsteuer aus oder schuldest du sie laut Rechnung selbst, sag Nein und gib mir die Rechnung als Beleg.` : ''}${now.some((l) => l.cents > 0) ? ' Was hereinkam, zählt dann nicht als Einnahme deines Betriebs.' : ''}${left > 0 ? ` ${oneOrMany(left, 'Eine weitere kommt', 'weitere kommen')} danach dran.` : ''}`,
      items: [...now.map(withPurpose), ...(as === 'private' && now.some(isWage) ? ['Achtung: Das sieht nach Lohn oder Gehalt aus. Für Angestellte ist das nicht privat, sondern gehört zur Lohnabrechnung.'] : []), ...nothing, ...twice.map((e) => `Achtung: ${documentLabel(e)} gilt als privat bezahlt. War es diese Abbuchung, zählt die Ausgabe sonst doppelt. Lösch dann in Lexware die Zahlung am Beleg und ordne ihm die Abbuchung zu.`), ...(tax === 'vat' ? ['Hast du die Voranmeldung über Lexware abgegeben, gibt es dort schon einen Beleg dafür. Dann sag Nein, und wir ordnen ihn zu.'] : []), ...(tax === 'income' ? ['Einkommensteuer ist privat. Deinen Gewinn mindert sie nicht. In Lexware heißt die Kategorie am Bankumsatz „Privatsteuern“, am Beleg „Einkommensteuer“.'] : []), ...(tax === 'trade' ? ['Gewerbesteuer mindert deinen steuerlichen Gewinn nicht. In der BWA steht sie trotzdem als Ausgabe.'] : [])], ...(tax === 'vat' || tax === 'income' || tax === 'trade' ? { sources: referencesOf(['steuern_buchen']) } : {}), yes: now.length === 1 ? 'Buchen' : `${allOf(now.length)} buchen`,
    }, { kind: 'together', transactions: now.map((l) => l.id), as, ...(tax ? { tax } : {}) });
  }

  async #transit({ cents: amounts = [], cash: told, withdrawn, private: own, ...which }: OrderOf<'bookTransit'>): Promise<void> {
    const { workbench } = this.#tools;
    let cash = told;
    if (own) return this.#say({ text: 'Geld zwischen deinem geschäftlichen und deinem privaten Konto ist keine Umbuchung, sondern privat. Sag mir dazu den Namen, der am Umsatz steht, etwa: Buch alle Zahlungen an das Kino als privat.' });
    if (withdrawn && !cash) return this.#lack('missing', { text: 'Hast du das Geld in deine Kasse gelegt? Dann sag es mir bitte mit dem Betrag, etwa: Ich habe 200 € abgehoben und in die Kasse gelegt. Hast du es für dich behalten, ist es privat.' });
    if (cash && amounts.length !== 1) return this.#lack('missing', { text: 'Um welchen Betrag geht es? Sag es mir bitte so: Ich habe 200 € abgehoben und in die Kasse gelegt.' });
    if (!await this.#readPayments()) return;
    // Was auf dem Umsatz als Bareinzahlung steht, kam aus der Kasse, auch wenn der Nutzer das nicht dazusagt.
    if (!cash && amounts.length === 1 && workbench.transactions().some((l) => l.cents === amounts[0] && isDeposit(l))) cash = { direction: 'in' };
    const found = workbench.transits(amounts, meant(which), cash);
    const line = (l: BankLine & { account: string }) => `${german(l.date)}, ${l.account}: ${euro(l.cents)}, ${l.name}`;
    const [only] = found;
    if (!only) return this.#lack('none', { text: amounts.length > 0 ? `Ich finde keinen offenen Umsatz über ${euro(amounts[0]!)}. Fehlt er noch in Lexware, hol erst die neuesten Umsätze von der Bank.` : 'Ich finde keine offene Umbuchung zwischen deinen Konten. Weißt du von einer, sag mir bitte den Betrag.', page: 'transactions' });
    if (amounts.length > 0 && found.length > 1) return this.#lack('several', { text: 'Welchen Umsatz meinst du? Sag es mir bitte noch einmal mit dem Tag, etwa: am 14.12.', items: cut(found.map((f) => line(f.lines[0]!))) });
    if (only.no) return this.#say({ text: only.no, page: 'transactions' });
    const now = found.slice(0, atOnce), transfers = now.map((f) => f.ids), [from, to] = only.lines as [Transaction, Transaction?];
    if (now.length > 1) {
      return this.#ask({
        text: `Soll ich diese ${now.length} Umbuchungen buchen? Das Geld wechselt nur das Konto, Einnahmen oder Ausgaben sind das nicht. In Lexware heißt die Kategorie „Geldtransit“.${found.length > now.length ? ' Weitere kommen danach.' : ''}`,
        items: now.map(({ lines: [a, b] }) => `${german(a!.date)}: ${euro(Math.abs(a!.cents))} von „${a!.account}“ auf „${b?.account ?? ''}“`), yes: `${allOf(now.length)} buchen`,
      }, { kind: 'transit', transfers, enter: false });
    }
    const sum = euro(Math.abs(from.cents));
    if (cash) {
      const there = await workbench.cashSide(from.id), out = from.cents < 0;
      if (!there && !out) {
        const { balance, entries } = await workbench.cashBook(), short = shortDay(entries, balance, { date: from.date, cents: -from.cents });
        if (short) return this.#say({ text: `Am ${german(short.date)} waren laut Kassenbuch nur ${euro(short.cents)} in der Kasse, ${sum} können dort nicht herausgekommen sein. Vermutlich fehlen im Kassenbuch noch Tageseinnahmen. Buch sie zuerst, dann passt auch die Umbuchung.`, items: [line(from)] });
      }
      const lost = there ? Math.abs(there.cents) - Math.abs(from.cents) : 0;
      if (there && lost > 0) {
        return this.#ask({
          text: `Soll ich ${sum} als Umbuchung aus der Kasse auf die Bank buchen? Laut Kassenbuch gingen am ${german(there.date)} ${euro(-there.cents)} zur Bank. ${euro(lost)} fehlen also noch. Sieh bitte auf dem Einzahlungsbeleg nach.`,
          items: [line(from)], yes: 'Umbuchung buchen',
        }, { kind: 'transit', transfers, enter: false, lost });
      }
      return this.#ask({
        text: `Soll ich ${sum} als Umbuchung ${out ? 'von der Bank in die Kasse' : 'aus der Kasse auf die Bank'} buchen? ${there ? `In der Kasse steht sie am ${german(there.date)} schon, also buche ich nur die Bank.` : `Ich trage sie am ${german(from.date)} auch ins Kassenbuch ein.`}`,
        items: [line(from)], yes: 'Umbuchung buchen',
      }, { kind: 'transit', transfers, enter: !there });
    }
    this.#ask({
      text: to ? `Soll ich die Umbuchung über ${sum} von „${from.account}“ auf „${to.account}“ buchen? ${only.ids.length === 2 ? '' : 'Eine Seite ist schon zugeordnet, ich buche die andere. '}Das Geld wechselt nur das Konto, Einnahme oder Ausgabe ist das nicht. In Lexware heißt die Kategorie „Geldtransit“.`
        : `Soll ich ${sum} als Umbuchung buchen? Die andere Seite finde ich auf keinem deiner Konten in Lexware. Leg das zweite Konto dort am besten auch an, sonst gilt der Betrag weiter als unterwegs („Geldtransit“). War es dein privates Konto, sag Nein, denn dann ist es privat.`,
      items: only.lines.map((l) => `${line(l)}${only.ids.includes(l.id) ? '' : ', ist schon gebucht'}`), yes: 'Umbuchung buchen',
    }, { kind: 'transit', transfers, enter: false });
  }

  /** Hat sich am Betrieb etwas geändert, muss niemand warten, bis er von selbst wieder nachsieht. */
  async #readCompany(): Promise<void> {
    const { workbench } = this.#tools, lines = () => (workbench.companyFacts ? factsLines(workbench.companyFacts, workbench) : []);
    const before = lines();
    await workbench.rereadCompany();
    const now = lines(), changed = before.length > 0 && now.join() !== before.join();
    this.#say({ text: `${changed ? 'Ich habe neu gelesen, und es hat sich etwas geändert.' : before.length > 0 ? 'Ich habe neu gelesen, es ist alles wie vorher.' : 'Das habe ich gelesen.'} So steht es in deinen Einstellungen in Lexware. Stimmt etwas nicht, ändere es dort unter „Allgemeine Einstellungen“ und sag mir Bescheid.`, items: now });
  }

  /** Vergleicht je Konto, was in den Büchern steht, mit dem Auszug. Den Stand auf dem Auszug kennt nur der Nutzer. */
  async #balance({ month: wanted, actualCents: actual, account }: OrderOf<'checkBalance'>): Promise<void> {
    const { workbench, today } = this.#tools, now = today().slice(0, 7);
    const month = wanted ?? shiftMonth(now, -1);
    if (month > now) return this.#lack('missing', { text: 'Dieser Monat kommt erst noch. Welchen meinst du?' });
    const day = month === now ? today() : shiftDay(`${shiftMonth(month, 1)}-01`, -1);
    const all = await workbench.balances(month);
    // Die Kasse heißt in Lexware oft anders, für den Nutzer ist sie die Kasse.
    const named = account && all.filter(({ balance: b }) => (/^(?:bar)?kasse$/i.test(account) && b.cash) || containsName(b.account, account) || containsName(account, b.account));
    if (named && named.length === 0 && all.length > 0) return this.#lack('none', { text: `Ein Konto „${account}“ finde ich in Lexware nicht. Welches meinst du?`, items: all.map(({ balance }) => balance.account) });
    const chosen = named || all;
    if (chosen.length === 0) return this.#say({ text: 'In Lexware finde ich weder ein Bankkonto mit Umsätzen noch eine Kasse.' });
    if (actual !== undefined && chosen.length > 1) return this.#lack('missing', { text: 'Zu welchem Konto gehört der Betrag? Nenn mir bitte beides zusammen.', items: chosen.map(({ balance }) => balance.account) });
    const results = chosen.map(({ balance, lines }) => ({ balance, ...compareBalance(balance, lines, day, actual) }));
    const [only] = results;
    if (actual !== undefined && only) {
      const where = only.balance.cash ? 'in der Kasse' : `auf ${only.balance.account}`, open = only.openCount > 0 ? ` ${oneOrMany(only.openCount, 'Ein Umsatz ist', 'Umsätze sind')} nur noch nicht zugeordnet.` : '';
      if (only.gapCents === 0) return this.#say({ text: `Stimmt genau: Am ${german(day)} müssen ${euro(actual)} ${where} sein.${open}`, page: 'transactions' });
      return this.#say({ text: `Das passt nicht: Nach Lexware müssten am ${german(day)} ${euro(only.expectedCents)} ${where} sein, du nennst ${euro(actual)}. Das sind ${euro(Math.abs(only.gapCents!))} ${only.gapCents! > 0 ? 'mehr' : 'weniger'}.`, items: only.clues, page: 'transactions' });
    }
    this.#say({
      text: `Das müsste am ${german(day)} da sein. Vergleich es bitte mit ${results.every((r) => r.balance.cash) ? 'dem Geld in deiner Kasse' : 'deinem Kontoauszug'} und sag mir den Betrag, wenn er abweicht. Dann suche ich den Grund.`,
      items: results.map((r) => `${r.balance.account}: ${euro(r.expectedCents)}${r.openCount > 0 ? `. Davon stehen ${euro(r.balance.bookedCents)} in den Büchern, ${oneOrMany(r.openCount, 'ein Umsatz', 'Umsätze')} über zusammen ${euro(r.openCents)} ${r.openCount === 1 ? 'ist' : 'sind'} noch nicht zugeordnet` : ''}`),
      page: 'transactions',
    });
  }

  /** Abschlag oder Schlussrechnung. Beides hängt möglichst am Angebot, denn nur dann zieht Lexware am Ende alles richtig ab. */
  async #projectInvoice(order: OrderOf<'downPayment'> | OrderOf<'closingInvoice'>): Promise<void> {
    const { workbench } = this.#tools, { command, name, number } = order, closing = command === 'closingInvoice', wish = 'wish' in order ? order.wish : { free: false };
    if (!closing && wish.cents === undefined && wish.percent === undefined) return this.#lack('missing', { text: 'Wie hoch soll der Abschlag sein? Sag es mir bitte noch einmal mit dem Kunden und einem Betrag in Euro, oder mit einem Prozentsatz vom Angebot.' });
    await workbench.freshen();
    const all = !closing && wish.free ? [] : await workbench.projects(command, (customer) => !name || sameCustomer({ customer }, name));
    const numbered = numberedIn(all, given({ number })), found = numbered.length > 0 || number ? numbered : all;
    const line = (p: Project) => `${p.customer}: ${p.type === 'quotation' ? 'Angebot' : 'Auftrag'} ${p.number} über ${euro(p.grossCents)}`;
    if (found.length > 1) return this.#lack('several', { text: `Um welches Angebot oder welchen Auftrag geht es? Nenn mir bitte die Nummer${closing ? '' : ' und noch einmal den Betrag'}.`, items: cut(found.map(line)) });
    const [project] = found;
    if (closing) {
      if (!project) return this.#lack('none', { text: `Ich finde kein Angebot${name ? ` für „${name}“` : ''}, zu dem es schon einen Abschlag gibt. Ohne Abschlag brauchst du nur eine gewöhnliche Rechnung.` });
      const plan = await workbench.planClosing(project);
      return this.#ask({
        text: `Soll ich die Schlussrechnung zum ${line(project).replace(/^.*?: /, '')} an ${project.customer} entwerfen? Nach Abzug bleiben ${euro(plan.claimCents)} zu zahlen.`,
        items: cut([...plan.lines, ...plan.deducted.map((d) => `Abzug, Abschlagsrechnung ${d.number}: ${euro(-d.grossCents)}`)]), yes: 'Schlussrechnung entwerfen',
      }, { kind: 'projectInvoice', plan });
    }
    if (!project && !name && !number) return this.#lack('missing', { text: 'An wen soll der Abschlag gehen? Sag es mir bitte noch einmal mit dem Kunden und dem Betrag.' });
    if (!project && (wish.cents === undefined || !name)) return this.#lack('none', { text: `Zu „${number ?? name}“ finde ich kein offenes Angebot, von dem ich ${String(wish.percent).replace('.', ',')} % nehmen könnte. Nenn mir bitte einen Betrag in Euro.` });
    const plan = await workbench.planDownPayment(wish, project ? { project } : { customer: name ?? '' }), { totals, tax, contact, earlierCents } = plan;
    this.#ask({
      text: `Soll ich ${contact.name} eine Abschlagsrechnung über ${euro(totals.grossCents)} entwerfen? ${project ? `Sie hängt am ${line(project).replace(/^.*?: /, '')}${project.type === 'quotation' ? ', das danach als angenommen gilt' : ''}.` : 'Ein offenes Angebot dazu habe ich nicht verwendet.'}`,
      items: [...(tax.type === 'vatfree' ? ['Ohne Umsatzsteuer'] : [`Netto ${euro(totals.netCents)}, dazu ${tax.percent} % Umsatzsteuer: ${euro(totals.taxCents)}`]), ...(earlierCents > 0 ? [`Bisherige Abschläge dazu: ${euro(earlierCents)}`] : [])], yes: 'Abschlag entwerfen',
    }, { kind: 'projectInvoice', plan });
  }

  /** Ob eine E-Rechnung fehlerhaft ist, entscheidet die Prüfung in Lexware, nicht Belegritter. */
  async #complain({ cents: amounts = [], ...which }: OrderOf<'complain'>): Promise<void> {
    const { workbench } = this.#tools, { name, number } = which;
    await workbench.freshen();
    const all = workbench.receiptsLike((e) => ['purchaseinvoice', 'purchasecreditnote'].includes(e.type) && e.status !== 'voided');
    const numbered = numberedIn(all, which);
    if (numbered.length === 0 && !name && !number && amounts.length === 0) return this.#lack('missing', { text: 'Welche Rechnung soll ich reklamieren? Nenn mir bitte den Lieferanten, die Belegnummer oder den Betrag.' });
    const ids = new Set(workbench.receiptsLike(calledLike(name)).map((e) => e.id));
    const found = numbered.length > 0 || number ? numbered : all.filter((e) => ids.has(e.id) && (amounts.length === 0 || amounts.includes(e.grossCents)));
    const [only] = found, show = (e: Entry) => ({ show: [{ kind: 'document' as const, id: e.id, label: documentLabel(e) }] });
    if (!only) return this.#lack('none', { text: `Ich finde keinen Beleg${name ? ` von „${name}“` : ''}, der dazu passt.`, page: 'receipts' });
    if (found.length > 1) return this.#lack('several', { text: 'Welche Rechnung meinst du? Sag es mir bitte noch einmal mit der Belegnummer.', items: cut(found.map((e) => documentLabel(e))) });
    const seen = await workbench.previewComplaint({ voucherId: only.id, supplier: only.name, number: only.number ?? 'ohne Nummer' });
    if (!seen) return this.#say({ text: 'An diesem Beleg meldet Lexware keine fehlerhafte E-Rechnung, deshalb gibt es dort nichts zu reklamieren. Stimmen Preise oder Leistungen nicht, schreib dem Lieferanten bitte selbst.', ...show(only) });
    const { complaint, before } = seen, mail = [`Betreff: ${complaint.subject}`, `Text: ${complaint.text}`, `Anhang: ${complaint.attachments.join(', ')}`];
    if (complaint.to.length === 0) return this.#say({ text: `Die E-Rechnung ist fehlerhaft, aber bei ${only.name} steht in Lexware keine E-Mail-Adresse. Sag sie mir, etwa so: Die E-Mail-Adresse von ${only.name} ist name@example.com. Danach reklamiere ich noch einmal. Oder schick sie selbst, das hier ist der Text von Lexware:`, items: mail.slice(0, 2), known: ['Den Text sieht nur der Nutzer.'], ...show(only) });
    this.#ask({
      text: `Lexware hält diese E-Rechnung für fehlerhaft. Soll ich ${only.name} jetzt per E-Mail um eine korrigierte bitten?${before ? ` ${before}` : ''}`,
      items: [`An: ${complaint.to.join(', ')}`, ...mail], known: [`Betreff: ${complaint.subject}`, 'Den Text der E-Mail sieht nur der Nutzer.'], ...show(only), yes: 'Reklamation verschicken',
    }, { kind: 'complaint', complaint });
  }

  async #changeSeries({ name, cents: amounts = [], next }: OrderOf<'changeSeries'>): Promise<void> {
    const all = (await this.#tools.workbench.series()).filter((s) => (!name || sameCustomer(s, name)) && (amounts.length === 0 || amounts.includes(s.grossCents)));
    const line = (s: RunningSeries) => `${s.customer}, ${s.rhythm} ${euro(s.grossCents)}, ${s.next ? `nächste Rechnung am ${german(s.next)}` : 'angehalten'}`;
    // Eine angehaltene Serie hält niemand noch einmal an. Einen neuen Termin kann auch eine laufende bekommen.
    const stopped = all.filter((s) => !s.next), fits = next === undefined ? all.filter((s) => s.next) : stopped.length > 0 ? stopped : all, [only] = fits;
    if (!only) return this.#lack('none', { text: all.length > 0 ? 'Diese Serie ist schon angehalten.' : `Ich finde keine Serie${name ? ` für „${name}“` : ''}.`, items: all.map(line) });
    if (fits.length > 1) return this.#lack('several', { text: 'Welche Serie meinst du? Nenn mir bitte den Kunden und den Betrag.', items: cut(fits.map(line)) });
    this.#ask({
      text: next ? `Soll diese Serie ab dem ${german(next)} weiterlaufen?` : 'Soll ich diese Serie anhalten? Lexware erstellt daraus dann keine Rechnungen mehr, bis du sie fortsetzt. Was schon geschrieben ist, bleibt.',
      items: [line(only), ...(next && only.sends ? ['Achtung: Bei dieser Serie schließt Lexware jede Rechnung von allein ab und verschickt sie.'] : [])], yes: next ? 'Serie fortsetzen' : 'Serie anhalten',
    }, { kind: 'changeSeries', series: only, ...given({ next }) });
  }

  /** Eine Serie entsteht aus einer Rechnung, die es schon gibt. So stehen Kunde, Text und Steuer fest. */
  async #series({ wish, ...which }: OrderOf<'seriesInvoice'>): Promise<void> {
    const only = await this.#findSales(which, { types: ['invoice'], what: 'keine fertige Rechnung, die ich wiederholen könnte,', skip: ['voided', 'draft'], which: 'Welche Rechnung soll sich wiederholen?' });
    if (!only) return;
    const plan = await this.#tools.workbench.planSeries(only.id, wish), { interval, first, last, customer, grossCents, number, lines, service } = plan;
    this.#ask({
      text: `Soll ich ${customer} diese Rechnung künftig ${rhythm(interval)} stellen, jedes Mal über ${euro(grossCents)}, zuerst am ${german(first)}${last ? ` und bis zum ${german(last)}` : ''}? Lexware legt dann jedes Mal einen Entwurf an, verschickt wird keiner von allein.`,
      items: cut([...lines, `Vorlage ist die Rechnung ${number}.`, ...(service ? [service === 'period' ? 'Der Leistungszeitraum beginnt jedes Mal am Tag der Rechnung.' : 'Als Leistungsdatum gilt jedes Mal der Tag der Rechnung.'] : [])]), show: [{ kind: 'document', id: only.id, label: documentLabel(only) }], yes: 'Serie anlegen',
    }, { kind: 'series', plan });
  }

  /** Wer seine Kasse von Hand führt, vermerkt darin oft, wer eine Rechnung bezahlt hat. Kommt dieses Geld noch einmal hinein, zählt es doppelt, auch wenn es an einem anderen Tag steht. Was vor der Rechnung kam, gehört zu einer älteren. */
  #paidBefore(entries: readonly CashLine[], customer: string, number = '', since = ''): string[] {
    return entries.filter((e) => e.cents > 0 && e.date >= since && [customer, number].some((n) => containsName(`${e.name} ${e.purpose}`, n)))
      .map((e) => `Achtung, von ${customer} steht schon etwas im Kassenbuch, am ${german(e.date)}: ${euro(e.cents)}, ${[e.name, e.purpose].filter(Boolean).join(', ')}. Ist es dasselbe Geld, sag Nein und nenn mir den richtigen Tag.`);
  }

  /** Privates Geld in der Kasse braucht nur einen Betrag. Alles andere braucht einen Beleg, denn an ihm hängen Kategorie und Steuer. */
  async #cash({ move: wish, on: day, cents: amounts = [], ...which }: OrderOf<'cashEntry'>): Promise<void> {
    const { workbench } = this.#tools, { name, number } = which, today = this.#tools.today();
    if (day && day > today) return this.#say({ text: 'Der Tag liegt in der Zukunft. Sag es mir bitte noch einmal, wenn das Geld geflossen ist.' });
    let found: Entry | undefined;
    if (wish === 'paid') {
      await workbench.freshen();
      const open = workbench.documentsLike((e) => ['purchaseinvoice', 'invoice', 'salesinvoice'].includes(e.type) && unpaid.includes(e.status) && (e.openCents ?? 0) > 0);
      const numbered = numberedIn(open, which);
      if (numbered.length === 0 && !name && !number && amounts.length === 0) return this.#lack('missing', { text: 'Welcher Beleg wurde bar bezahlt? Nenn mir bitte den Namen, die Belegnummer oder den Betrag.' });
      const ids = new Set(workbench.documentsLike(calledLike(name)).map((e) => e.id));
      const fits = numbered.length > 0 || number ? numbered : open.filter((e) => ids.has(e.id) && (amounts.length === 0 || amounts.includes(e.openCents!)));
      [found] = fits;
      if (!found) return this.#lack('none', { text: `Ich finde keinen gebuchten und noch offenen Beleg${name ? ` von „${name}“` : ''}, der dazu passt. Ist er noch neu, buch ihn zuerst. Ging es um dein eigenes Geld, sag etwa: Ich habe 50 € privat in die Kasse gelegt.`, page: 'receipts' });
      if (fits.length > 1) return this.#lack('several', { text: 'Welchen Beleg meinst du? Sag es mir bitte noch einmal mit der Belegnummer oder dem Betrag.', items: cut(fits.map(openLine)) });
      if (amounts.length > 0 && !amounts.includes(found.openCents!)) return this.#say({ text: `Bei diesem Beleg sind ${euro(found.openCents!)} offen, du nennst ${euro(amounts[0]!)}. Einen Teil trägst du bitte selbst in Lexware ein.`, items: [openLine(found)] });
    } else if (wish !== 'tips' && workbench.noPrivate) return this.#say({ text: workbench.noPrivate });
    else if (wish === 'tips' && (amounts.length !== 1 || amounts[0] === 0)) return this.#lack('missing', { text: 'Wie viel Trinkgeld hast du aus der Kasse ausgezahlt?' });
    else if (amounts.length !== 1 || amounts[0] === 0) return this.#lack('missing', { text: `Um welchen Betrag geht es? Sag es mir bitte so: ${wish === 'in' ? 'Ich habe 50 € privat in die Kasse gelegt.' : 'Ich habe 50 € privat aus der Kasse genommen.'}` });
    const out = found ? found.type === 'purchaseinvoice' : wish !== 'in', cents = (found?.openCents ?? amounts[0]!) * (out ? -1 : 1);
    // Ohne Angabe zahlt man einen Einkauf an dem Tag, der auf dem Beleg steht.
    const date = day ?? (found && out && found.date && found.date <= today ? found.date : today);
    const { balance, entries } = await workbench.cashBook();
    const short = shortDay(entries, balance, { date, cents });
    if (short) return this.#lack('missing', { text: short.date === today || balance + cents < 0 ? `In der Kasse sind laut Lexware nur ${euro(Math.min(balance, short.cents))}, das reicht nicht. Fehlt dort noch Geld, das du hineingelegt hast, sag mir zuerst das.`
      : `Am ${german(short.date)} waren laut Kassenbuch nur ${euro(short.cents)} in der Kasse, das reicht nicht. ${day || !found ? 'Stimmt der Tag? Fehlt davor noch eine Einnahme oder Geld, das du hineingelegt hast, sag mir zuerst das.' : `Der ${german(date)} steht auf dem Beleg. An welchem Tag hast du wirklich bezahlt?`}` });
    const before = found && !out ? this.#paidBefore(entries, found.name, found.number, found.date) : [], twins = before.length > 0 ? [] : entries.filter((e) => e.date === date && e.cents === cents), bank = found ? workbench.paymentsFor(found.id) : [];
    const label = found ? openLine(found) : wish === 'tips' ? `${euro(Math.abs(cents))} Trinkgeld an Angestellte${name ? ` (${name})` : ''}` : `${euro(Math.abs(cents))} privat ${out ? 'aus der Kasse genommen' : 'in die Kasse gelegt'}`;
    this.#ask({
      text: `${wish === 'tips' ? `Hast du die ${euro(-cents)} Trinkgeld bar aus der Kasse ausgezahlt? Dann trage ich es am ${german(date)} ins Kassenbuch ein.` : `Soll ich das am ${german(date)} ins Kassenbuch eintragen?`} In der Kasse sind danach ${euro(balance + cents)}.${found ? ' Der Beleg gilt damit als bezahlt.' : ''}`,
      items: [label, ...before, ...twins.map((e) => `Achtung, an dem Tag stehen schon ${euro(e.cents)} im Kassenbuch: ${[e.name, e.purpose].filter(Boolean).join(', ')}`), ...bank.map((t) => `Achtung, dazu passt ein Umsatz auf dem Geschäftskonto: ${describeLine(t)}`), ...(found && out && !day && date !== today ? ['Der Tag steht so auf dem Beleg. Hast du an einem anderen bezahlt, sag ihn mir.'] : [])],
      ...(found ? { show: [{ kind: 'document' as const, id: found.id, label: documentLabel(found) }] } : {}), yes: 'Ins Kassenbuch eintragen',
    }, { kind: 'cash', label, entry: { date, cents, for: found ? { voucherId: found.id } : wish === 'tips' ? { category: tipsCategory, note: name ? `Trinkgeld ausgezahlt: ${name}` : 'Trinkgeld ausgezahlt' } : { category: out ? privateCash.out : privateCash.in, note: out ? 'Privat entnommen' : 'Privat eingelegt' } } });
  }

  async #cancelCash({ name, on: day, cents: amounts = [], why = 'Falsch eingetragen' }: OrderOf<'cancelCash'>): Promise<void> {
    if (!name && !day && amounts.length === 0) return this.#lack('missing', { text: 'Welchen Eintrag im Kassenbuch soll ich stornieren? Nenn mir bitte den Tag, den Betrag oder den Zweck.' });
    const { balance, entries } = await this.#tools.workbench.cashBook(), shown = (e: CashLine) => `${german(e.date)}: ${euro(e.cents)}, ${[e.name, e.purpose].filter(Boolean).join(', ')}`;
    const fits = entries.filter((e) => (!name || plain(`${e.name} ${e.purpose}`).includes(plain(name))) && (!day || e.date === day) && (amounts.length === 0 || amounts.includes(Math.abs(e.cents)))), [line] = fits;
    if (!line) return this.#lack('none', { text: 'Dazu finde ich keinen Eintrag im Kassenbuch.' });
    if (fits.length > 1) return this.#lack('several', { text: 'Welchen Eintrag meinst du? Nenn mir bitte dazu, was ihn unterscheidet: Tag, Betrag oder Zweck.', items: cut(fits.map(shown)) });
    const short = shortDay(entries, balance, { date: line.date, cents: -line.cents });
    if (short) return this.#say({ text: `Ohne diesen Eintrag wäre die Kasse am ${german(short.date)} im Minus. Tragen wir zuerst den richtigen Eintrag ein, dann lässt sich der falsche stornieren.`, items: [shown(line)] });
    this.#ask({
      text: `Soll ich diesen Eintrag im Kassenbuch stornieren? In der Kasse sind danach ${euro(balance - line.cents)}. War damit ein Beleg bezahlt, ist er wieder offen. Als Grund steht dort: ${why}.`,
      items: [shown(line)], yes: 'Eintrag stornieren',
    }, { kind: 'cancelCash', line, why });
  }

  /** Das Kassenbuch zum Nachlesen, mit dem Stand nach jedem Tag. */
  async #showCash({ days }: OrderOf<'showCash'>): Promise<void> {
    const { balance, entries } = await this.#tools.workbench.cashBook();
    if (entries.length === 0) return this.#say({ text: `Im Kassenbuch steht noch nichts. In der Kasse sind laut Lexware ${euro(balance)}.` });
    const rows = entries.filter((e) => !days || (e.date >= days.from && e.date <= days.to)).sort((a, b) => a.date.localeCompare(b.date));
    if (rows.length === 0) return this.#say({ text: `In dieser Zeit steht nichts im Kassenbuch. In der Kasse sind laut Lexware jetzt ${euro(balance)}.` });
    const after = (day: string) => balance - entries.filter((e) => e.date > day).reduce((sum, e) => sum + e.cents, 0);
    this.#say({
      text: `In der Kasse sind laut Lexware jetzt ${euro(balance)}. Das steht im Kassenbuch:`,
      items: cut(rows.toReversed().map((e, i, all) => `${german(e.date)}: ${euro(e.cents)}, ${[e.name, e.purpose].filter(Boolean).join(', ')}${all[i - 1]?.date === e.date ? '' : `. Am Abend waren ${euro(after(e.date))} da`}`)),
    });
  }

  async #undoPrivate({ name, number, cents: amounts = [] }: OrderOf<'undoPrivate'>): Promise<void> {
    const { workbench } = this.#tools;
    if (!name && !number && amounts.length === 0) return this.#lack('missing', { text: 'Bei welchem Beleg soll ich die private Zahlung zurücknehmen? Nenn mir bitte den Lieferanten, die Belegnummer oder den Betrag.' });
    await workbench.freshen();
    const paid = workbench.receiptsLike((e, alsoCalled) => e.type === 'purchaseinvoice' && ['paid', 'paidoff'].includes(e.status) && calledLike(name)(e, alsoCalled) && (!number || (!!e.number && containsName(e.number, number))) && (amounts.length === 0 || amounts.includes(e.grossCents)));
    // Zu jedem fragt er Lexware einzeln, das dauert.
    const found: { e: Entry; payment: OwnPayment }[] = [];
    for (const e of paid.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, 10)) { const payment = await workbench.ownPayment(e.id); if (payment) found.push({ e, payment }); }
    const [only] = found;
    if (!only) return this.#lack('none', { text: `Ich finde ${paid.length > 10 ? 'unter den zehn neuesten ' : ''}keinen Beleg${name ? ` von „${name}“` : ''}, der als privat bezahlt eingetragen ist. Hängt eine Zahlung vom Konto daran, löst du sie bei den Umsätzen mit „Stimmt nicht?“.`, page: 'receipts' });
    if (found.length > 1) return this.#lack('several', { text: 'Welchen Beleg meinst du? Nenn mir bitte die Belegnummer oder den Betrag.', items: cut(found.map(({ e }) => documentLabel(e))) });
    const { e, payment } = only, label = documentLabel(e);
    this.#ask({
      text: `Soll ich zurücknehmen, dass du diesen Beleg am ${german(payment.date)} privat bezahlt hast? Er ist danach wieder offen.`,
      items: [`${label}, ${euro(payment.cents)}`], show: [{ kind: 'document', id: e.id, label }], yes: 'Zahlung zurücknehmen',
    }, { kind: 'undoPrivate', payment, label });
  }

  /** Bei wenigen offenen Rückfragen stehen die Namen dabei, sonst müsste der Nutzer nachsehen, welche es sind. */
  #stillOpen(): string {
    const rows = this.#tools.workbench.questions(), names = [...new Set(rows.map((q) => q.supplier))];
    return `${oneOrMany(rows.length, 'Eine Rückfrage ist', 'Rückfragen sind')} noch offen${names.length <= 3 ? `: ${names.join(', ')}` : ''}.`;
  }

  async #paidPrivately({ receipts = [] }: OrderOf<'paidPrivately'>): Promise<void> {
    const { workbench } = this.#tools, wanted = receipts.filter((w) => w.name || w.number || w.cents?.length);
    await workbench.freshen();
    if (wanted.length === 0) return this.#lack('missing', { text: 'Welchen Beleg hast du privat bezahlt? Nenn mir bitte den Lieferanten, die Belegnummer oder den Betrag.' });
    const open = workbench.receiptsLike((e) => e.type === 'purchaseinvoice' && unpaid.includes(e.status) && (e.openCents ?? 0) > 0);
    const chosen = new Map<string, Entry>(), missing: string[] = [], unclear: Entry[] = [];
    // Nennt der Nutzer zweimal dasselbe, etwa zwei Einkäufe beim selben Händler, meint er zwei Belege.
    for (const same of Map.groupBy(wanted, (w) => JSON.stringify([w.name && plain(w.name), w.number, w.cents])).values()) {
      const { name, number, cents: amounts = [] } = same[0]!, numbered = numberedIn(open, same[0]!);
      const ids = new Set(workbench.receiptsLike(calledLike(name)).map((e) => e.id));
      const found = numbered.length > 0 || number ? numbered : open.filter((e) => ids.has(e.id) && (amounts.length === 0 || amounts.includes(e.grossCents)));
      if (found.length < same.length) missing.push([name, number, ...amounts.map(euro)].filter(Boolean).join(', '));
      if (found.length > same.length) unclear.push(...found);
      else for (const e of found) chosen.set(e.id, e);
    }
    const doubtful = new Set(unclear.filter((e) => !chosen.has(e.id))), rows = [...chosen.values()];
    if (doubtful.size > 0) return this.#lack('several', { text: 'Welchen Beleg meinst du? Sag es mir bitte noch einmal mit der Belegnummer oder dem Betrag.', items: cut([...doubtful].map(openLine)) });
    const none = missing.map((m) => `„${m}“`).join(', ');
    if (rows.length === 0) return this.#lack('none', { text: `Ich finde keinen gebuchten und noch offenen Beleg zu ${none}. Ist er noch neu, buch ihn zuerst.`, page: 'receipts' });
    const vouchers = rows.map((e) => ({ id: e.id, label: openLine(e), cents: e.openCents!, date: e.date ?? this.#tools.today() })), one = rows.length === 1;
    this.#ask({
      text: `${one ? `Soll ich diesen Beleg als privat bezahlt erfassen, am ${german(vouchers[0]!.date)}? Er gilt danach als bezahlt` : `Soll ich diese ${rows.length} Belege als privat bezahlt erfassen, jeden an seinem Belegdatum? Zusammen sind es ${euro(vouchers.reduce((sum, v) => sum + v.cents, 0))}. Sie gelten danach als bezahlt`}, und auf dem Geschäftskonto suche ich keine Zahlung mehr dazu.${none ? ` Nicht genug gebuchte und offene Belege finde ich zu ${none}.` : ''}`,
      items: vouchers.flatMap((v) => [v.label, ...workbench.paymentsFor(v.id).map((p) => `Achtung, dazu passt ein Umsatz auf dem Geschäftskonto: ${describeLine(p)}`)]),
      show: rows.map((e) => ({ kind: 'document' as const, id: e.id, label: documentLabel(e) })), yes: one ? 'Als privat bezahlt erfassen' : `${allOf(rows.length)} als privat bezahlt erfassen`,
    }, { kind: 'paidPrivately', vouchers });
  }

  async #takings({ takings }: OrderOf<'bookTakings'>): Promise<void> {
    const { workbench } = this.#tools, plan = await workbench.planTakings(takings), { date } = takings, fixes = plan.vouchers.filter((v) => v.correction);
    const cash = plan.vouchers.find((v) => v.side === 'cash' && !v.paid && !v.correction), card = plan.vouchers.find((v) => v.side === 'card');
    const { entries: book, balance } = cash || fixes.length > 0 ? await workbench.cashBook() : { entries: [], balance: 0 }, wrong = isCorrected(plan), unpaidSales = workbench.reports().invoices.filter((i) => i.number && !i.receivedCents), before = unpaidSales.filter((i) => !wrong && i.openCents <= (cash?.cents ?? 0)).flatMap((i) => this.#paidBefore(book, i.customer, i.number, workbench.documentsLike((e) => e.id === i.id)[0]?.date));
    const change = plan.vouchers.reduce((sum, v) => sum + (v.side === 'cash' && !v.paid ? v.cents : 0), 0), short = shortDay(book, balance, { date, cents: change });
    if (short) return this.#say({ text: `Dann fehlte Bargeld in der Kasse: Am ${german(short.date)} waren nur ${euro(short.cents)} da, und ${euro(-change)} gingen ab. Fehlt im Kassenbuch noch etwas, das an dem Tag in der Kasse war, etwa Wechselgeld? Dann trag ich das zuerst ein.` });
    const { pooled } = takings, what = takingsName(takings), cardWord = pooled ? 'Laut Abrechnung' : 'Karte';
    const most = Math.max(cash?.cents ?? 0, card?.cents ?? 0), maybeInside = pooled || wrong || before.length > 0 ? '' : unpaidSales.filter((i) => i.openCents <= most).slice(0, 2).map((i) => `${i.number} von ${i.customer} über ${euro(i.openCents)}`).join(' oder ');
    const twins = cash ? book.filter((e) => e.date === date && e.cents > 0 && (e.cents === cash.cents || /einnahme/i.test(`${e.name} ${e.purpose}`))) : [];
    this.#ask({
      text: wrong ? `Soll ich die ${what} berichtigen?${fixes.length > 0 ? ' Der bisherige Eintrag im Kassenbuch bleibt stehen, dazu kommt eine Korrektur über den Unterschied.' : ''}` : `Soll ich die ${what} buchen?${cash ? ' Das Bargeld trage ich ins Kassenbuch ein.' : ''}${card && !card.id ? (pooled ? ' Sie bleiben offen, bis ich ihnen die Auszahlung zuordne.' : ` Die Kartenzahlungen bleiben offen, bis ${card.name} auszahlt.`) : ''}`,
      items: [
        ...(plan.cashBefore === undefined ? [] : [`Bar ${euro(partCents(takings.cash))} statt bisher ${euro(plan.cashBefore)}`]),
        ...fixes.map((v) => `Korrektur ${v.cents > 0 ? '+' : ''}${euro(v.cents)}${v.items.length > 0 ? `: ${v.items.map(describeItem).join(', ')}` : ''}`),
        ...plan.vouchers.filter((v) => !v.correction).filter((v) => v.was || (v.side === 'cash' ? !v.paid : !v.id)).map((v) => `${v.side === 'cash' ? 'Bar' : cardWord} ${euro(v.cents)}${v.was && v.was.cents !== v.cents ? ` statt bisher ${euro(v.was.cents)}` : ''}${v.items.length > 0 ? `: ${v.items.map(describeItem).join(', ')}` : ', noch nicht im Kassenbuch'}`),
        ...(plan.kept ?? []).map((k) => `${k.side === 'cash' ? 'Bar' : cardWord} bleibt bei ${euro(k.cents)}`),
        ...(wrong && date.slice(0, 7) < this.#tools.today().slice(0, 7) ? ['Hast du die Umsatzsteuer für diesen Monat schon gemeldet, gib die Voranmeldung danach berichtigt noch einmal ab.'] : []),
        ...(takings.note ? [`Notiz am Beleg: ${takings.note}`] : []),
        ...twins.map((e) => `Achtung, an dem Tag stehen schon ${euro(e.cents)} im Kassenbuch: ${[e.name, e.purpose].filter(Boolean).join(', ')}`),
        ...before,
        ...(maybeInside ? [`Hat an dem Tag jemand eine Rechnung an der Kasse bezahlt, etwa ${maybeInside}? Dann sag es mir vorher, sonst zählt sie doppelt.`] : []),
      ],
      yes: wrong ? 'Einnahmen berichtigen' : 'Einnahmen buchen',
    }, { kind: 'takings', plan });
  }

  /** Fragt nach, bis der Eigenbeleg vollständig ist. */
  async #own({ own, category }: OrderOf<'ownReceipt'>): Promise<void> {
    const { workbench } = this.#tools, plan = await workbench.planOwn(own, category);
    await workbench.freshen();
    const twins = plan.begun ? [] : workbench.receiptsLike((e) => e.grossCents === own.cents && e.date === own.date && isExpense(e.type));
    this.#ask({
      text: `Soll ich diesen Eigenbeleg über ${euro(own.cents)} schreiben und auf ${plan.category} buchen? Er ersetzt die fehlende Quittung.`,
      items: [`${german(own.date)}, ${own.payee}: ${own.what}`, `Kein Beleg, weil: ${own.why}`, 'Umsatzsteuer rechne ich dabei nicht heraus.', ...twins.map((e) => `Achtung, vom selben Tag gibt es schon einen Beleg über ${euro(e.grossCents)}: ${e.name}${e.number ? `, Nr. ${e.number}` : ''}`)],
      yes: 'Eigenbeleg buchen',
    }, { kind: 'own', plan });
  }

  async #meals({ facts, no }: OrderOf<'bookMeals'>): Promise<void> {
    const { workbench } = this.#tools;
    if (no || isCorporation(workbench.companyName)) return this.#say({ text: no ?? noMeals.company });
    const found = mealDays(facts);
    if ('lack' in found) return this.#lack('missing', { text: found.lack });
    if ('no' in found) return this.#say({ text: found.no });
    const { days } = found, cents = mealCents(days);
    await workbench.freshen();
    const [twin] = workbench.receiptsLike((e) => coversDays(e.number, days));
    const plan = await workbench.planOwn({ date: days.at(-1)!.date, cents, what: facts.place, payee: workbench.companyName, why: facts.why, meals: { days, away: awayText(facts) } }, mealCategory);
    // Dieselbe Reise darf er nach einer Panne zu Ende buchen.
    if (twin && twin.number !== plan.number) return this.#say({ text: `Für einen dieser Tage gibt es schon eine Verpflegungspauschale, unter der Nummer ${twin.number}. Je Tag gibt es sie nur einmal.` });
    this.#ask({
      text: `Soll ich ${euro(cents)} Verpflegungspauschale buchen? Ich schreibe den Eigenbeleg und trage ihn als privat bezahlt ein.`,
      items: [`${mealSpan(days)}, ${awayText(facts)}: ${facts.place}`, `Anlass: ${facts.why}`, ...mealSums(days), 'Die Pauschale ersetzt deine Essensbelege von unterwegs. Hat dir jemand Mahlzeiten gestellt, frag bitte deinen Steuerberater, ob sie niedriger ist.'],
      yes: 'Pauschale buchen',
    }, { kind: 'own', plan });
  }

  async #taxReceipt(): Promise<void> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const plans = await workbench.planTaxReceipts();
    if (plans.length > 0) return this.#askTaxReceipts(plans);
    const { rates, papers } = workbench.taxes(), page = 'reports';
    if (rates.length === 0 || papers.length === 0) return this.#lack('missing', { text: 'Dafür brauche ich deinen Steuerbescheid. Lies ihn bitte am Rechner unter Berichte bei den Steuern ein und speichere die Beträge.', page });
    // Ist sie schon ohne Beleg gebucht, stünde sie mit einem neuen doppelt in den Büchern.
    if (rates.some((r) => r.state === 'unknown')) return this.#lack('missing', { text: 'Ob deine letzte Vorauszahlung schon abgebucht ist, weiß ich noch nicht. Sag „Wo fehlt mir noch ein Beleg?“, dann sehe ich in deinen Umsätzen nach.', page: 'transactions' });
    this.#say({ text: 'Zu den Vorauszahlungen, die gerade anstehen, fehlt kein Beleg. Zwei Wochen vor dem nächsten Termin frage ich dich von selbst.', page });
  }

  #askTaxReceipts(plans: TaxReceiptPlan[]): void {
    const [first] = plans, one = plans.length === 1, own = plans.some((p) => p.rate.paid), there = plans.some((p) => p.debited);
    this.#ask({
      text: `${one ? `Soll ich den Beleg für deine Vorauszahlung zur ${first!.name} anlegen` : `Soll ich diese ${plans.length} Belege für deine Vorauszahlungen anlegen`}? Dein Bescheid kommt daran.${own || there ? '' : ` Kommt die Abbuchung, ordne ich sie ${one ? 'ihm' : 'ihnen'} zu.`}`,
      items: plans.map(({ name, rate, debited }) => `${name}: ${euro(rate.cents)}, fällig am ${german(rate.day)}${rate.paid ? ', vom Privatkonto bezahlt' : debited ? ', schon abgebucht' : ''}`),
      yes: one ? 'Beleg anlegen' : `${allOf(plans.length)} anlegen`,
    }, { kind: 'taxReceipt', plans });
  }

  async #trip({ facts, no }: OrderOf<'bookTrip'>): Promise<void> {
    if (no) return this.#say({ text: no });
    // Wer eine Bilanz macht, braucht die Einlage nicht, die bucht Lexware selbst.
    const { companyFacts, companyName } = this.#tools.workbench, balance = companyFacts?.profit ? companyFacts.profit === 'balance' : isCorporation(companyName);
    await this.#offerTrip({ ...facts, deposit: facts.deposit ?? !balance });
  }

  async #offerTrip(trip: Trip): Promise<void> {
    const plan = await this.#tools.workbench.planTrip(trip), cents = euro(tripCents(trip));
    this.#ask({
      text: plan.begun ? `Von dieser Fahrt steht schon ein Teil in Lexware. Soll ich den Rest nachholen?` : `Soll ich diese Fahrt mit ${cents} buchen? Ich schreibe den Eigenbeleg und trage alles als privat bezahlt ein.`,
      items: [
        `${german(trip.date)}${trip.hours ? `, ${trip.hours}` : ''}: ${trip.route}`, `Anlass: ${trip.why}`, `${trip.km} km zu je 0,30 €, macht ${cents}`,
        ...(trip.deposit ? [`Dazu buche ich denselben Betrag als Privateinlage, also als Geld, das du aus eigener Tasche in den Betrieb gegeben hast. Das erwartet das Finanzamt bei der Einnahmenüberschussrechnung.${this.#tools.workbench.companyFacts?.profit ? '' : ' Machst du eine Bilanz, sag „ohne Einlage“.'}`] : []),
        ...plan.others.map((o) => `An dem Tag schon gebucht: ${o}`),
      ],
      yes: plan.begun ? 'Rest nachholen' : 'Fahrt buchen',
    }, { kind: 'trip', plan });
  }

  async #payout({ numbers, pasted, day, cents, provider, tax }: OrderOf<'bookPayout'>): Promise<void> {
    const { workbench } = this.#tools, from = provider ? ` von ${provider}` : '';
    if (pasted && !this.#statement) return this.#say({ text: 'Die Abrechnung habe ich nicht mehr. Füg sie bitte noch einmal hier ein.' });
    if (!await this.#readPayments()) return;
    const look = (fits: (line: BankLine) => boolean) => workbench.planPayout({ numbers, provider, cents, ...(pasted ? { statement: this.#statement! } : {}), fits });
    // Der Tag kann auch zu einer Rechnung gehören. Dann passt er zu keiner Auszahlung.
    const onDay = look(meant(given({ day }))), found = 'no' in onDay && day ? look(() => true) : onDay;
    if ('no' in found && found.first) return this.#ask({ text: `${found.no} Soll ich sie zuerst buchen? Danach ordne ich beides der Auszahlung zu.`, yes: 'Rechnung buchen' }, { kind: 'job', order: { job: 'bookReceipts', receipts: [found.first] } });
    if ('no' in found) return this.#say({ text: found.no, page: 'transactions' });
    if ('choose' in found) return this.#lack('several', { text: 'Welche Auszahlung meinst du? Nenn mir bitte den Betrag oder den Tag, etwa: am 14.12.', items: cut(found.choose.map(describeLine)) });
    const voucher = (e: Entry) => `${e.number ?? 'ohne Nummer'}, ${e.name}: ${isIncome(e.type) === isCredit(e.type) ? '-' : ''}${euro(e.openCents!)}`;
    if ('open' in found) return this.#lack('missing', { text: `Welche Rechnungen in der Auszahlung${from} über ${euro(found.payout.cents)} stecken, steht nicht auf dem Konto. Öffne bei ${provider ?? 'deinem Anbieter'} die Abrechnung dazu, kopier sie und füg sie hier ein. Oder nenn mir die Rechnungsnummern. Diese Rechnungen sind offen:`, items: cut(found.open.map(voucher)) });
    const { plan } = found, { payout, entries, feeCents } = plan;
    const items = [describeLine(payout), ...entries.map(voucher)];
    if (feeCents > 0 && !tax) return this.#lack('missing', {
      text: `Zwischen den Belegen und der Auszahlung fehlen ${euro(feeCents)}, das ist wohl die Gebühr${from}. Sieh bitte auf die Gebührenrechnung. Steht darauf deutsche Umsatzsteuer und bekommst du Vorsteuer zurück, antworte „mit Steuer“, sonst „ohne Steuer“. Steht dort „Reverse Charge“ oder „Steuerschuldnerschaft des Leistungsempfängers“, erfass die Gebührenrechnung zuerst als Beleg und nenn mir dann ihre Nummer.`, items,
    });
    this.#ask({
      text: `Soll ich die Auszahlung${from} über ${euro(payout.cents)} ${entries.length === 1 ? 'diesem Beleg' : `diesen ${entries.length} Belegen`} zuordnen? ${entries.length === 1 ? 'Er gilt' : 'Sie gelten'} danach als bezahlt.${feeCents > 0 ? ` Der Rest von ${euro(feeCents)} wird als Gebühr ${tax === 'with' ? 'mit' : 'ohne'} Steuer gebucht.` : ''}`,
      items: [...(feeCents > 0 && tax === 'without' ? ['Sitzt der Anbieter im Ausland, schuldest du auf die Gebühr oft selbst Umsatzsteuer (§ 13b). Dann sag erst Nein, erfass die Gebührenrechnung als Beleg und nenn mir ihre Nummer.'] : []), ...items], yes: 'Auszahlung zuordnen',
    }, { kind: 'payout', plan, tax: tax ?? 'without' });
  }

  async #settleReturn({ kind, cents = [], ...which }: OrderOf<'settleReturn'>): Promise<void> {
    const { workbench } = this.#tools;
    if (!await this.#readPayments()) return;
    const found = await workbench.planReturn(kind, cents, meant(which));
    if ('no' in found) return this.#lack('none', { text: found.no, page: 'transactions' });
    if ('choose' in found) return this.#lack('several', { text: 'Das passt auf mehrere Zahlungen. Nenn mir bitte den Betrag oder den Tag, etwa: am 14.12.', items: cut(found.choose.map(describeLine)) });
    const { plan: { first, back, voucher, feeCents, twice }, was, onlyBack } = found;
    const over = voucher ? Math.abs(first.cents) - voucher.openCents! : 0;
    // Quelle: https://help.lexware.de/de-form/articles/548924
    if (back && !onlyBack && (twice || voucher) && first.date.slice(0, 4) !== back.date.slice(0, 4)) return this.#say({ text: `Zwischen Zahlung und Rückzahlung liegt ein Jahreswechsel. Dann gehört der Ausgleich in Lexware nicht auf Durchlaufende Posten, sondern auf einen Beleg vom Typ ${first.cents < 0 ? 'Ausgabenminderung' : 'Einnahmenminderung'}. Erfass ihn bitte in Lexware, am besten nach Rücksprache mit deiner Steuerberatung.`, items: [first, back].map(describeLine), page: 'transactions' });
    const passing = 'Durchlaufende Posten. Dort heben sie sich auf und zählen weder als Einnahme noch als Ausgabe.';
    const steps = [
      twice && !back ? 'Sieh bitte zuerst im Online-Banking nach, ob das Geld wirklich zweimal da ist, denn manchmal steht ein Umsatz in Lexware nur doppelt.' : '',
      was.length > 0 ? `Ich löse die Zahlung zuerst von: ${was.join('; ')}. Der Beleg gilt danach wieder als offen.` : '',
      voucher ? `Der Beleg ${voucher.number ?? voucher.name} über ${euro(voucher.openCents!)} gilt als bezahlt, ${euro(over)} sind zu viel.` : '',
      onlyBack ? `Die Zahlung ist schon richtig gebucht. Die Rückzahlung kommt jetzt auch auf ${passing}`
        : back ? `${voucher || first.state === 'partial' ? 'Der Mehrbetrag' : twice ? 'Die zweite Zahlung' : 'Die Zahlung'} und die Rückzahlung kommen auf ${passing}`
        : voucher ? 'Der Mehrbetrag bleibt am Umsatz offen. Ist er zurückgezahlt, sag es mir noch einmal. Behältst du ihn, buch ihn bitte selbst in Lexware, denn dann kann Umsatzsteuer anfallen.'
        : 'Die zweite Zahlung kommt auf Durchlaufende Posten. Die Rückzahlung sehe ich noch nicht. Steht sie auf dem Konto, sag es mir noch einmal, erst dann hebt sich beides auf.',
      feeCents > 0 ? `${euro(feeCents)} hat die Bank zusätzlich abgezogen, das sind Kontogebühren.` : '',
      !twice && !voucher && !onlyBack && was.length === 0 && first.state !== 'partial' ? 'Gibt es zu der Zahlung eine Rechnung, bleibt sie offen.' : '',
    ].filter(Boolean);
    this.#ask({ text: `Soll ich das so buchen? ${steps.join(' ')}`, items: [first, ...(back ? [back] : [])].map(describeLine), yes: 'So buchen' }, { kind: 'return', order: found });
  }

  /** Führt ein Angebot, einen Auftrag oder eine Rechnung weiter. */
  async #carryForward({ target, from, changes, ...which }: OrderOf<'invoiceFromQuote'> | OrderOf<'furtherDocument'>): Promise<void> {
    const { workbench } = this.#tools, { name, number } = which;
    // Am Lieferschein stehen keine Preise. Sie stehen an dem Beleg, aus dem er entstand.
    if (from === 'deliverynote') return this.#say({ text: 'Auf einem Lieferschein stehen keine Preise. Sag mir bitte, aus welchem Angebot oder Auftrag die Rechnung werden soll.' });
    await workbench.freshen();
    const all = workbench.sources(target), numbered = numberedIn(all, given({ number })), fits = from ? all.filter((q) => q.type === from) : all;
    const found = openFirst(numbered.length > 0 || number ? numbered : name ? fits.filter((q) => sameCustomer({ customer: q.name }, name)) : fits), [only] = found;
    if (!only) {
      const where = { invoice: 'kein offenes Angebot und keinen offenen Auftrag', orderconfirmation: 'kein offenes Angebot', deliverynote: 'weder ein Angebot noch einen Auftrag oder eine Rechnung' }[target];
      return this.#lack('none', { text: `${name || number ? `Zu „${number ?? name}“ finde ich` : 'Ich finde'} ${where}. Ein Entwurf zählt noch nicht. Den stelle ich dir fertig, sag zum Beispiel: Stell das Angebot${name ? ` an ${name}` : ''} fertig.` });
    }
    if (found.length > 1) return this.#lack('several', { text: `${found.every((q) => q.type === 'quotation') ? 'Welches Angebot' : 'Welchen Beleg'} meinst du? Nenn mir bitte die Nummer.`, items: cut(found.map((q) => `${q.name}: ${saleNames[q.type as Origin].the.replace(/^\S+ /, '')}${q.number ? ` ${q.number}` : ''}, ${euro(q.grossCents)}`)) });
    const { serviceDay, serviceUntil, terms, sessions }: Performed & { terms?: PaymentTerms; sessions?: number } = which.command === 'invoiceFromQuote' ? which : {};
    await this.#offerCarry(only, target, { ...(changes ? { changes } : {}), ...performed(serviceDay, serviceUntil), ...(terms ? { terms } : {}) }, '', changes?.change.some((c) => c.quantity !== undefined) ? undefined : sessions);
  }

  /** Mehrere Termine liegen nicht alle auf heute. Der Leistungstag ist auf einer Rechnung Pflicht, deshalb wird er dann erfragt und nicht angenommen. */
  async #offerCarry(only: Entry, target: Target, differs: Differs = {}, lead = '', sessions?: number): Promise<void> {
    const source = { id: only.id, type: only.type as Origin }, { number, customer, grossCents, lines, totals, said, vatfree } = await this.#tools.workbench.viewSource(source, target, differs), begin = lead ? `${lead}Soll ich daraus` : `Soll ich ${saleNames[source.type].from} ${number} an ${customer}`, accepts = source.type === 'quotation' ? ' Das Angebot gilt danach in Lexware als angenommen.' : '';
    if (target === 'invoice' && !lead && !differs.serviceDay && lines.some((l) => /^(?:[2-9]|\d{2,})(?:,\d+)? (?:Termin|Tag|Abend|Woche|Monat|Kurs)/i.test(l))) return this.#lack('missing', { text: `Für die Rechnung an ${customer} brauche ich noch: Wann war der erste Termin und wann der letzte? War alles an einem Tag, nenn mir nur den.`, items: cut(lines) });
    // Nennt der Nutzer drei Termine und im Angebot stehen fünf, darf kein Knopf für fünf dastehen, bevor das geklärt ist.
    const counted = lines.flatMap((l) => /^(\d+) (?:Termin|Tag|Abend)/i.exec(l)?.[1] ?? []).map(Number);
    if (sessions && counted.length > 0 && !counted.includes(sessions)) return this.#lack('missing', { text: `Du hast ${sessions === 1 ? 'einen Termin' : `${sessions} Termine`} genannt, ${saleNames[source.type].the} ${number} hat ${counted.join(' und ')}. Wie viele soll ich ${customer} berechnen?`, items: cut(lines) });
    const ask = {
      invoice: { text: `${begin} eine Rechnung über ${euro(grossCents)} machen? Sie ist danach erst ein Entwurf.${accepts}`, yes: 'Rechnung entwerfen' },
      orderconfirmation: { text: `${begin} eine Auftragsbestätigung über ${euro(grossCents)} machen? Sie ist danach gleich fertig, verschickt wird sie noch nicht.${accepts}`, yes: 'Auftrag bestätigen' },
      deliverynote: { text: `${begin} einen Lieferschein machen? Er ist danach gleich fertig, verschickt wird er noch nicht. Als Lieferdatum steht der heutige Tag darin, der ${german(this.#tools.today())}.${accepts}`, yes: 'Lieferschein schreiben' },
    }[target];
    const limit = target === 'invoice' ? this.#tools.workbench.limitNotice(grossCents) : undefined;
    const day = target === 'invoice' ? [...(limit ? [limit] : []), this.#performedText(differs), ...(differs.terms ? [termsText(differs.terms)] : [])] : [];
    this.#ask({ ...ask, items: [...cut(lines), ...totals, ...(vatfree && target !== 'deliverynote' ? [`Ohne Umsatzsteuer, denn ${this.#tools.workbench.smallBusiness ? 'du bist Kleinunternehmer' : 'deine Leistungen sind steuerfrei'}. Den Hinweis darauf setzt Lexware ein.`] : []), ...(said.length > 0 ? [`Anders als dort: ${said.join('; ')}`] : []), ...day], show: [{ kind: 'document', id: only.id, label: documentLabel(only) }] }, { kind: 'carryForward', source, target, grossCents, customer, /* Kommt das Ja erst morgen, gilt trotzdem der gezeigte Tag. */ differs: { ...differs, serviceDay: differs.serviceDay ?? this.#tools.today() } });
  }

  /** Sucht unter den eigenen Belegen den einen, den der Nutzer meint. Ist es keiner oder sind es mehrere, sagt er das und gibt nichts zurück. */
  async #findSales({ name, number, newest }: Which, { types, what, skip, which, draftsFirst = false }: { types: string[]; what: string; skip: string[]; which: string; draftsFirst?: boolean }): Promise<Entry | undefined> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const all = workbench.documentsLike((e) => types.includes(e.type) && !skip.includes(e.status));
    const fits = number ? all.filter((e) => !!e.number && containsName(e.number, number)) : name ? all.filter((e) => sameCustomer({ customer: e.name }, name)) : all;
    const drafts = fits.filter((e) => e.status === 'draft');
    const found = draftsFirst && drafts.length > 0 && !number ? drafts : fits;
    if (found.length === 1 || (found.length > 1 && newest)) return found[0];
    this.#say(found.length === 0 ? { text: `Dazu finde ich ${what}${number ? ` mit der Nummer ${number}` : name ? ` an „${name}“` : ''}. Nenn mir bitte den Kunden oder die Nummer.` } : { text: `${which} Nenn mir bitte die Nummer.`, items: cut(found.map((e) => documentLabel(e))) });
    return undefined;
  }

  async #markQuote({ as, ...which }: OrderOf<'markQuote'>): Promise<void> {
    const word = as === 'accepted' ? 'angenommen' : 'abgelehnt';
    const only = await this.#findSales(which, { types: ['quotation'], what: `kein Angebot, das noch nicht ${word} ist,`, skip: ['draft', 'voided', as], which: 'Welches Angebot meinst du?' });
    if (!only) return;
    const label = documentLabel(only);
    this.#ask({ text: `Soll ich an diesem Angebot eintragen, dass ${only.name || 'der Kunde'} es ${word} hat?`, items: [label], show: [{ kind: 'document', id: only.id, label }], yes: `Als ${word} eintragen` }, { kind: 'markQuote', quote: { id: only.id, number: only.number ?? '', customer: only.name, as } });
  }

  async #writeOff({ reason, ...which }: OrderOf<'writeOff'>): Promise<void> {
    const only = await this.#findSales(which, { types: ['invoice', 'salesinvoice'], what: 'keine offene Rechnung', skip: ['draft', 'unchecked', 'paid', 'paidoff', 'voided'], which: 'Welche Rechnung soll ich ausbuchen?' });
    if (!only) return;
    const label = documentLabel(only), openCents = only.openCents ?? 0, show: Viewable[] = [{ kind: 'document', id: only.id, label }];
    if (openCents <= 0) return this.#say({ text: `An der Rechnung ${label} ist nichts mehr offen.`, show });
    if (!reason) return this.#lack('missing', { text: 'Warum kommt das Geld nicht mehr, etwa wegen einer Insolvenz? Den Grund schreibe ich in Lexware dazu.' });
    this.#ask({
      text: `Soll ich ${openCents < only.grossCents ? 'den offenen Rest von' : 'die Forderung über'} ${euro(openCents)} ausbuchen? Lexware führt die Rechnung danach als bezahlt, mit dem Vermerk „uneinbringlich“.`,
      items: [label, `Grund: ${reason}`, ...this.#tools.workbench.paymentsFor(only.id).map((p) => `Achtung, dazu passt ein Umsatz auf dem Geschäftskonto: ${describeLine(p)}`)], show, yes: 'Forderung ausbuchen',
    }, { kind: 'writeOff', invoice: { id: only.id, label, openCents }, reason });
  }

  async #cancelInvoice({ reason, ...which }: OrderOf<'cancelInvoice'>): Promise<void> {
    const only = await this.#findSales(which, { types: ['invoice'], what: 'keine Rechnung', skip: ['voided'], which: 'Welche Rechnung soll ich stornieren?' });
    if (!only) return;
    const { invoice, no } = await this.#tools.workbench.viewInvoice(only.id), show: Viewable[] = [{ kind: 'document', id: only.id, label: documentLabel(only) }];
    if (no) return this.#say({ text: `Die Rechnung ${invoice.number} an ${invoice.customer} kann ich nicht stornieren. ${no}`, show });
    this.#ask({
      text: `Soll ich die Rechnung ${invoice.number} an ${invoice.customer} über ${euro(invoice.grossCents)} stornieren? Das lässt sich nicht zurücknehmen: Die Nummer bleibt vergeben, und Lexware schreibt die Buchungen fest. Danach kann ich sie dir als Entwurf neu anlegen.`,
      items: [...cut(invoice.lines), reason ? `Grund: ${reason}` : 'Grund: keiner angegeben. Soll einer in Lexware stehen, sag es noch einmal mit „weil …“.'], show, yes: 'Endgültig stornieren',
    }, { kind: 'cancel', invoice, reason });
  }

  async #creditInvoice({ cents: amounts = [], ...which }: OrderOf<'creditInvoice'>): Promise<void> {
    if (amounts.length > 1) return this.#lack('missing', { text: 'Du nennst mehrere Beträge. Wie viel soll ich gutschreiben?' });
    const only = await this.#findSales(which, { types: ['invoice'], what: 'keine Rechnung', skip: ['voided', 'draft'], which: 'Zu welcher Rechnung gehört die Gutschrift?' });
    if (!only) return;
    const { invoice, no } = await this.#tools.workbench.viewInvoice(only.id, amounts[0] ?? 'whole'), show: Viewable[] = [{ kind: 'document', id: only.id, label: documentLabel(only) }];
    if (no) return this.#say({ text: `Zur Rechnung ${invoice.number} an ${invoice.customer} lege ich das nicht an. ${no}`, show });
    const grossCents = amounts[0] ?? invoice.grossCents;
    this.#ask({
      text: `Soll ich ${invoice.customer} ${euro(grossCents)} von der Rechnung ${invoice.number} gutschreiben${grossCents === invoice.grossCents ? ', also den ganzen Betrag' : ''}? Ich lege die Gutschrift als Entwurf an.${invoice.openCents === 0 && invoice.receivedCents > 0 ? ' Die Rechnung ist schon bezahlt, das Geld musst du dem Kunden also zurückzahlen.' : ''}`,
      show, yes: 'Gutschrift entwerfen',
    }, { kind: 'followUp', invoice, follow: { kind: 'credit', grossCents } });
  }

  async #sendDocument({ types, what, letter, ...which }: OrderOf<'sendDocument'>): Promise<void> {
    if (letter) return this.#sendLetter(which);
    const only = await this.#findSales(which, {
      types, what,
      // Wer etwas verschicken will, meint meist das, was noch nicht draußen ist.
      skip: ['voided', 'rejected'], which: 'Was davon soll ich verschicken?', draftsFirst: true,
    });
    if (!only) return;
    const kind = kindOf[only.type]!;
    await this.#offerMail({ id: only.id, kind }, thisSale[kind], { kind: 'document', id: only.id, label: documentLabel(only) });
  }

  /** Die Entwürfe an einen Kunden, ohne Namen alle. Der jüngste zuerst. */
  async #draftsFor(customer: string): Promise<{ drafts: DraftItems[]; more: number }> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const found = workbench.documentsLike((e) => ['invoice', 'quotation'].includes(e.type) && e.status === 'draft' && (customer === '' || sameCustomer({ customer: e.name }, customer))), drafts: DraftItems[] = [];
    for (const e of found.slice(0, 5)) drafts.push(await workbench.draftItems({ id: e.id, kind: e.type === 'quotation' ? 'quotation' : 'invoice' }));
    return { drafts, more: found.length - drafts.length };
  }

  #askToChange(change: DraftChange, label = `Entwurf für ${change.customer}`): void {
    const { id, kind, customer, said, lines, beforeCents, grossCents } = change;
    this.#ask({
      text: `Soll ich den Entwurf ${kind === 'invoice' ? 'der Rechnung' : 'des Angebots'} an ${customer} so ändern? ${beforeCents === grossCents ? `Es bleibt bei ${euro(grossCents)}.` : `Aus ${euro(beforeCents)} werden ${euro(grossCents)}.`} Es bleibt ein Entwurf, verschickt wird nichts.`,
      items: [`Das ändert sich: ${said.join('; ')}`, ...cut(lines)], show: [{ kind: 'document', id, label }], yes: 'Entwurf ändern',
    }, { kind: 'changeDraft', change });
  }

  async #finishDraft({ types, ...which }: OrderOf<'finishDraft'>): Promise<void> {
    const { workbench } = this.#tools;
    const only = await this.#findSales(which, { types: types.length > 0 ? types : Object.keys(kindOf), what: 'keinen Entwurf', skip: finishedStates, which: 'Welchen Entwurf soll ich fertigstellen?' });
    if (only) this.#offerFinish(await workbench.viewDraft({ id: only.id, kind: kindOf[only.type]! }), []);
  }

  async #deleteDraft({ types, ...which }: OrderOf<'deleteDraft'>): Promise<void> {
    const only = await this.#findSales(which, { types, what: 'keinen Entwurf', skip: finishedStates, which: 'Welchen Entwurf soll ich löschen?' });
    if (!only) return;
    const draft = await this.#tools.workbench.viewDraft({ id: only.id, kind: kindOf[only.type]! }), { id, kind, customer, number, grossCents, lines } = draft;
    this.#ask({
      text: `Soll ich den Entwurf ${ofSale[kind]} ${number} an ${customer}${grossCents > 0 ? ` über ${euro(grossCents)}` : ''} löschen? Das lässt sich nicht zurücknehmen.${kind === 'invoice' ? ` In deinen Rechnungsnummern bleibt dann eine Lücke.` : ''}`,
      items: cut(lines), show: [{ kind: 'document', id, label: `Entwurf für ${customer}` }], yes: 'Endgültig löschen',
    }, { kind: 'deleteDraft', draft });
  }

  async #deleteReceipt({ name, number, cents: amounts = [] }: OrderOf<'deleteReceipt'>): Promise<void> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const fits = workbench.doubled().filter(({ drop }) => (!name || drop.names.some((n) => plain(n).includes(plain(name)))) && (!number || (!!drop.number && containsName(drop.number, number))) && (amounts.length === 0 || amounts.includes(drop.grossCents)));
    const [only] = fits;
    if (!only) return this.#lack('none', { text: `Ich finde keinen Beleg${name ? ` von „${name}“` : ''}, der sicher doppelt da ist, also mit gleichem Lieferanten, gleicher Nummer und gleichem Betrag, und an dem noch keine Zahlung hängt. Deshalb lösche ich nichts. Willst du ihn trotzdem weghaben, lösch ihn bitte selbst in Lexware.`, page: 'receipts' });
    if (fits.length > 1) return this.#lack('several', { text: 'Mehrere Belege sind doppelt da. Welchen meinst du? Nenn mir bitte die Belegnummer.', items: cut(fits.map(({ drop }) => receiptLine(drop))) });
    const doubled = await workbench.viewDoubled(only), { drop, keep, no } = doubled, show: Viewable[] = [{ kind: 'document', id: drop.id, label: 'Der doppelte' }, { kind: 'document', id: keep.id, label: 'Der andere, er bleibt' }];
    if (no) return this.#say({ text: `Den doppelten Beleg lösche ich nicht: ${receiptLine(drop)}. ${no}`, show });
    this.#ask({
      text: 'Diesen Beleg gibt es zweimal. Soll ich einen davon löschen? Das lässt sich nicht zurücknehmen. Vergleich vorher bitte beide.',
      items: [`Gelöscht wird, ${stateWord(drop.status)}: ${receiptLine(drop)}`, `Es bleibt, ${stateWord(keep.status)}: ${receiptLine(keep)}`], show, yes: 'Doppelten löschen',
    }, { kind: 'deleteReceipt', doubled });
  }

  #offerFinish(draft: DraftView, despite: Lack[]): void {
    const { id, kind, customer, grossCents, lines, totals } = draft;
    this.#ask({
      text: despite.length > 0 ? `${despite.map((l) => lackWords[l]).join(' ')} Soll ich ${thisSale[kind]} an ${customer} trotzdem fertigstellen?`
        : `Soll ich ${thisSale[kind]} an ${customer}${grossCents > 0 ? ` über ${euro(grossCents)}` : ''} fertigstellen? Danach ist es kein Entwurf mehr und lässt sich nicht mehr einfach ändern. Verschickt wird dabei nichts.`,
      items: [...cut(lines), ...totals], show: [{ kind: 'document', id, label: `Entwurf für ${customer}` }], yes: despite.length > 0 ? 'Trotzdem fertigstellen' : 'Fertigstellen',
    }, { kind: 'finish', draft, despite });
  }

  /** Zeigt die E-Mail, wie Lexware sie verschicken würde, und fragt. */
  async #offerMail(order: MailOrder, what: string, view?: Viewable, notes: string[] = [], /** Beim Mahnschreiben die Rechnung. */ invoice?: string): Promise<void> {
    const { mail, before } = await this.#tools.workbench.previewMail(order), show = view ? { show: [view] } : {};
    if (mail.to.length === 0) return this.#say({ text: `Bei ${mail.customer} steht in Lexware keine E-Mail-Adresse. Sag sie mir, etwa so: Die E-Mail-Adresse von ${mail.customer} ist name@example.com. Danach sag noch einmal, dass ich ${what} verschicken soll.`, ...show });
    this.#ask({
      text: [`Soll ich ${what} an ${mail.customer}${mail.grossCents > 0 ? ` über ${euro(mail.grossCents)}` : ''} jetzt per E-Mail verschicken?`, mail.draft && 'Das ist noch ein Entwurf. Lexware schließt ihn mit dem Verschicken ab, danach lässt er sich nicht mehr einfach ändern.', before].filter(Boolean).join(' '),
      items: [...notes, `An: ${mail.to.join(', ')}`, `Betreff: ${mail.subject}`, `Text: ${mail.text}`, `Anhang: ${mail.attachments.join(', ')}`, ...(mail.customerLink ? ['Dazu ein Link, unter dem der Kunde den Beleg online sieht.'] : [])], known: [`Betreff: ${mail.subject}`, 'Den Text der E-Mail sieht nur der Nutzer.'], ...show, yes: 'Jetzt verschicken',
    }, { kind: 'mail', mail, ...(invoice ? { invoice } : {}) });
  }

  /** Mehrere Regeln aus einem Satz: Er zeigt alle, und ein Ja gilt für alle. */
  #askToKeepAll(wanted: { rule: Rule; replaces?: string }[]): void {
    const { workbench } = this.#tools, known: string[] = [], rules: { rule: Rule; replaces?: number }[] = [], items: string[] = [];
    for (const { rule, replaces: old } of wanted) {
      const before = old === undefined ? undefined : workbench.rules().find((r) => plain(r.text) === plain(old));
      if (old !== undefined && !before) return this.#lack('none', { text: `Die Regel „${old}“ finde ich nicht. Alle Regeln siehst du auf der Seite Regeln.`, page: 'rules' });
      const { meaning, notes, sameAs, trusts } = workbench.draftRule(rule, before?.id), replaces = trusts ?? before?.id;
      if (sameAs !== undefined) { known.push(`Gibt es schon: ${meaning}`); continue; }
      rules.push({ rule, ...(replaces === undefined ? {} : { replaces }) });
      items.push(`${meaning}${before ? ` Sie ersetzt „${before.text.replace(/\.$/, '')}“.` : ''}`, ...notes);
    }
    if (rules.length === 0) return this.#say({ text: 'Diese Regeln gibt es alle schon.', items: known, page: 'rules' });
    const also = this.#alsoOpen(rules.map((r) => r.rule)).trim();
    this.#ask({ text: rules.length === 1 ? 'So verstehe ich deine neue Regel:' : `So verstehe ich deine ${rules.length} Regeln:`, items: [...items, ...known, ...(also ? [also] : [])], yes: rules.length === 1 ? 'Regel speichern' : `${allOf(rules.length)} speichern`, ...(rules.some(({ rule }) => rule.type === 'book' && !rule.autonomous) ? { yesAlso: rules.length === 1 ? 'Ohne Rückfrage buchen' : 'Alle ohne Rückfrage buchen' } : {}) }, { kind: 'rules', rules });
  }

  #openFor(rules: Rule[]): string[] { return this.#tools.workbench.stage === 'read' ? [] : this.#tools.workbench.openFor(rules); }
  /** Das Ja zur Regel gilt auch für die Belege, die schon liegen. Deshalb steht das in der Frage. */
  #alsoOpen(rules: Rule[]): string {
    const { length } = this.#openFor(rules);
    return length === 0 ? '' : ` Nach dem Ja wende ich ${rules.length === 1 ? 'sie' : 'die Regeln'} gleich auf ${oneOrMany(length, 'den offenen Beleg', 'offene Belege')} an.`;
  }

  /** Das zählt der Code auf, damit kein Beleg fehlt. */
  #warnOfOlder(rules: Rule[]): void {
    const older = this.#tools.workbench.bookedBefore(rules);
    if (older.length === 0) return;
    this.#say({
      text: `${oneOrMany(older.length, 'Einen Beleg', 'Belege')} aus der Zeit davor habe ich schon gebucht. ${older.length === 1 ? 'Steht er' : 'Stehen sie'} auch woanders in den Büchern, etwa bei deiner Steuerkanzlei, ${older.length === 1 ? 'zählt er' : 'zählen sie'} doppelt. Klär das bitte dort.`,
      items: older.map((r) => [r.supplier, r.number && `Nr. ${r.number}`, german(r.date!), r.foreign ?? (r.grossCents === undefined ? undefined : euro(r.grossCents))].filter(Boolean).join(', ')),
    });
  }

  /** Was schon als Rückfrage liegt, prüft er gleich nach der neuen Regel. Gebucht wird dabei nur, was sie ohne Rückfrage erlaubt, den Rest legt er gesammelt vor. */
  #applyRules(rules: Rule[]): void {
    const receipts = this.#openFor(rules);
    if (receipts.length > 0) this.#begin({ job: 'bookReceipts', receipts }, `Ich wende ${rules.length === 1 ? 'sie' : 'die Regeln'} auf ${oneOrMany(receipts.length, 'den offenen Beleg', 'offene Belege')} an.`);
  }

  #askToKeep({ rule, replaces: old, more = [] }: OrderOf<'newRule'>): void {
    if (more.length > 0) return this.#askToKeepAll([{ rule, ...(old === undefined ? {} : { replaces: old }) }, ...more]);
    const { workbench } = this.#tools, before = old === undefined ? undefined : workbench.rules().find((r) => plain(r.text) === plain(old));
    if (old !== undefined && !before) return this.#lack('none', { text: `Die Regel „${old}“ finde ich nicht. Alle Regeln siehst du auf der Seite Regeln.`, page: 'rules' });
    const { draft, meaning, notes, sameAs, trusts } = workbench.draftRule(rule, before?.id), replaces = trusts ?? before?.id;
    if (sameAs !== undefined) return this.#say({ text: `Diese Regel gibt es schon: ${meaning}`, page: 'rules' });
    const alone = rule.type === 'book' && rule.autonomous;
    this.#ask({
      text: `${trusts === undefined ? `So verstehe ich deine Regel: ${meaning}${before ? ` Sie ersetzt „${before.text.replace(/\.$/, '')}“.` : ''}` : `Diese Regel gibt es schon, bisher frage ich vor jeder Buchung. Künftig so: ${meaning}`}${this.#alsoOpen([rule])}`,
      yes: alone ? 'Ohne Rückfrage buchen' : before ? 'Regel ersetzen' : 'Regel speichern', ...(rule.type === 'book' && !alone ? { yesAlso: 'Ohne Rückfrage buchen' } : {}), ...(notes.length > 0 ? { items: notes } : {}),
    }, { kind: 'rule', draft, meaning, rule, ...(replaces === undefined ? {} : { replaces }) });
  }

  async #fixRule({ name, category }: OrderOf<'fixRule'>): Promise<void> {
    const { workbench } = this.#tools;
    const found = workbench.bookRules(name, this.#explained);
    const [only] = found;
    if (!only) return this.#lack('none', { text: name ? `Zu „${name}“ finde ich keine Regel, die etwas bucht.` : 'Welche Regel meinst du? Nenn mir bitte den Lieferanten.', page: 'rules' });
    if (found.length > 1) return this.#lack('several', { text: 'Dazu gibt es mehrere Regeln. Ändere die richtige bitte bei den Regeln.', items: cut(found.map((r) => r.text)), page: 'rules' });
    const fix = await workbench.planRuleFix(only.id, category);
    const booked = fix.booked.length === 0 ? ['Gebucht habe ich danach noch nichts.'] : [`Danach gebucht: ${oneOrMany(fix.booked.length, 'eine Buchung', 'Buchungen')}`, ...cut(fix.booked)];
    if (!fix.fixed) return this.#say({ text: `Die Regel „${fix.text}“ bucht schon auf ${category}. Was ist daran falsch?`, items: booked, page: 'rules' });
    this.#ask({ text: `Soll ich die Regel „${fix.text}“ ändern in „${fix.fixed.text}“?${fix.booked.length > 0 ? ' Danach lege ich dir jede Buchung, die nicht mehr passt, als Rückfrage vor.' : ''}`, items: [fix.meaning!, ...booked], yes: 'Regel ändern' }, { kind: 'fixRule', fix });
  }

  #remember(note: string): void {
    if (!note) return this.#lack('missing', { text: 'Was soll ich mir merken? Sag es bitte in einem Satz.' });
    if (this.notes().some((n) => plain(n.text) === plain(note))) return this.#say({ text: 'Das steht schon auf meinem Merkzettel.', page: 'notes' });
    this.#ask({ text: 'Soll ich mir das merken?', items: [note], yes: 'Merken' }, { kind: 'note', text: note });
  }

  #recall(name?: string): void {
    const all = this.notes().map((n) => n.text);
    const items = name ? all.filter((n) => plain(n).includes(plain(name))) : all;
    if (items.length === 0) return this.#say({ text: name ? `Zu „${name}“ habe ich mir nichts gemerkt.` : 'Auf meinem Merkzettel steht noch nichts. Sag zum Beispiel: „Merk dir: …“' });
    this.#say({ text: 'Das habe ich mir gemerkt:', items: cut(items), page: 'notes' });
  }

  /** Vollständig, denn hier sieht der Nutzer nach, ob er allem zustimmt. */
  #recallWork({ days, alone }: OrderOf<'recallWork'>): void {
    const { workbench, today } = this.#tools;
    const { from, to } = days ?? { from: shiftDay(today(), -6), to: today() };
    const rows = workbench.log().filter((e) => { const day = dayOf(e.at); return day >= from && day <= to && (!alone || e.by !== 'user'); });
    const when = from === to ? `Am ${german(from)}` : `Vom ${german(from)} bis ${german(to)}`;
    const how = alone ? 'allein ' : '', what = rows.every((e) => e.receipt) ? oneOrMany(rows.length, 'einen Beleg geändert', 'Belege geändert') : `${oneOrMany(rows.length, 'eine Sache', 'Sachen')} erledigt`;
    if (rows.length === 0) return this.#say({ text: `${when} habe ich ${alone ? 'allein ' : ''}nichts geändert.`, page: 'log' });
    const lines = (change: (e: LogRow) => string) => rows.map((e) => `${german(dayOf(e.at))}, ${e.subject}: ${change(e)}${unfinished[e.outcome]}. ${{ rule: 'Nach deiner Regel, ohne Rückfrage.', match: 'Zugeordnet, weil alles eindeutig passte.', user: e.reason }[e.by]}`);
    this.#say({ text: `${when} habe ich ${how}${what}:`, items: lines((e) => e.change), known: lines((e) => e.told ?? e.change), page: 'log' });
  }

  #explain({ name, number }: OrderOf<'explainBooking'>): void {
    const all = this.#tools.workbench.bookings();
    const numbered = all.filter((e) => { const own = / Nr\. ([^,]+)/.exec(e.subject)?.[1] ?? ''; return number !== undefined && own.length >= 3 && (containsName(number, own) || (number.length >= 3 && containsName(own, number))); });
    if (numbered.length === 0 && !name && !number) return this.#lack('missing', { text: 'Welchen Beleg meinst du? Nenn mir bitte den Lieferanten oder die Belegnummer.', page: 'log' });
    const found = numbered.length > 0 || !name ? numbered : bestNamed(all, name);
    const [latest] = found;
    if (!latest) return this.#lack('none', { text: `Zu „${number ?? name}“ steht keine Buchung in meinem Logbuch. Dann war es nicht ich, sondern du oder Lexware selbst.`, page: 'log' });
    this.#explained = latest.rules ?? [];
    const others = new Set(found.map((e) => e.subject)).size - 1;
    this.#say({
      text: { rule: 'Das habe ich nach deiner Regel gebucht:', match: 'Das habe ich zugeordnet, weil alles eindeutig passte:', user: 'Das hast du mir bestätigt:' }[latest.by],
      ...forBoth((told) => [
        `${latest.subject}: ${told ? latest.told ?? latest.change : latest.change}, am ${german(dayOf(latest.at))}`,
        ...(latest.rules ?? []).map((rule) => `Deine Regel, wie sie damals galt: „${rule}“`), latest.reason,
        ...(others > 0 ? [`Das ist die neueste Buchung dazu. ${oneOrMany(others, 'Eine weitere steht', 'weitere stehen')} im Logbuch, nenn mir dafür die Belegnummer.`] : []),
      ]), page: 'log',
    });
  }

  async #sales({ said: text, wish }: OrderOf<'draftSales'>): Promise<void> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const preview = await workbench.proposeSales(wish, text);
    // Sonst hat der Kunde leicht zwei gültige Angebote über dasselbe.
    const other = preview.kind === 'quotation' ? workbench.documentsLike((e) => e.type === 'quotation' && ['draft', 'open'].includes(e.status) && bothWays(e.name).some((n) => plain(n) === plain(preview.customer))).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0] : undefined;
    const already = other ? ` Es gibt schon ${other.status === 'draft' ? 'einen Entwurf' : 'ein offenes Angebot'} an diesen Kunden: ${[other.number, other.date && `vom ${german(other.date)}`, `über ${euro(other.grossCents)}`].filter(Boolean).join(' ')}.` : '';
    const limit = preview.kind === 'invoice' ? workbench.limitNotice(preview.grossCents) : undefined;
    this.#ask({ ...(limit ? { items: [limit] } : {}), text: `Soll ich ${preview.kind === 'invoice' ? 'diese Rechnung' : 'dieses Angebot'} an ${preview.customer} entwerfen?${already}${preview.taxFrom ? ` ${preview.taxFrom.percent} % Umsatzsteuer habe ich aus der Rechnung ${preview.taxFrom.number} übernommen.` : ''} Prüfen und ändern kannst du den Entwurf in Lexware, verschicken kann ich ihn danach für dich.`, sales: preview, yes: 'Entwurf anlegen' }, { kind: 'sales', text, preview, wish });
  }

  async #carryOut(task: ChatTask): Promise<void> {
    await this.#carryOutNow(task);
    if (task.kind === 'question' || task.kind === 'usual') this.#tip();
  }

  async #carryOutNow(task: ChatTask): Promise<void> {
    const { workbench } = this.#tools;
    switch (task.kind) {
      case 'job': {
        const start = (order: NewJob) => this.#start(order, announce[order.job as keyof typeof announce] ?? 'Ich fange an.');
        if (!task.first) return void start(task.order);
        const both = start(task.first).then((ok) => (ok ? start(task.order) : false)).catch((error: unknown) => this.#failed(error));
        this.#watched?.running.push(both);
        return;
      }
      case 'remind':
        await workbench.remind(task.plan.invoiceId, task.plan);
        return this.#say({ text: `${task.plan.title} an ${task.plan.customer}: liegt als Entwurf in Lexware. Verschickt ist noch nichts. Wenn ich das tun soll, sag einfach: Verschick die ${task.plan.title} zu ${task.plan.number}.`, page: 'log' });
      case 'split':
        await workbench.splitPrivate(task.transaction, task.partCents, task.shownCents);
        return this.#say({ text: `${euro(task.partCents)} sind als privat gebucht. Was vom Umsatz noch offen ist, siehst du bei den Umsätzen.`, page: 'transactions' });
      case 'loan':
        await workbench.splitLoan(task.transaction, task.interestCents, task.shownCents);
        return this.#say({ text: `Die Rate ist gebucht: ${euro(task.interestCents)} Zinsen und ${euro(task.shownCents - task.interestCents)} Tilgung.`, page: 'transactions' });
      case 'linkPayment':
        await workbench.linkPayment(task.transaction, task.vouchers, task.plan);
        return this.#say({ text: task.plan.overCents ? `${task.vouchers.length === 1 ? 'Der Beleg ist' : `${allOf(task.vouchers.length)} Belege sind`} bezahlt. An der Zahlung sind noch ${euro(task.plan.overCents)} offen. Hast du dafür einen Beleg, schick ihn mir. War es privat, sag es mir.` : task.plan.leftCents > 0 ? `Die Zahlung ist zugeordnet. Am Beleg sind noch ${euro(task.plan.leftCents)} offen.` : task.vouchers.length > 1 ? `Die Zahlung ist zugeordnet, ${allOf(task.vouchers.length).toLowerCase()} Belege sind bezahlt.` : `Die Zahlung ist zugeordnet, der Beleg ist bezahlt.${task.plan.discountCents > 0 ? ` ${euro(task.plan.discountCents)} sind als Skonto gebucht.` : ''}`, page: 'transactions' });
      case 'release':
        await workbench.release(task.transaction, task.was);
        return this.#say({ text: 'Die Zuordnung ist gelöst, die Zahlung ist wieder offen. Von allein ordne ich sie nicht noch einmal zu.', page: 'transactions' });
      case 'hide': {
        const { done, problem } = await workbench.hideTransactions(task.rows), all = task.rows.length;
        if (problem) return this.#say({ text: done === 0 ? problem : `Ich habe ${done} von ${all} ausgeblendet und dann aufgehört. ${problem}`, state: 'failed', page: 'transactions' });
        return this.#say({ text: `${oneOrMany(all, 'Der Umsatz ist', 'Umsätze sind')} ausgeblendet. Zurückholen kannst du so etwas mit: Blende den Umsatz von ${task.rows[0]!.hide.name} wieder ein.`, page: 'transactions' });
      }
      case 'contact': {
        await workbench.saveContact(task.edit);
        return this.#say({ text: task.edit.id ? `Bei ${task.edit.name} ist das jetzt geändert.` : `${task.edit.name} ist angelegt.`, page: 'log' });
      }
      case 'archive': {
        const { contacts, back } = task, { done, problem } = await workbench.archiveContacts(contacts, back), all = contacts.length;
        if (problem) return this.#say({ text: done === 0 ? problem : `Ich habe ${done} von ${all} archiviert und dann aufgehört. ${problem}`, state: 'failed', page: 'log' });
        return this.#say({ text: back ? `${contacts[0]!.name} ist wieder in deiner Kontaktliste.` : `${oneOrMany(all, 'Der Kontakt liegt', 'Kontakte liegen')} im Archiv. Zurückholen kannst du einen so: Hol den Kontakt ${contacts[0]!.number} aus dem Archiv.`, page: 'log' });
      }
      case 'showAgain':
        await workbench.showAgain(task.transaction);
        return this.#say({ text: 'Der Umsatz ist wieder da.', page: 'transactions' });
      case 'confirmPayments': {
        const { payments } = task, problems: string[] = [];
        let done = 0;
        for (const { id, shown, label } of payments) {
          try { await workbench.confirmTransaction(id, shown); done++; } catch (error) {
            if (!(error instanceof Refused)) {
              if (done > 0) this.#say({ text: `${done} von ${payments.length} Zahlungen ${done === 1 ? 'ist' : 'sind'} schon zugeordnet, die übrigen noch nicht.`, page: 'transactions' });
              throw error;
            }
            problems.push(`${label}: ${error.message}`);
            // Hat sich nur diese eine erledigt oder geändert, gilt das Ja für die übrigen weiter.
            if (!['settled', 'changed'].includes(error.code)) break;
          }
        }
        if (problems.length === 0) return this.#say({ text: done === 1 ? 'Die Zahlung ist zugeordnet.' : `${allOf(done)} Zahlungen sind zugeordnet.`, page: 'transactions' });
        return this.#say({ text: `${done} von ${oneOrMany(payments.length, 'einer Zahlung', 'Zahlungen')} zugeordnet. Hier ging es nicht:`, items: problems, state: 'failed', page: 'transactions' });
      }
      case 'together': {
        const { done, problem } = await workbench.bookTogether(task.transactions, task.as === 'tax' ? taxes[task.tax!].category : accountFor[task.as], task.transactions.length === 1 ? 'Du hast Ja gesagt.' : undefined);
        const all = task.transactions.length;
        if (problem) return this.#say({ text: done === 0 ? problem : `Ich habe ${done} von ${all} gebucht und dann aufgehört. ${problem}`, state: 'failed', page: 'transactions' });
        const paid = workbench.transactions().filter((r) => task.transactions.includes(r.id)), [payee] = paid;
        // Regeln gelten nur für Abbuchungen.
        const always = task.as === 'private' && payee && paid.every((r) => r.name === payee.name && r.cents < 0) ? ` Soll das künftig ohne Frage gehen, sag: ${payee.name} ist immer privat.` : '';
        return this.#say({ text: `${oneOrMany(all, `${kindsOf(paid)[0] === 'Eingang' ? 'Der' : 'Die'} ${kindsOf(paid)[0]} ist`, `${kindsOf(paid)[1]} sind`)} als ${task.as === 'fees' ? 'Kontogebühren' : task.tax ? taxes[task.tax].name : 'privat'} gebucht.${always}`, page: 'transactions' });
      }
      case 'return':
        await workbench.bookReturn(task.order);
        return this.#say({ text: task.order.plan.back ? 'Zahlung und Rückzahlung sind gebucht.' : 'Die Zahlung ist gebucht. Sag mir Bescheid, wenn die Rückzahlung auf dem Konto steht.', page: 'transactions' });
      case 'complaint':
        await workbench.sendComplaint(task.complaint);
        return this.#say({ text: `Die Reklamation an ${task.complaint.supplier} ist verschickt. Kommt die neue Rechnung, lade sie bitte in Lexware selbst hoch. Dort ersetzt sie die alte.`, page: 'log' });
      case 'changeSeries': {
        const { series, next } = task;
        await workbench.changeSeries(series, next);
        return this.#say({ text: next ? `Die Serie für ${series.customer} läuft weiter. Die nächste Rechnung kommt am ${german(next)}.` : `Die Serie für ${series.customer} ist angehalten.`, page: 'log' });
      }
      case 'series': {
        const { plan, withoutEInvoice = false } = task, missing = await workbench.createSeries(plan, withoutEInvoice);
        if (missing) return this.#ask({ text: 'Lexware fehlen noch Angaben für eine E-Rechnung. Gespeichert ist noch nichts. Du kannst sie in Lexware ergänzen und es mir dann noch einmal sagen, oder ich lege die Serie jetzt ohne E-Rechnung an. Soll ich das?', items: missing, yes: 'Ohne E-Rechnung anlegen' }, { kind: 'series', plan, withoutEInvoice: true });
        return this.#say({ text: `Die Serie läuft. Am ${german(plan.first)} legt Lexware die erste Rechnung als Entwurf an. Verschickt wird keine von allein, sag dann: Verschick die Rechnung an ${plan.customer}. Soll sie aufhören, sag mir einfach Bescheid.`, page: 'log' });
      }
      case 'projectInvoice': {
        const { plan } = task;
        await workbench.createProjectInvoice(plan);
        this.#say({ text: 'claimCents' in plan ? `Die Schlussrechnung liegt als Entwurf in Lexware. Schau dort noch auf das Lieferdatum, ich habe das heutige stehen lassen. Zum Verschicken sag: Verschick die Rechnung an ${plan.project.customer}.` : `Die Abschlagsrechnung liegt als Entwurf in Lexware. Zum Verschicken sag: Verschick die Abschlagsrechnung an ${plan.contact.name}.`, page: 'log' });
        // Solange das Geld noch nicht da ist, kann er die Steuer daraus zurücklegen.
        if (!('claimCents' in plan) && plan.tax.type !== 'vatfree') this.#hint('tipp:schlussrechnung', 'schlussrechnung', 'Noch ein Tipp dazu: Die Umsatzsteuer aus einem Abschlag wird schon fällig, wenn dein Kunde ihn bezahlt, auch wenn du mit der Arbeit noch nicht fertig bist. Leg sie am besten gleich zurück. Im Zweifel frag deinen Steuerberater.', true);
        return;
      }
      case 'cash': {
        await workbench.enterCash(task.entry);
        return this.#say({ text: `${task.label}: steht im Kassenbuch.`, page: 'log' });
      }
      case 'markQuote': {
        const { number, customer, as } = task.quote;
        await workbench.markQuote(task.quote);
        return this.#say({ text: as === 'accepted' ? `Das Angebot ${number} an ${customer} steht jetzt auf angenommen. Sag Bescheid, wenn daraus eine Auftragsbestätigung oder Rechnung werden soll.` : `Das Angebot ${number} an ${customer} steht jetzt auf abgelehnt.`, page: 'log' });
      }
      case 'writeOff':
        await workbench.writeOff(task.invoice.id, task.invoice.openCents, task.reason);
        return this.#say({ text: `${task.invoice.label}: Die ${euro(task.invoice.openCents)} sind ausgebucht. Zahlt der Kunde doch noch, sag mir Bescheid.`, page: 'log' });
      case 'cancelCash':
        await workbench.cancelCash(task.line, task.why);
        return this.#say({ text: `Der Eintrag vom ${german(task.line.date)} über ${euro(task.line.cents)} ist im Kassenbuch storniert.`, page: 'log' });
      case 'undoPrivate':
        await workbench.undoPrivate(task.payment);
        return this.#say({ text: `${task.label}: Die private Zahlung ist zurückgenommen, der Beleg ist wieder offen.`, page: 'log' });
      case 'paidPrivately': {
        const done: string[] = [];
        try {
          for (const { id, label, cents, date } of task.vouchers) { await workbench.payPrivately(id, cents, date); done.push(label); }
        } catch (error) {
          if (done.length > 0) this.#say({ text: 'Bis hierhin sind sie als privat bezahlt erfasst:', items: done, page: 'log' });
          throw error;
        }
        return this.#say(done.length === 1 ? { text: `${done[0]}: als privat bezahlt erfasst.`, page: 'log' } : { text: `Als privat bezahlt erfasst sind ${done.length} Belege.`, items: done, page: 'log' });
      }
      case 'takings': {
        await workbench.bookTakings(task.plan);
        if (isCorrected(task.plan)) return this.#say({ text: `Die ${takingsName(task.plan.takings)} sind berichtigt.`, page: 'log' });
        const { vouchers, takings } = task.plan, card = vouchers.find((v) => v.side === 'card'), tips = takings.cash.tips + takings.card.tips;
        this.#say({
          text: `Die ${takingsName(takings)} sind gebucht. ${takings.pooled ? 'Häng die Abrechnung bitte in Lexware' : 'Hast du dazu einen Kassenbericht oder eine Quittung, häng sie bitte in Lexware'} an ${vouchers.length === 1 ? `den Beleg ${vouchers[0]!.number}` : 'beide Belege'}.${card ? ` ${takings.pooled ? 'Ist' : 'Kommt'} das Geld von ${card.name}${takings.pooled ? ' da' : ''}, sag: Ordne die Auszahlung zu.` : ''}`,
          page: 'log',
        });
        if (vouchers.some((v) => v.side === 'cash') && !takings.pooled) this.#hint('tipp:kasse_sicherheit', 'kasse_sicherheit', 'Noch etwas zu deiner Kasse: Ist sie elektronisch, auch auf dem Tablet, braucht sie eine zertifizierte technische Sicherheitseinrichtung, und das Finanzamt muss von ihr wissen. Frag bitte deinen Steuerberater, ob bei dir beides erledigt ist.');
        // Bleibt die Auszahlung liegen, stimmt morgen der Kassenbestand nicht.
        if (tips > 0) await this.#cash({ command: 'cashEntry', move: 'tips', cents: [tips], on: takings.date, said: '' });
        return;
      }
      case 'own': {
        const { own, number } = task.plan, id = await workbench.bookOwn(task.plan);
        if (own.meals) {
          try { await workbench.payPrivately(id, own.cents, own.date); } catch (error) {
            this.#say({ text: `Der Eigenbeleg ${number} ist gebucht. Als privat bezahlt konnte ich ihn noch nicht eintragen. Sag mir dafür bitte: ${number} habe ich privat bezahlt.`, page: 'log' });
            throw error;
          }
          return this.#say({ text: `Die Verpflegungspauschale ist gebucht: ${euro(own.cents)}. Der Eigenbeleg hängt daran.`, page: 'log' });
        }
        return this.#say({ text: `Der Eigenbeleg ${number} ist gebucht und hängt als PDF daran. Wie hast du bezahlt: aus der Kasse, vom Geschäftskonto oder aus eigener Tasche?`, page: 'log' });
      }
      case 'taxReceipt': {
        const done: string[] = [], { company } = workbench.taxes();
        let left = false;
        try {
          for (const plan of task.plans) {
            const { name, rate } = plan, id = await workbench.bookTaxReceipt(plan), today = this.#tools.today();
            done.push(`${name}, ${euro(rate.cents)}, fällig am ${german(rate.day)}`);
            // Bei einer GmbH ist privates Geld eine Einlage oder ein Darlehen. Das entscheidet der Steuerberater.
            if (rate.paid && !company) await workbench.payPrivately(id, rate.cents, rate.day < today ? rate.day : today);
            if (rate.paid && !company) done.push(`${done.pop()}, als privat bezahlt erfasst`);
            left ||= !!rate.paid && company;
          }
        } catch (error) {
          if (done.length > 0) this.#say({ text: 'Bis hierhin sind die Belege angelegt:', items: done, page: 'log' });
          throw error;
        }
        const debited = task.plans.some((p) => p.debited);
        return this.#say({ text: `${done.length === 1 ? 'Der Beleg ist' : `Die ${done.length} Belege sind`} angelegt, mit deinem Bescheid daran.${left ? ' Das Geld kam nicht vom Geschäftskonto. Wie das bei einer Gesellschaft gebucht wird, klär bitte mit deinem Steuerberater.' : ''}${debited ? ' Sag „Ordne die Zahlungen zu“, dann verknüpfe ich die Abbuchung damit.' : ''}`, items: done, page: 'log' });
      }
      case 'trip': {
        const { trip } = task.plan;
        try { await workbench.bookTrip(task.plan); } catch (error) {
          this.#failed(error);
          // Der Plan sagt jetzt, was noch fehlt. Lässt er sich nicht machen, meldet das der Aufrufer.
          return this.#offerTrip(trip);
        }
        return this.#say({ text: `Die Fahrt ist gebucht: ${euro(tripCents(trip))} als Ausgabe${trip.deposit ? ' und als Privateinlage' : ''}. Der Eigenbeleg hängt daran.`, page: 'log' });
      }
      case 'payout':
        await workbench.bookPayout(task.plan, task.tax);
        return this.#say({ text: `Die Auszahlung ist zugeordnet, ${task.plan.entries.length === 1 ? 'der Beleg ist' : 'die Belege sind'} bezahlt.`, page: 'transactions' });
      case 'transit': {
        const { done, problem } = await workbench.bookTransits(task.transfers, task.enter), all = task.transfers.length;
        if (problem) return this.#say({ text: done === 0 ? problem : `Ich habe ${done} von ${all} Umbuchungen gebucht und dann aufgehört. ${problem}`, state: 'failed', page: 'transactions' });
        return this.#say({ text: `${oneOrMany(all, 'Die Umbuchung ist', 'Umbuchungen sind')} gebucht${task.enter ? ' und steht auch in der Kasse' : ''}.${task.lost ? ` Offen sind noch ${euro(task.lost)}, die auf der Bank fehlen. Soll ich dich daran erinnern, sag mir, wann.` : ''}`, page: 'transactions' });
      }
      case 'question': {
        await workbench.answer(task.id, { answer: 'book', meal: task.meal }, task.category === undefined && !task.parts ? undefined : { category: task.category, parts: task.parts, model: task.model });
        const left = workbench.questions().length;
        const asset = task.asset ? ` ${toDepreciate}` : '';
        return this.#say({ text: `Gebucht: ${task.label}, als ${task.as}.${asset} ${left === 0 ? 'Das war die letzte Rückfrage.' : this.#stillOpen()}`, page: 'log' });
      }
      case 'usual': {
        const problems: string[] = [];
        let done = 0, asset = false;
        for (const { id, as } of task.rows) {
          const row = workbench.questions().find((q) => q.id === id);
          if (!row) continue;
          // Seit der Frage kann eine Regel dazugekommen sein. Gebucht wird nur, was der Nutzer sah.
          if (!row.asUsual || usualAs(row) !== as) { problems.push(`${row.supplier}: Hier hat sich inzwischen etwas geändert.`); continue; }
          try { await workbench.answer(id, { answer: 'book' }); done++; asset ||= (row.proposal ?? []).some(needsAsset); } catch (error) {
            if (error instanceof Stopped || (error instanceof Refused && error.code === 'halted')) {
              if (done > 0) this.#say({ text: `${oneOrMany(done, 'Ein Beleg ist', 'Belege sind')} schon gebucht, die übrigen noch nicht.`, page: 'log' });
              throw error;
            }
            problems.push(`${row.supplier}: ${explain(error)}`);
          }
        }
        const left = workbench.questions().length;
        this.#say({ text: `${done === 0 ? 'Davon ist nichts gebucht.' : `${oneOrMany(done, 'Ein Beleg ist', 'Belege sind')} gebucht.`} ${left === 0 ? 'Es ist keine Rückfrage mehr offen.' : this.#stillOpen()}`, ...(problems.length > 0 || asset ? { items: [...problems, ...(asset ? [toDepreciate] : [])] } : {}), page: 'log' });
        // Was mehr als eine Liste füllt, kommt gleich danach.
        if (done > 0 && workbench.questions().some((q) => q.asUsual)) this.#askAsUsual();
        return;
      }
      case 'readAgain': {
        const { mind } = this.#tools;
        // Hat der Nutzer inzwischen den Anbieter gewechselt, fragt er für den neuen noch einmal.
        if (!mind || task.to !== whoReads(mind)) return this.#askToSend(task.id);
        return this.#afterReading(await workbench.readAgain(task.id));
      }
      case 'rebook':
        await workbench.rebook(task.plan, task.text);
        return this.#say({ text: `Der Beleg steht jetzt auf ${task.plan.to}. Soll das bei ${task.plan.supplier} immer so sein, sag es mir als Regel.`, page: 'log' });
      case 'standing':
        await workbench.draftStanding(task.plan);
        return this.#say({ text: 'Der Dauerbeleg liegt als Entwurf in Lexware, unter Belege, Dauerbelege. Häng dort deinen Vertrag an und aktiviere ihn, dann bucht Lexware ihn regelmäßig.', page: 'log' });
      case 'transfers': {
        const { done, problems } = await workbench.prepareTransfers(task.transfers);
        const all = task.transfers.length;
        if (problems.length > 0) return this.#say({ text: [...(all > 1 ? [`Ich habe ${done} von ${all} Überweisungen vorbereitet.`] : []), ...problems].join(' '), state: 'failed', page: 'log' });
        return this.#say({ text: `${all === 1 ? 'Die Überweisung ist' : `${all} Überweisungen sind`} vorbereitet. Du findest sie in Lexware unter Finanzen, Überweisungen, Vorbereitet. Prüf dort die IBAN und übermittle sie selbst.`, page: 'log' });
      }
      case 'taxNumber':
        workbench.setTaxNumber(task.number);
        return this.#say({ text: 'Die Steuernummer habe ich mir gemerkt. In einer Regel steht dafür {Steuernummer}.' });
      case 'cancel': {
        await workbench.cancelInvoice(task.invoice, task.reason);
        // Storniert ist sie. Antwortet Lexware auf das Nachlesen nicht, ändert das daran nichts.
        const { invoice } = await workbench.viewInvoice(task.invoice.id).catch((error: unknown) => { if (error instanceof Stopped) throw error; return { invoice: { ...task.invoice, status: 'voided' } }; });
        return this.#ask({ text: `Die Rechnung ${invoice.number} ist storniert. Sag ${invoice.customer} bitte schriftlich Bescheid. Soll ich sie als Entwurf neu anlegen? Darin steht dann, welche Rechnung sie ersetzt, und du kannst in Lexware ändern, was falsch war.`, yes: 'Neu anlegen', page: 'log' }, { kind: 'followUp', invoice, follow: { kind: 'copy' } });
      }
      case 'followUp':
        // Eine stornierte Rechnung ändert sich nicht mehr. Ihren Stand liest er frisch, denn gleich nach dem Storno kennt er ihn vielleicht noch nicht.
        await workbench.draftFollowUp(task.follow.kind === 'copy' ? (await workbench.viewInvoice(task.invoice.id)).invoice : task.invoice, task.follow);
        return this.#say({ text: task.follow.kind === 'copy' ? 'Die neue Rechnung liegt als Entwurf in Lexware. Ändere dort, was falsch war. Danach kann ich sie für dich verschicken.' : `Die Gutschrift liegt als Entwurf in Lexware. Verschicken kann ich sie für dich, sag einfach: Schick die Gutschrift an ${task.invoice.customer}.`, page: 'log' });
      case 'changeDraft': {
        const { change } = task, { id, kind, customer, grossCents } = change, the = kind === 'invoice' ? 'die Rechnung' : 'das Angebot';
        await workbench.changeDraft(change);
        return this.#say({ text: `Der Entwurf an ${customer} ist geändert, die Summe ist jetzt ${euro(grossCents)}. Passt alles, sag: Stell ${the} an ${customer} fertig.`, show: [{ kind: 'document', id, label: `Entwurf für ${customer}` }], page: 'log' });
      }
      case 'finish': {
        const { draft } = task, { kind, id, customer } = draft, { lacks, number = '' } = await workbench.finishDraft(draft, task.despite);
        // Die Vorschau hat den Entwurf noch einmal gespeichert, deshalb zählt jetzt sein neuer Stand.
        if (lacks) return this.#offerFinish(await workbench.viewDraft(draft), lacks);
        const label = `${mailNames[kind]} ${number}`.trim();
        return this.#say({ text: `${label} an ${customer} ist fertig. Zum Verschicken sag: Verschick ${theSale[kind]}${number ? ` ${number}` : ''}.`, show: [{ kind: 'document', id, label }], page: 'log' });
      }
      case 'deleteReceipt':
        await workbench.deleteReceipt(task.doubled);
        return this.#say({ text: `Der doppelte Beleg ist gelöscht: ${receiptLine(task.doubled.drop)}. Der andere ist noch da.`, page: 'log' });
      case 'deleteDraft':
        await workbench.deleteDraft(task.draft);
        return this.#say({ text: `Der Entwurf ${ofSale[task.draft.kind]} ${task.draft.number} an ${task.draft.customer} ist gelöscht. Was darin stand, findest du im Logbuch.`, page: 'log' });
      case 'likeLast': {
        const { template, contact: { edit, name } } = task, invoice = template.kind === 'invoice';
        const contactId = edit ? await workbench.saveContact(edit) : task.contact.id!;
        // Der Kunde steht jetzt da. Scheitert der Entwurf, muss der Nutzer das wissen.
        const { id } = await workbench.draftLikeLast(template, { id: contactId, name }, task.texts).catch((error: unknown) => { throw edit ? new Error(`${name} ist als Kunde angelegt, der Entwurf nicht. ${explain(error)}`) : error; });
        return this.#say({ text: `${edit ? `${name} ist als Kunde angelegt, und ${invoice ? 'die Rechnung' : 'das Angebot'}` : invoice ? 'Die Rechnung' : 'Das Angebot'} liegt als Entwurf in Lexware. Passt alles, sag: Stell ${invoice ? 'die Rechnung' : 'das Angebot'} an ${name} fertig.`, ...(id ? { show: [{ kind: 'document' as const, id, label: `Entwurf für ${name}` }] } : {}), page: 'log' });
      }
      case 'mail':
        if (task.invoice) {
          // Zwischen Frage und Ja können Tage liegen. Wer inzwischen bezahlt hat, bekommt keine Mahnung.
          await workbench.freshen();
          const open = workbench.reports().invoices.find((i) => i.id === task.invoice);
          if (!open) return this.#say({ text: `Die Rechnung ist inzwischen nicht mehr offen. Das Schreiben an ${task.mail.customer} habe ich deshalb nicht verschickt.` });
          if ((open.receivedCents ?? 0) > 0) return this.#say({ text: this.#alreadyPaid(open), page: 'transactions' });
        }
        await workbench.sendMail(task.mail);
        return this.#say({ text: `${task.mail.number} an ${task.mail.customer} ist verschickt.`, page: 'log' });
      case 'carryForward': {
        const { id, number = '' } = await workbench.carryForward(task.source, task.target, task.grossCents, task.differs);
        const name = task.target === 'deliverynote' ? 'Lieferschein' : 'Auftragsbestätigung', show: Viewable[] = id ? [{ kind: 'document', id, label: `${name} ${number}`.trim() }] : [];
        if (task.target === 'invoice') return this.#say({ text: `Die Rechnung an ${task.customer} liegt als Entwurf in Lexware. Passt alles, sag: Stell die Rechnung an ${task.customer} fertig.`, ...(id ? { show: [{ kind: 'document' as const, id, label: `Entwurf für ${task.customer}` }] } : {}), page: 'log' });
        const [the, it] = task.target === 'deliverynote' ? ['Der', 'er'] : ['Die', 'sie'];
        return this.#say({ text: `${the} ${name} ${number} ist fertig. Soll ${it} per E-Mail hinaus, sag: Schick ${task.target === 'deliverynote' ? 'den' : 'die'} ${name} ${number} an ${task.customer}.`, show, page: 'log' });
      }
      case 'rules':
        for (const { rule: wanted, replaces } of task.rules) {
          const rule = task.alone && wanted.type === 'book' ? { ...wanted, autonomous: true } : wanted, { draft, sameAs } = workbench.draftRule(rule, replaces);
          if (sameAs === undefined) workbench.saveRule({ draft, replaces });
        }
        this.#say({ text: `${oneOrMany(task.rules.length, 'Die Regel gilt', 'Regeln gelten')} ab jetzt.${task.alone ? aloneFrom : ''}`, page: 'rules' });
        this.#warnOfOlder(task.rules.map((r) => r.rule));
        return this.#applyRules(task.rules.map((r) => r.rule));
      case 'rule': {
        const { replaces } = task;
        // Nach einem Neustart ist der Entwurf weg. Dieselben Felder ergeben dieselbe Regel, es braucht kein zweites Ja.
        if (task.alone || !await forgotten(async () => workbench.saveRule({ draft: task.draft, replaces }))) {
          const again = workbench.draftRule(task.alone && task.rule.type === 'book' ? { ...task.rule, autonomous: true } : task.rule, replaces);
          if (again.sameAs === undefined) workbench.saveRule({ draft: again.draft, replaces });
        }
        this.#say({ text: `Die Regel gilt ab jetzt.${task.alone ? aloneFrom : ''}${replaces === undefined ? '' : ' Ob schon gebuchte Belege dazu passen, sehe ich nach, wenn du „Gleiche die Buchungen ab“ sagst.'}`, page: 'rules' });
        this.#warnOfOlder([task.rule]);
        return this.#applyRules([task.rule]);
      }
      case 'fixRule':
        workbench.fixRule(task.fix);
        if (task.fix.booked.length === 0) return this.#say({ text: 'Die Regel ist geändert und gilt ab jetzt.', page: 'rules' });
        if (workbench.stage === 'read') return this.#say({ text: `Die Regel ist geändert und gilt ab jetzt. Die früheren Buchungen bleiben, wie sie sind: ${readOnlyText}`, page: 'rules' });
        return this.#begin({ job: 'reviewBookings' }, 'Die Regel ist geändert. Ich vergleiche jetzt die früheren Buchungen damit.');
      case 'again': {
        const { assistant } = this.#tools;
        if (!assistant) return this.#say({ text: 'Dafür brauche ich eine KI. Richte sie bitte zuerst ein, und schreib mir dann noch einmal.', page: 'assistant' });
        this.#next(() => this.#assist(assistant, `(Hinweis vom Belegritter: Diese Nachricht des Nutzers blieb ohne Antwort: „${task.message}“ Er will, dass du dich jetzt darum kümmerst. Sieh zuerst nach, was davon schon geschehen ist.)`, { again: true }));
        return;
      }
      case 'goOn':
        this.#tools.goOn?.();
        return this.#say({ text: 'Der Assistent arbeitet wieder. Sag mir bitte noch einmal, was er tun soll.' });
      case 'note':
        this.#tools.notes.add(task.text);
        this.#tools.live.send({ type: 'changed', what: ['notes'] });
        return this.#say({ text: 'Das habe ich mir gemerkt.', page: 'notes' });
      case 'sales': {
        const created = await forgotten(() => workbench.createSales(task.preview.draft));
        if (!created) {
          const again = await workbench.proposeSales(task.wish, task.text);
          if (JSON.stringify({ ...again, draft: '' }) !== JSON.stringify({ ...task.preview, draft: '' })) return this.#ask({ text: 'Inzwischen sieht der Entwurf etwas anders aus. Passt er so?', sales: again, yes: 'Entwurf anlegen' }, { ...task, preview: again });
          await workbench.createSales(again.draft);
        }
        return this.#say({ text: `${task.preview.kind === 'invoice' ? 'Die Rechnung' : 'Das Angebot'} liegt als Entwurf in Lexware.`, page: 'log' });
      }
    }
  }

  /** Beginnt einen Auftrag, ohne auf ihn zu warten. */
  #begin(order: InnerJob, text: string): void { void this.#start(order, text); }

  /** Kündigt an, was jetzt läuft, und ersetzt das am Ende durch das Ergebnis. Die Antwort sagt, ob der Auftrag bis zum Ende kam. */
  #start(order: InnerJob, text: string): Promise<boolean> {
    const { store, workbench } = this.#tools;
    const done = workbench.begin(order);
    const watched = this.#watched, unseen = watched?.unseen;
    const id = unseen ? undefined : store.add({ by: 'ritter', text, state: 'running' });
    this.#changed();
    const ended = done.then((outcome) => {
      let result: Omit<Message, 'by'>;
      try {
        result = outcome.ok ? this.#result(order, outcome) : { text: outcome.text, state: 'failed' };
      } catch (error) {
        result = { text: explain(error), state: 'failed' };
      }
      const problems = outcome.problems.filter((p) => p !== result.text);
      const items = [...result.items ?? [], ...problems];
      const message: Message = { by: 'ritter', ...result, ...(items.length > 0 ? { items } : {}) };
      const looked = order.job === 'previewReceipts' && outcome.ok ? workbench.receipts().filter((r) => r.state !== 'booked') : [];
      // Beim Ansehen entsteht keine Rückfrage. Ohne diesen Weg fragt er in Worten nach einem Ja, das nichts auslöst.
      const told = [...(looked.length > 0 ? ['Gebucht ist davon nichts, und Rückfragen gibt es dazu noch keine. Zum Buchen legst du sie mit „starten“ und belege_buchen vor.'] : []), ...items, ...looked.slice(0, shownToAssistant).flatMap((r) => this.#printed(r.supplier, r.id))];
      if (id === undefined) {
        if (!outcome.stopped) watched?.shown.push({ text: result.text, ...(told.length > 0 ? { items: told } : {}), waiting: false, ...(result.state === 'failed' ? { failed: true } : { unseen: true }) });
        return outcome.ok && !outcome.stopped;
      }
      // Kam inzwischen etwas dazu, steht das Ergebnis unten, wo der Nutzer es sieht. Eine offene Frage bleibt die letzte, sonst gälte ein geschriebenes Ja nicht mehr ihr.
      let shown = id;
      if (store.list({ limit: 1 }).at(-1)?.id === id || store.waiting().length > 0) store.replace(id, message);
      else { store.remove(id); shown = store.add(message); }
      if (!outcome.stopped) watched?.shown.push({ id: shown, text: result.text, ...(told.length > 0 ? { items: told } : {}), waiting: false });
      // Was sicher wie bisher gehört, legt er gleich vor. Sonst müsste der Nutzer erst danach fragen.
      if (order.job === 'bookReceipts' && outcome.ok && !outcome.stopped && workbench.questions().some((q) => q.asUsual)) this.#askAsUsual();
      if (order.job === 'bookReceipts' && outcome.ok) this.#tip();
      this.#changed();
      return outcome.ok && !outcome.stopped;
    });
    watched?.running.push(ended);
    return ended;
  }

  #result({ job, month }: NewJob, { text, stopped }: Outcome): Omit<Message, 'by'> {
    if (stopped) return { text };
    const { workbench } = this.#tools;
    const { month: sums, findings, binder, export: exported } = workbench.reports();
    if (job === 'readMonth' && sums && sums.month === month) {
      if (sums.todos.some((t) => t.kind === 'takings')) return {
        text: `${monthLabel(sums.month)}: Gewinn und Umsatzsteuer kann ich noch nicht schätzen, denn deine Tageseinnahmen fehlen.`,
        items: [`Bisher gebuchte Einnahmen: ${euro(sums.income.grossCents)}`, `Ausgaben: ${euro(sums.expenses.grossCents)}`, ...sums.todos.map((t) => t.message)], page: 'reports',
      };
      // Eine Null sähe aus wie ein Ergebnis, dabei ist nur noch nichts gebucht.
      const missing = sums.todos.some((t) => t.kind === 'unchecked');
      if (missing && sums.income.grossCents === 0 && sums.expenses.grossCents === 0) return { text: `Für ${monthLabel(sums.month)} ist noch nichts gebucht. Den Gewinn kann ich dir sagen, sobald die Belege gebucht sind.`, items: sums.todos.map((t) => t.message), page: 'reports' };
      const withTax = workbench.taxFree ? '' : ' mit Umsatzsteuer';
      const vat = sums.vatCents >= 0 ? `Umsatzsteuer ans Finanzamt: ${euro(sums.vatCents)}, geschätzt` : `Umsatzsteuer zurück vom Finanzamt: ${euro(-sums.vatCents)}, geschätzt`;
      return {
        text: `${monthLabel(sums.month)}${missing ? ', vorläufig' : ''}: ${sums.profitCents >= 0 ? `${euro(sums.profitCents)} Gewinn` : `${euro(-sums.profitCents)} Verlust`} ohne Umsatzsteuer und vor Einkommensteuer, geschätzt nach Belegdatum.`,
        items: [`Einnahmen: ${euro(sums.income.grossCents)}${withTax}`, `Ausgaben: ${euro(sums.expenses.grossCents)}${withTax}`, vat, ...sums.todos.map((t) => t.message)], page: 'reports',
      };
    }
    if (job === 'exportMonth' && exported) {
      return {
        text: `${monthLabel(exported.month)} ist fertig für den Steuerberater, mit ${oneOrMany(exported.count, 'einem Beleg', 'Belegen')}. Du findest ${exported.files.length === 1 ? 'die Datei' : `die ${exported.files.length} Dateien`} hier: ${exported.files.join(', ')}`,
        ...(exported.count === exported.expected ? {} : { items: [`Lexware führt in diesem Monat ${oneOrMany(exported.expected, 'einen gebuchten Beleg', 'gebuchte Belege')}. Sieh bitte nach, bevor du die Datei weitergibst.`] }),
      };
    }
    if (job === 'checkBooks' && findings) return { text: findings.length === 0 ? 'Dein Bestand ist in Ordnung. Ich habe nichts gefunden, was aufzuräumen wäre.' : `${oneOrMany(findings.length, 'Eine Sache ist', 'Sachen sind')} mir aufgefallen.${findings.some((f) => f.kind === 'contacts') ? ' Um die Kontakte kümmere ich mich, wenn du sagst: Räum die doppelten Kontakte weg.' : ''}`, ...(findings.length > 0 ? { items: cut(findings.map((f) => f.message)), page: 'reports' } : {}) };
    if (job === 'collectBinder' && binder) {
      return {
        text: binder.count === 0 ? 'Dazu habe ich keinen gebuchten Beleg gefunden.' : `${oneOrMany(binder.count, 'Ein Beleg liegt', 'Belege liegen')} in der Mappe. Du findest sie hier: ${binder.folder}`,
        items: [...(binder.incomeCents === undefined ? [] : [`Einnahmen: ${euro(binder.incomeCents)}`]), ...(binder.expenseCents === undefined ? [] : [`Ausgaben: ${euro(binder.expenseCents)}`]), ...cut(binder.withoutFile.map((w) => `Ohne Datei: ${w}`)), ...(binder.unchecked > 0 ? [`${oneOrMany(binder.unchecked, 'Ein Beleg', 'Belege')} aus dieser Zeit ${binder.unchecked === 1 ? 'ist' : 'sind'} noch nicht gebucht und ${binder.unchecked === 1 ? 'fehlt' : 'fehlen'} hier.`] : [])], page: 'reports',
      };
    }
    if (job === 'readTransactions') {
      const rows = workbench.transactions(), without = rows.filter((t) => t.missing);
      // Wofür es weder einen Beleg noch einen Vorschlag gibt, etwa eine Auszahlung, die nur zum Teil aufgeht.
      const unclear = rows.filter((t) => t.state !== 'assigned' && !t.settled && !t.missing && !t.confirm && !t.match?.sure);
      const line = (t: TransactionRow) => `${german(t.date)}, ${t.name || t.purpose}, ${euro(Math.abs(t.cents))}${t.cents > 0 ? ' Eingang' : ''}${t.openCents === undefined ? '' : `, davon ${euro(Math.abs(t.openCents))} offen`}`;
      const rest = unclear.length > 0 ? `${oneOrMany(unclear.length, 'Ein Umsatz ist', 'Umsätze sind')} noch ungeklärt` : '';
      if (without.length > 0) return { text: `Zu ${oneOrMany(without.length, 'einer Ausgabe', 'Ausgaben')} fehlt ein Beleg. War davon etwas privat, sag es mir einfach:`, items: [...cut(without.map(line)), ...unclear.filter((t) => t.state === 'open' && loanParts(t)).map((t) => `${line(t)}: ${t.match?.message ?? ''}`), ...(rest ? [`Außerdem: ${rest}.`] : [])], page: 'transactions' };
      return { text: `${text} ${rest ? `${rest}:` : 'Zu keiner Ausgabe fehlt ein Beleg.'}`, items: cut(unclear.map(line)), page: 'transactions' };
    }
    if (job === 'previewReceipts' || job === 'bookReceipts') {
      const questions = workbench.questions(), open = questions.length, usual = questions.filter((q) => q.asUsual).length, groups = bySupplier(questions.filter((q) => !q.asUsual));
      return { text, items: [...cut((job === 'previewReceipts' ? workbench.receipts().filter((r) => r.state !== 'booked') : workbench.justBooked()).map((r) => `${r.supplier}${amountOf(r) ? `, ${amountOf(r)}` : ''}: ${r.reason}`)), ...(groups ? [groups] : open > 0 ? [`${oneOrMany(open, 'Eine Rückfrage wartet', 'Rückfragen warten')} auf dich.${usual > 0 ? ` ${usual === open ? (open === 1 ? 'Sie ist' : 'Alle sind') : usual === 1 ? 'Eine davon ist' : `${usual} davon sind`} mit einem Ja erledigt, denn die Kategorie steht schon fest.` : ''}`] : [])], page: open > 0 ? 'questions' : 'receipts' };
    }
    return { text, page: ({ suggestRules: 'rules', reviewBookings: 'questions', fetchFromBank: 'transactions', linkTransactions: 'transactions', uploadReceipts: 'receipts' } as const)[job as 'suggestRules'] ?? 'overview' };
  }
}

const announce = { fetchFromBank: 'Ich rufe die Umsätze ab. Bleib bitte in der Nähe, falls deine Bank eine TAN will.', exportMonth: 'Ich hole den Export aus Lexware. Das kann ein paar Minuten dauern.', uploadReceipts: 'Ich lade deine Belege hoch.', bookReceipts: 'Ich buche die Belege.', linkTransactions: 'Ich ordne die Zahlungen zu.', reviewBookings: 'Ich vergleiche deine Buchungen.' };
const usualAs = (q: QuestionRow): string => [...new Set((q.proposal ?? []).map((s) => s.category))].join(' und ');
/** Was neben den klaren Überweisungen noch offen ist, jeweils mit dem Grund. */
function restLines(unsure: TransferRow[], none: TransferRow[], left: number): string[] {
  const line = (r: TransferRow) => `${r.supplier}${r.number ? `, ${r.number}` : ''}, ${euro(r.grossCents)}: ${r.plan.action === 'ask' ? r.plan.why.join(' ') : r.plan.why}`;
  return [
    ...(unsure.length > 0 ? ['Hier bin ich unsicher:', ...cut(unsure.map(line))] : []), ...(none.length > 0 ? ['Das musst du nicht überweisen:', ...cut(none.map(line))] : []),
    ...(left > 0 ? [`${oneOrMany(left, 'Ein weiterer offener Beleg kommt', 'weitere offene Belege kommen')} danach dran.`] : []),
  ];
}
const whoReads = ({ model, company }: { model: string; company: string }) => `${model} bei ${company}`;
const mealLines = ({ occasion, guests }: Meal) => [`Anlass: ${occasion}`, `Teilnehmer: ${guests}`];
const unreadPayments = 'Die Umsätze konnte ich gerade nicht lesen. Vielleicht ist etwas davon schon bezahlt.';
/** Dieselben Zeilen für den Nutzer und, ohne Angaben wie Gäste oder Steuernummer, für den Assistenten. */
const forBoth = (lines: (told: boolean) => string[]) => ({ items: lines(false), known: lines(true) });
const orderLine = ({ supplier, number, transfer }: TransferOrder, told = false) => `${supplier}${number ? `, ${number}` : ''}: ${euro(transfer.cents)} an ${groupIban(transfer.iban)}${told ? '' : `, Zweck „${transfer.purpose}“`}`;
/** Der Betrag eines Belegs, auch in fremder Währung. */
const amountOf = (r: { grossCents?: number; foreign?: string }) => r.foreign ?? (r.grossCents === undefined ? undefined : euro(r.grossCents));
/** Ohne diesen Schritt bliebe der Kauf ohne Wirkung auf den Gewinn. Lexware bietet ihn nur in der eigenen Oberfläche an. */
const toDepreciate = 'Damit die Anschaffung abgeschrieben wird, fehlt noch die Anlage: Öffne den Beleg in Lexware und wähle „Anlage erfassen“.';
/** Mehrere Belege eines Lieferanten auf dieselbe Kategorie stehen in einer Zeile, mit allen Nummern und der Summe. Sonst liest niemand die Liste zu Ende. */
export function usualLines(rows: QuestionRow[]): string[] {
  const groups = Map.groupBy(rows, (q) => JSON.stringify([q.supplier, usualAs(q), q.foreign && q.id]));
  return [...groups.values()].map((all) => {
    const [q, ...more] = all;
    if (more.length === 0) return `${q!.supplier}${q!.number ? `, Nr. ${q!.number}` : ''}${amountOf(q!) ? `, ${amountOf(q!)}` : ''}: ${usualAs(q!)}`;
    const numbers = all.flatMap((r) => r.number ?? []), sum = all.reduce((s, r) => s + (r.grossCents ?? 0), 0);
    return `${q!.supplier}, ${all.length} Belege, zusammen ${euro(sum)}: ${usualAs(q!)}${numbers.length > 0 ? ` (Nr. ${numbers.join(', ')})` : ''}`;
  });
}
/** Nach einer langen Pause schreckt die bloße Zahl der Rückfragen ab. Meist sind es wenige Lieferanten, und zu jedem genügt eine Antwort. */
export function bySupplier(rows: readonly { supplier: string }[]): string | undefined {
  const groups = [...Map.groupBy(rows, (q) => q.supplier)].map(([name, all]) => ({ name, count: all.length })).sort((a, b) => b.count - a.count);
  if (rows.length < 6 || groups.length > rows.length / 2) return undefined;
  return `${rows.length} Belege brauchen noch eine Antwort von dir, sie kommen aber ${groups.length === 1 ? 'alle vom selben Lieferanten' : `von nur ${groups.length} Lieferanten`}: ${cut(groups.map((g) => (g.count > 1 ? `${g.name} (${g.count})` : g.name))).join(', ')}. Sag mir einmal, wofür ${groups.length === 1 ? 'er' : 'jeder davon'} ist, dann erledige ich seine Belege zusammen.`;
}

/** Belege, über die der Nutzer entscheiden soll, zum Ansehen. */
export const questionsToShow = (rows: QuestionRow[]): Viewable[] => rows.slice(0, shown).map((q) => ({ kind: 'document', id: q.receipt, label: [q.supplier, q.date && german(q.date), amountOf(q)].filter(Boolean).join(', ') }));
const span = ({ from, to }: { from: string; to: string }) => (from === openPeriod.from ? `bis ${monthLabel(to)}` : to === openPeriod.to ? `ab ${monthLabel(from)}` : from === to ? monthLabel(from) : `${monthLabel(from)} bis ${monthLabel(to)}`);
/** Aus Lexware. Danach muss der Assistent weder fragen noch raten. */
const taxText = ({ taxFree, smallBusiness }: { taxFree: boolean; smallBusiness: boolean }) => (!taxFree ? 'Laut Lexware ist der Betrieb kein Kleinunternehmer, er weist Umsatzsteuer aus.'
  : `${smallBusiness ? 'Laut Lexware ist der Betrieb Kleinunternehmer: Er weist keine Umsatzsteuer aus und zieht keine Vorsteuer ab. Frag nicht danach.' : 'Laut Lexware ist der Betrieb umsatzsteuerbefreit, aber kein Kleinunternehmer: Seine Leistungen sind nach § 4 UStG steuerfrei, etwa Heilbehandlungen. Umsatzgrenzen für Kleinunternehmer gelten für ihn nicht. Er weist keine Umsatzsteuer aus und zieht in der Regel keine Vorsteuer ab. Nennt der Nutzer eine Einnahme, die nicht steuerfrei ist, etwa einen Verkauf oder einen Kurs, buch sie nicht als steuerfrei, sondern sag, dass seine Steuerberatung klären muss, wie sie in die Bücher kommt.'} Den Hinweis darauf setzt Lexware von selbst auf Rechnungen und Angebote. Eine Voranmeldung braucht er nur in Ausnahmen, etwa wenn er Umsatzsteuer nach § 13b schuldet, und die gibt er bei ELSTER ab, nicht in Lexware. Die Kategorien mit § 13b schlag nicht vor.`);
const invoiceLine = (i: InvoiceRow) => `${i.customer}${i.number ? `, ${i.number}` : ''}: ${euro(i.openCents)}${i.daysOverdue > 0 ? `, seit ${oneOrMany(i.daysOverdue, 'einem Tag', 'Tagen')} überfällig` : i.due ? `, fällig am ${german(i.due)}` : ''}${i.receivedCents ? `. ${i.receivedCents > i.openCents ? `Von diesem Kunden sind zusammen ${euro(i.receivedCents)}` : `Davon sind ${euro(i.receivedCents)}`} schon auf dem Konto, aber noch nicht zugeordnet` : ''}${i.creditMissing ? '. Der Kunde hat wegen einer Rückgabe weniger gezahlt, es fehlt noch die Gutschrift' : ''}`;
/** Ein Beleg ohne Kundennamen gehört zu niemandem, den der Nutzer nennt. */
const sameCustomer = (i: Pick<InvoiceRow, 'customer'>, name: string) => plain(i.customer) !== '' && bothWays(i.customer).some((n) => plain(n).includes(plain(name)) || plain(name).includes(plain(n)));

/** `false`: Der Entwurf stammt aus einer früheren Sitzung, und es ist noch nichts geschehen. */
async function forgotten(work: () => Promise<unknown>): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (error) {
    if (error instanceof Refused && error.code === 'unknownDraft') return false;
    throw error;
  }
}
