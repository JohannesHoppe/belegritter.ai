import { isTaxFree, type TaxSettings } from '../core/taxFree.ts';
import type { OwnReceipt } from '../core/ownReceipt.ts';
import { bookOwn, planOwn, type OwnPlan } from '../lexware/ownReceipt.ts';
import { bookTaxReceipt, planTaxReceipt, type TaxReceiptPlan } from '../lexware/taxReceipt.ts';
import type { PaperStore } from '../storage/paperStore.ts';
import { paperType } from '../core/paperType.ts';
import { mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import type { Page } from 'playwright-core';
import { german } from '../core/day.ts';
import { assignAround, bookItFirst, careful, forRest, markManual, maxDiscount, sameParty, receivedFor, returnedFor, creditTypes, type Assignment } from '../core/assignPayment.ts';
import { collectiveContact, countedInMonth, mayClose, monthReport, withoutAdvances, periodSums, type Taxed, openInvoices, reviewBooks, settledStates, unpaid, type Entry, type Finding, isExpense, isIncome } from '../core/books.ts';
import { monthTodos, type MonthTodo } from '../core/monthTodo.ts';
import { monthLabel, shiftDay, shiftMonth, type Period } from '../core/period.ts';
import { howPaid } from '../core/transfer.ts';
import { bareAmount, debitedReceipt, euro, foreignAmount, grossOf, owesTax, poorlyRead, storedAmount, toldDebit, toldReceipt, type Receipt, type Decision, type Foreign, type Told } from '../core/decide.ts';
import type { MindName } from '../agent/providers.ts';
import type { Reader } from '../agent/readReceipt.ts';
import { isXml } from '../documents/xmlText.ts';
import { toPdf } from '../documents/readDocument.ts';
import type { BankLine } from '../core/bankFile.ts';
import { isStale, storedFacts, type CompanyFacts, type StoredFacts } from '../core/companyFacts.ts';
import { readCompanyFacts } from '../lexware/companyFacts.ts';
import { storedTariff, tariffIsStale, tariffWarning, type StoredTariff } from '../core/tariff.ts';
import { readTariff } from '../lexware/tariff.ts';
import type { NewVersion } from './newVersion.ts';
import type { Subscription } from './subscription.ts';
import type { OwnStore } from '../storage/ownStore.ts';
import { RemarkStore, type Remark } from '../storage/remarkStore.ts';
import { ShareStore } from '../storage/shareStore.ts';
import { apartFromCompanies, privateNames } from '../core/privateNames.ts';
import { hasNoPrivate, isCorporation, noPrivateText } from '../core/legalForm.ts';
import { crossesLimit, bigCash, buildingTax, gym, onlyPdf, pitfallsFor, type Pitfall } from '../core/pitfalls.ts';
import { hotelAbroad, proofOfArrival, saleAbroad, vatIdFirst } from '../core/tripAbroad.ts';
import { isDeposit, privateCash } from '../core/cash.ts';
import { feeAccount, isFee, isTaxOffice, isWage, loanAccounts, loanParts, taxes, taxOf } from '../core/withoutReceipt.ts';
import { applyPrivateRules, privateAccount, type PrivatePayment } from '../core/privatePayments.ts';
import { parsePaypal, type PaypalFile } from '../core/paypalFile.ts';
import { remarksOf } from '../core/remarks.ts';
import { alreadyPassed, passAccount, planReturn, type ReturnFound, type ReturnKind, type ReturnPlan } from '../core/returned.ts';
import { planPayout, type FeeTax, type PayoutFound, type PayoutPlan } from '../core/payout.ts';
import type { Meal } from '../core/businessMeal.ts';
import { cashSideOf, findTransit, near, otherSide, type Transit, transitAccount } from '../core/transit.ts';
import { catalog } from '../core/catalog.ts';
import { findMissing, type Missing } from '../core/expected.ts';
import { lateBills, lateLines, taxName, type LateItem } from '../core/late.ts';
import { handoverNotice, plannedDays, taxNotices, type TaxNotice } from '../core/taxNotices.ts';
import { readAccountMoney, type AccountMoney } from '../lexware/accountMoney.ts';
import { outlook, usualMonth, type Payment as Planned } from '../core/outlook.ts';
import { findRegular, monthly } from '../core/regular.ts';
import { readAssessment, type Assessment } from '../core/assessment.ts';
import { dueTaxes, lateRates, rateDays, rateStates, withoutReceipt, type Filer, type PlannedTax, type RatedRate, type TaxPlan } from '../core/taxPlan.ts';
import { describeRule } from '../core/describeRule.ts';
import { suggestRules, type Suggestion } from '../core/learn.ts';
import { fixRule } from '../core/fixRule.ts';
import { ruleHits, ruleNotes } from '../core/ruleNotes.ts';
import type { Takings } from '../core/takings.ts';
import { containsName, bothWays, plain, similarCompany, type Rule } from '../core/rules.ts';
import { paidLikeTwo } from '../core/twinPaid.ts';
import { targetCategory } from '../core/targetCategory.ts';
import type { Known } from '../core/aliases.ts';
import type { AdaptedTexts, Adaption } from '../agent/adaptTexts.ts';
import { discountCents, itemCents, taxShares, termsText, type Performed, type SalesTexts, type SalesWish } from '../core/salesDraft.ts';
import { settle } from '../flow/settle.ts';
import { exportMonth, type AdvisorExport } from '../flow/exportMonth.ts';
import { planRebook, rebook, type RebookPlan } from '../flow/rebook.ts';
import { saveBwa, type Bwa } from '../flow/saveBwa.ts';
import type { StandingWish } from '../core/standing.ts';
import { byRule, planTransfers, type TransferRow } from '../flow/transfers.ts';
import { cancelInvoice, draftFollowUp, viewInvoice, whyNotCancel, whyNotCredit, type Follow, type InvoiceView } from '../lexware/correctInvoice.ts';
import { mailedBefore, previewMail, sendMail, type MailOrder, type MailPreview } from '../lexware/sendSales.ts';
import { prepareEach, type TransferOrder, type TransferJob } from '../lexware/prepareTransfer.ts';
import { draftStanding, planStanding, type StandingPlan } from '../lexware/standingDraft.ts';
import type { BwaPeriod } from '../lexware/bwa.ts';
import { binderFolder, collectBinder, type Binder } from '../flow/binder.ts';
import { reviewTaxes, type TaxReview } from '../flow/reviewTaxes.ts';
import { spentOn, type Spent } from '../flow/spentOn.ts';
import { searchMail } from '../flow/searchMail.ts';
import { MailSignedOut } from '../mail/googleSignIn.ts';
import { Amazon, isAmazon, orderQueries } from '../portals/amazon.ts';
import type { MailResult, MailStore } from '../storage/mailStore.ts';
import type { Postbox } from './postbox.ts';
import { bringIn, checkFile, clockSkewMs, doneFolder, putIntoInbox, resolveUploads, waitingFiles, type Brought } from '../flow/inbox.ts';
import { payables } from '../flow/payables.ts';
import { acceptProposal, answeredAs, doubtsLeft, needsMeal, processReceipts, type Named, type Result } from '../flow/processReceipts.ts';
import { readBooked } from '../flow/readBooked.ts';
import { latestBookings, reviewBookings } from '../flow/reviewBookings.ts';
import { proposal, sharesText, showChange } from '../flow/showReceipts.ts';
import { resolveOpen, isPayment } from '../lexware/bookVoucher.ts';
import { LexwareError, type PublicApi, isStop, Stopped } from '../lexware/publicApi.ts';
import { readCategories, catchUp, readContacts, readCustomers, readEntries, readNew, readTaxCents } from '../lexware/readBooks.ts';
import type { Target } from '../core/carryForward.ts';
import type { NamedItemsWish } from '../core/applyItems.ts';
import { changeDraft, planDraftChange, readDraftItems, type DraftChange, type DraftItems } from '../lexware/changeDraft.ts';
import { deleteDraft } from '../lexware/deleteDraft.ts';
import { deleteReceipt, viewDoubled, type DoubledReceipt } from '../lexware/deleteReceipt.ts';
import { doubledReceipts, type ReceiptPair } from '../core/doubledReceipts.ts';
import { finishDraft, viewDraft, type DraftView, type Lack } from '../lexware/finishDraft.ts';
import { carryForward, sourcesFor, viewSource, type Differs, type Source, type SourceView } from '../lexware/carryForward.ts';
import { createReminder, planReminder, readLetters, resolveReminders, type ReminderPlan } from '../lexware/reminder.ts';
import { createClosing, createDownPayment, openProjects, planClosing, planDownPayment, projectsWithDownPayments, type ClosingPlan, type DownPaymentPlan, type Project } from '../lexware/downPayment.ts';
import type { DownPaymentWish } from '../core/downPayment.ts';
import { previewComplaint, sendComplaint, type Complaint } from '../lexware/complaint.ts';
import type { SeriesWish } from '../core/series.ts';
import { changeSeries, createSeries, planSeries, readSeries, type RunningSeries, type SeriesPlan } from '../lexware/series.ts';
import { readBalances } from '../lexware/balances.ts';
import { cancelCash, type CashLine } from '../lexware/cancelCash.ts';
import { writeOff } from '../lexware/writeOff.ts';
import { markQuote, type QuoteAnswer } from '../lexware/markQuote.ts';
import { payPrivately, readOwnPayment, undoPrivatePayment, type OwnPayment } from '../lexware/payPrivately.ts';
import type { Balance, Moved } from '../core/balance.ts';
import { createTakings, planTakings, type TakingsPlan } from '../lexware/takings.ts';
import { bookTrip, planTrip, voucherByNumber, type TripPlan } from '../lexware/trip.ts';
import type { Trip } from '../core/trip.ts';
import type { Letter, ReminderWish } from '../core/reminder.ts';
import { copySales, createSalesDraft, planSales, readSaleAbroad, taxRateOf, viewTemplate, type SalesPlan, type Template } from '../lexware/salesDraft.ts';
import { describeFetched, fetchFromBank } from '../lexware/bankSync.ts';
import { readImprint, type Imprint } from '../core/imprint.ts';
import type { ContactFacts } from '../core/contactFacts.ts';
import { planEdit, planNew, saveContact, type ContactEdit, type NewContact } from '../lexware/editContact.ts';
import type { ContactCard } from '../core/doubledContacts.ts';
import { archiveContact, countDocuments, readContactCards } from '../lexware/contacts.ts';
import { findDoubles, type Double } from '../core/doubled.ts';
import { findPaidTwice } from '../core/paidTwice.ts';
import { assignCategory, assignTransaction, checkAccount, enterCash, hideTransaction, importTransactions, NotSignedIn, readAssignments, readCash, readCashBalance, readFileAccounts, readHidden, readTransactions, releaseTransaction, resolveMovements, restCents, same, showAgain, type Assigned, type HiddenTransaction, type Transaction } from '../lexware/transactions.ts';
import { inEuro } from '../rates/ecb.ts';
import { failedAfterMs, recent, type AnyEntry, type Logbook } from '../storage/logbook.ts';
import type { PermissionStore } from '../storage/permissionStore.ts';
import type { OpenQuestion, QuestionStore } from '../storage/questionStore.ts';
import type { RuleStore, StoredRule } from '../storage/ruleStore.ts';
import type { TextStore } from '../storage/textStore.ts';
import { Busy, type Live } from './live.ts';
import { neverAlone, Recovery, type RecoveryTools } from './recovery.ts';
import type { LiveEvent, Share, Answer, BinderWish, DocumentView, Inbox, Job, LogRow, MailSetup, MissingRow, Mode, NewJob, OutlookRow, Overview, PaypalPreview, PaypalResult, QuestionRow, ReadAgain, ReceiptRow, Reports, RuleDraft, RuleRow, SalesPreview, SaveRule, Stage, SuggestionRow, TaxInfo, NewTaxes, TransactionRow, Task, Viewable } from './protocol.ts';
import { documentLabel, readDetails, readFileOf, readFiles, readSold, stateName, typeName, type ViewedFile } from '../flow/viewDocument.ts';
import type { Situation } from '../core/nextSteps.ts';
import { dueForSearch } from '../core/mailSearch.ts';
import { count, explain, oneOrMany, isOffline, unasked } from '../core/words.ts';

/** Der Anfang eines Satzes über einen Schritt, der nicht gelang oder von dem es niemand weiß. */
const missed = (outcome: string, not: string, whether = 'ob es geklappt hat') => (outcome === 'failed' ? not : `Unklar, ${whether}`);

/** Ein Fehler, dessen Text für den Nutzer gedacht ist. */
export class Refused extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

/** Wie ein Auftrag ausging. `text` ist die letzte Mitteilung, `problems` nennt alles, was unterwegs nicht ging. */
export interface Outcome { ok: boolean; stopped: boolean; text: string; problems: string[] }

export interface Tools {
  live: Live;
  api: Pick<PublicApi, 'get' | 'put' | 'post' | 'download' | 'upload' | 'attach'>;
  /** Der Ordner, in den der Nutzer Belege legt. Er kann sich ändern. */
  readonly inbox: string;
  /** Lässt den Nutzer einen anderen aussuchen und merkt ihn sich. Fehlt, wo es kein Fenster dafür gibt. */
  chooseInbox?: (() => Promise<void>) | undefined;
  rules: RuleStore; questions: QuestionStore; logbook: Logbook; texts: TextStore;
  permissions: Pick<PermissionStore, 'mayWork' | 'set' | 'taxNumber'>;
  /** Merkt sich, was in den Einstellungen von Lexware über den Betrieb steht. Fehlt er, liest er dort nicht nach. */
  company?: Pick<OwnStore, 'own'>;
  /** Die Vorauszahlungen laut Bescheid und wer die Voranmeldung abgibt. */
  taxes?: Pick<OwnStore, 'own'>;
  /** Die Steuerbescheide, die an die Belege der Vorauszahlungen kommen. */
  papers?: PaperStore;
  /** Welche Version von Lexware Office gebucht ist. Fehlt es, prüft er sie nicht. */
  tariff?: Pick<OwnStore, 'own'>;
  /** Die Kategorien schon gelesener Belege. Fehlt es, merkt er sie sich nur bis zum Beenden. */
  shares?: ShareStore;
  /** Was der Nutzer zu einzelnen Zahlungen gesagt hat. Fehlt es, merkt er es sich nur bis zum Beenden. */
  remarks?: RemarkStore;
  /** Testzeit und Abo. Fehlt es, etwa im Übungsbetrieb, ist nichts begrenzt. */
  subscription?: Subscription;
  /** Ob es eine neuere Version gibt. Fehlt es, sieht er nicht nach. */
  newVersion?: Pick<NewVersion, 'found'>;
  /** Wirft, wenn sich auf diesem Rechner noch keine Belege lesen lassen. */
  checkReading: () => void;
  loadReading: () => Promise<void>;
  readFile: (file: Uint8Array) => Promise<string>;
  /** Lässt einen Beleg vom KI-Anbieter ablesen. Fehlt, wenn keiner eingerichtet ist. */
  reader?: Reader | undefined;
  /** Wie das Modell dafür heißt. */
  mind?: MindName | undefined;
  adaptTexts: (adaption: Adaption, signal: AbortSignal) => Promise<AdaptedTexts>;
  /** Die Seite im Lexware-Fenster. */
  page: () => Promise<Page>;
  /** Eine Seite abseits vom Fenster des Nutzers, für den Takt. Fehlt im Übungsbetrieb. */
  aside?: <T>(work: (page: Page) => Promise<T>) => Promise<T>;
  today: () => string;
  /** Der Tageskurs. Im Übungsbetrieb steht er fest, denn von dort geht nichts ins Netz. */
  rate?: (amount: Foreign, date: string) => Promise<number | undefined>;
  /** Holt das Impressum einer Webseite, die der Nutzer nennt. Fehlt im Übungsbetrieb. */
  loadImprint?: (site: string) => Promise<{ text: string; host: string }>;
  /** Das Postfach des Nutzers. Fehlt im Übungsbetrieb. */
  mail?: { postbox: Pick<Postbox, 'mailbox' | 'expired' | 'setup'>; searches: MailStore };
  /** Schreibt Entscheidungen in den Mitschnitt der Entwicklung, falls einer läuft. */
  note?: (kind: string, data: Record<string, unknown>) => void;
  /** Wie geduldig er nach einer Unterbrechung nachsieht. Nur Tests haben es eiliger. */
  recovery?: Pick<RecoveryTools, 'pausesMs' | 'giveUpMs'>;
  /** Alles ist erfunden, auch das Lexware dahinter. */
  practice?: true;
}

/** Der Vorschlag, eine Regel zu berichtigen. Ohne `fixed` fehlt noch die richtige Kategorie. */
export interface RuleFix { id: number; version: number; text: string; booked: string[]; fixed?: Rule; meaning?: string }

/** Grundlage für die Umsatzsteuer-Voranmeldung. */
export interface VatRow { count: number; incomeTaxCents: number; expenseTaxCents: number; vatCents: number; todos: string[]; /** Die Ladeneinnahmen fehlen. Dann ist jede Schätzung falsch. */ withoutTakings?: true }

interface Payment { transaction: Transaction; match?: Assignment | PrivatePayment | Transit }

function readReport(content: Uint8Array): PaypalFile {
  let file: PaypalFile;
  try { file = parsePaypal(new TextDecoder().decode(content)); } catch (error) { throw new Refused('file', explain(error)); }
  if (file.lines.length === 0) throw new Refused('file', 'In diesem Bericht von PayPal steht keine Zahlung in Euro.');
  return file;
}

/** Geld ging ab, und nirgends liegt ein Beleg dazu. */
const isMissing = ({ transaction: { state }, match }: { transaction: Transaction; match: Payment['match'] | undefined }): boolean => ['open', 'partial'].includes(state) && match?.kind === 'none' && match.missing === true;

/** Das geht auch nach der Testzeit: bezahlen und sich danach wieder einrichten. */
const withoutSubscription: Job[] = ['checkSubscription', 'signIn', 'loadReading'];
/** Was der Nutzer hört, wenn er bei „Nur ansehen“ etwas ändern lassen will. */
export const readOnlyText = 'Ich stehe auf „Nur ansehen“ und ändere nichts in Lexware. Umschalten kannst du oben im Band.';

/** Die Dateien für die Steuerkanzlei liegen neben den Belegmappen. */
const advisorFolder = 'steuerberater';
const reportFolder = 'auswertungen';
/** Einen Vorschlag ohne Regel gibt es nur, wenn der Absender bisher ausnahmslos unter derselben Kategorie stand. */
const onlyConfirm = ({ questions, shares }: Decision): boolean => shares.length > 0 && questions.length > 0 && (questions.every((q) => q.reason === 'notAutonomous' || q.reason === 'fewComparisons') || (questions.length === 1 && questions[0]!.reason === 'noRule'));
/** Ein Auftrag, wie ihn der Server selbst erteilt. `onlyAsk`: Auch was eine Regel allein buchen dürfte, wird zur Rückfrage. */
export type InnerJob = NewJob & { onlyAsk?: true };
const writing: Job[] = ['uploadReceipts', 'bookReceipts', 'fetchFromBank', 'linkTransactions', 'reviewBookings', 'exportMonth'];

/** Danach ist es keine Unterbrechung mehr, sondern geht so nicht. */
const mostAttempts = 4;
/** So lange wartet eine Aufgabe darauf, dass sich der Nutzer bei Lexware anmeldet. */
const signInMs = 15 * 60_000;

/** So viele Belege sieht er sich in einer Runde höchstens an. Mehr hielte den Nutzer auf, denn es läuft immer nur eines. Der Rest kommt in den nächsten Runden dran. */
const perRound = 10;

/** Wie die Suche im Postfach ausging, in einem Satz. */
const mailText = (result: MailResult): string => {
  const where = result.portal ? `Bei ${result.portal}` : 'Im Postfach';
  if (result.did === 'found') return `${where} gefunden: ${result.file}.`;
  const unread = result.unread ? ` Nicht lesen konnte ich dort: ${result.unread.join(', ')}. Sieh bitte selbst hinein.` : '';
  return `${result.did === 'unsure' ? `${where} kommen infrage: ${result.names.join(', ')}. Sicher bin ich mir nicht.` : `${where} habe ich nichts Passendes gefunden.`}${unread}`;
};

/** Eine Umbuchung mit einer oder beiden Seiten, die ausgehende zuerst. */
export interface Transfer { ids: string[]; lines: Transaction[]; /** Warum es so nicht geht. */ no?: string }
const taken = (match?: Payment['match']) => (match?.kind === 'vouchers' ? { no: `Dazu passt schon ein Beleg: ${match.message}` } : {});
/** Die Kasse nennt hinter der Kategorie noch deren Nummer. */
const inTransit = (entry: { name: string }) => entry.name.startsWith(transitAccount);

/** Was eine Zuordnung am Beleg hinterlässt. `maybeDiscount`: Der Rest ist so klein, dass er Skonto sein kann. */
export interface LinkPlan { leftCents: number; discountCents: number; /** So viel mehr wurde gezahlt, das bleibt am Umsatz offen. */ overCents?: number; maybeDiscount?: true }

/** Steht überall, wo er eine abgehakte Zahlung buchen soll. */
const bookedElsewhere = 'Diese Zahlung hast du abgehakt, weil jemand anders sie schon gebucht hat. Ein zweites Mal buche ich sie nicht. Ist sie doch noch offen, sag mir das zuerst.';

/** Der Arbeitsplatz hinter der Oberfläche. Er kennt den letzten Stand und führt Aufträge aus, immer nur einen. */
export class Workbench {
  readonly #tools: Tools;
  #company = '';
  #small = false;
  #taxFree = false;
  #facts: StoredFacts | undefined;
  #factsTried = false;
  #tariff: StoredTariff | undefined;
  #tariffTried = false;
  /** So viele Dateien lagen zuletzt im Ordner. */
  #inInbox = 0;
  #organizationId = '';
  #entries: Entry[] = [];
  #receipts = new Map<string, ReceiptRow>();
  /** Die Belege, die er im jüngsten Durchgang angesehen hat. */
  #looked = new Set<string>();
  #transactions: Payment[] = [];
  #transactionsRead = false;
  /** Der Kontostand, wie Lexware ihn an diesem Tag zeigt. */
  #money: (AccountMoney & { day: string }) | undefined;
  /** An diesem Tag ließ sich der Kontostand nicht lesen. Die Runde versucht es dann erst am nächsten wieder. */
  #noMoney: string | undefined;
  #nextSuggestion = catalog.length + 1;
  /** Was eine mögliche Schlussrechnung selbst über Steuer und Abschläge sagt. Eine fertige Rechnung ändert sich nicht mehr, deshalb reicht einmal lesen. */
  #closings = new Map<string, Taxed>();
  /** Selbst gelöscht. Die Belegliste kann sie danach noch kurz nennen. */
  readonly #deleted = new Set<string>();
  /** Der Stand, aus dem der Überblick entstand. Neuere Belege hätten noch keine geladene Steuer. */
  #month: { month: string; entries: Entry[]; taxes: Map<string, Taxed>; cash?: CashLine[] } | undefined;
  #taxShare: number | undefined;
  #findings: Finding[] | undefined;
  #binder: Binder | undefined;
  #export: AdvisorExport | undefined;
  #signedIn: Overview['signedIn'] = 'unknown';
  readonly #drafts = new Map<string, Rule>();
  #paypal: { draft: string; lines: BankLine[] } | undefined;
  readonly #sales = new Map<string, { plan: SalesPlan; sentence: string }>();
  #learned: { id: number; suggestion: Suggestion; deviating: string[] }[] = [];
  /** Was über den zuletzt geöffneten Beleg gelesen wurde. */
  #details: { id: string; reading: ReturnType<typeof readDetails> } | undefined;
  /** Die zuletzt angesehenen Dateien. Blättern und noch einmal Öffnen kostet so keine Anfrage. */
  readonly #viewed = new Map<string, Promise<ViewedFile>>();

  /** Der letzte Eintrag im Logbuch, bevor die laufende Aktion des Nutzers begann. */
  #since = 0;
  /** Der Tab im Hintergrund, solange die stündliche Runde darin arbeitet. */
  #tab: Page | undefined;

  readonly #recovery: Recovery;

  constructor(tools: Tools) {
    this.#tools = tools;
    const { live, api, logbook } = tools;
    this.#recovery = new Recovery({ live, api, logbook, get inbox() { return tools.inbox; }, page: async () => (this.#tab && !this.#tab.isClosed() ? this.#tab : tools.page()), signIn: () => this.#signIn(signInMs), ...tools.recovery });
    logbook.whenUnclear = (id) => this.#recovery.clear(id);
  }

  /**
   * Eine Aktion des Nutzers, eine nach der anderen. Kommt etwas dazwischen, beginnt sie von vorn, solange davon noch nichts in Lexware steht. Sonst sagt sie, was ankam.
   * `goesOn`: `work` merkt sich, was schon fertig ist, und lässt es beim nächsten Anlauf aus. Dann geht es auch nach einem gebuchten Teil weiter.
   * `after`: holt danach den neuen Stand, wie auch immer es ausging. Das gehört zur Aufgabe, denn so lange darf keine andere mit den alten Zeilen arbeiten, und anhalten lässt es sich auch.
   */
  #safely<T>(work: () => Promise<T>, { goesOn = false, after }: { goesOn?: boolean; after?: () => Promise<void> } = {}): Promise<T> {
    const { live } = this.#tools;
    const carry = async () => {
      this.#since = this.#log().at(-1)?.id ?? 0;
      for (let attempt = 1; ; attempt++) {
        const known = this.#log().at(-1)?.id ?? 0;
        live.begin();
        this.#recovery.takeMissed();
        let ended: { failed: false; result: T } | { failed: true; error: unknown };
        try { ended = { failed: false, result: await work() }; } catch (error) { ended = { failed: true, error }; }
        const cut = live.wasCut, missed = this.#recovery.takeMissed();
        const news = () => this.#log().filter((e) => e.id > known), unsure = cut && news().some((e) => (e.outcome ?? 'unclear') === 'unclear');
        if (!ended.failed && !missed && !unsure) return ended.result;
        const goOn = !cut || await live.continued(), mine = news();
        // Nur was sicher nicht ankam, darf noch einmal hinaus.
        const fresh = mine.every((e) => (e.outcome === 'failed' && !neverAlone(e)) || (goesOn && e.outcome === 'done'));
        if (goOn && fresh && attempt < mostAttempts && (cut || missed || (ended.failed && await this.#overcome(ended.error)))) continue;
        if (cut && (ended.failed || unsure)) throw halted(mine);
        if (!ended.failed) return ended.result;
        throw ended.error;
      }
    };
    return live.exclusive('answer', async () => {
      try { return await carry(); } finally {
        if (after && !live.finishing) {
          // Der Stopp galt der Änderung. Das Nachsehen beginnt danach neu.
          if (live.stopping) live.begin();
          await this.#afterwards(after);
        }
      }
    });
  }

  /** Wartet, bis es wieder geht. Hält der Nutzer dabei an, entscheidet er danach, ob es weitergeht. */
  async #overcome(error: unknown): Promise<boolean> {
    const { live } = this.#tools;
    try { return await this.#recovery.overcome(error); } catch (problem) {
      if (!isStop(problem) && !live.wasCut) throw problem;
      if (await live.continued()) return true;
      throw new Stopped();
    }
  }

  /** Vor der ersten Anzeige: Welcher Betrieb ist das, und was liegt an? */
  start(): Promise<void> {
    return this.#tools.live.exclusive(undefined, async () => {
      const profile = await this.#tools.api.get<{ companyName: string; organizationId?: string } & TaxSettings>('/profile'), { companyName, organizationId } = profile;
      // An der Kennung hängt, ob geschrieben werden darf.
      if (!organizationId) throw new Error('Lexware nennt mir die Kennung deines Betriebs nicht. Versuch es bitte später noch einmal.');
      this.#company = companyName;
      this.#small = profile.smallBusiness === true;
      this.#taxFree = isTaxFree(profile);
      this.#organizationId = organizationId;
      this.#facts = storedFacts(this.#tools.company?.own, organizationId);
      this.#tariff = storedTariff(this.#tools.tariff?.own, organizationId);
      for (const { id } of this.#tools.logbook.interrupted()) this.#tools.logbook.conclude(id, 'unclear', 'Der Belegritter wurde dabei beendet. Sieh bitte in Lexware nach, ob es geklappt hat.');
      // Der Ordner soll sofort da sein, damit der Nutzer ihn findet.
      await mkdir(this.#tools.inbox, { recursive: true }).catch((error: unknown) => { this.#tools.live.note('local', `Den Ordner für deine Belege konnte ich nicht anlegen: ${explain(error)}`, 'failed'); });
      await this.#settleLater(0);
      await this.#refresh();
    });
  }

  /** Klärt, was zuletzt unklar blieb, etwa nach einem Absturz. Was dafür das Lexware-Fenster braucht, kommt dran, sobald es offen ist. Beim Start zählt auch, was länger her ist. */
  async #settleLater(since = Date.now() - 24 * 60 * 60_000): Promise<void> {
    const { live, api, logbook, inbox } = this.#tools;
    for (const entry of logbook.open()) {
      if (Date.parse(entry.at) < since) continue;
      try { await settle(entry, { api, logbook, inbox, page: () => Promise.reject(new Error('Ohne Fenster.')) }); } catch (error) {
        if (isStop(error) || live.stopping) throw error;
      }
    }
  }

  /** Ob eine Kasseneintragung storniert, eine Überweisung vorbereitet oder eine Mail verschickt ist, zeigt nur das Fenster. */
  async #settleInWindow(page: Page): Promise<void> {
    const { live, api, logbook, inbox } = this.#tools, now = Date.now();
    for (const entry of logbook.open().filter((e) => ('cashCancelled' in e || 'preparedFor' in e || 'mail' in e) && !recent(e, now))) {
      try { await settle(entry, { api, logbook, inbox, page: () => Promise.resolve(page) }); } catch (error) {
        // Der Eintrag bleibt offen und kommt beim nächsten Mal wieder dran.
        if (isStop(error) || live.stopping) throw error;
      }
    }
  }

  /** Jedes Konto beginnt mit *Nur ansehen*, bis der Nutzer umschaltet. */
  get stage(): Stage { return this.#tools.practice ? 'practice' : this.#tools.permissions.mayWork(this.#organizationId) ? 'work' : 'read'; }

  /** Nie mitten in einem Auftrag: Er würde halb unter der alten und halb unter der neuen Einstellung laufen. */
  setMode({ mode }: Mode): void {
    const { live, permissions, practice } = this.#tools;
    if (practice) throw new Refused('practice', 'Im Übungsbetrieb ist alles erfunden, hier gibt es nichts umzuschalten.');
    if (live.busy) throw new Busy(live.paused);
    permissions.set(this.#organizationId, mode === 'work');
    live.send({ type: 'changed', what: ['overview', 'reports'] });
  }

  /** Offene Eingangsrechnungen, und davon die, die der Nutzer selbst überweisen muss. */
  #owing() {
    const how = (e: Entry) => howPaid(this.#tools.texts.ofVoucher(e.id) ?? ''), owing = this.#entries.filter((e) => e.type === 'purchaseinvoice' && unpaid.includes(e.status) && (e.openCents ?? 0) > 0 && !this.#debitFor(e.id));
    return { how, owing, bills: owing.filter((e) => !['debit', 'paid'].includes(how(e))) };
  }

  overview(): Overview {
    const done = this.#log().filter((e) => e.outcome === 'done');
    const asked = this.#asked(), asks = this.#tools.questions.open(), fraud = asks.filter(({ decision }) => decision.questions.some((q) => q.reason === 'iban')).length;
    const paid = done.filter((e) => 'voucherId' in e && ('paidBy' in e || e.after.status === 'paid'));
    // Eine Sammelzahlung erledigt mehrere Belege und ist trotzdem ein Umsatz.
    const settled = new Set(done.flatMap((e) => ('transaction' in e ? [e.transaction.id] : 'paidBy' in e && e.paidBy ? [e.paidBy] : [])));
    const { how, owing, bills } = this.#owing();
    // An der Tankstelle oder Kasse ist bezahlt. Womit, weiß ohne Umsatz nur der Nutzer, und bis dahin gilt der Beleg in Lexware als offen.
    const untraced = this.#transactionsRead ? [...Map.groupBy(owing.filter((e) => how(e) === 'paid'), (e) => e.name)] : [];
    const [rests, whole] = [true, false].map((rest) => bills.filter((e) => (e.openCents ?? 0) < Math.abs(e.grossCents) === rest)) as [Entry[], Entry[]], owed = (e: Entry) => `${[e.name, e.number].filter(Boolean).join(', ')}: ${euro(e.openCents ?? 0)}`;
    return {
      stage: this.stage, companyName: this.#company, signedIn: this.#signedIn, canRead: this.#canRead(), ...(this.tariffWarning ? { tariff: this.tariffWarning } : {}), ...(this.#tools.subscription?.notice ? { subscription: this.#tools.subscription.notice } : {}), ...(this.#tools.newVersion?.found ? { newVersion: this.#tools.newVersion.found } : {}),
      open: { receipts: this.#waiting().filter((e) => !asked.has(e.id)).length, left: [...this.#left().values()].filter((r) => !r.finished).length, questions: asks.length, ...(fraud > 0 ? { fraud } : {}), transactions: this.#openPayments().length }, transactionsRead: this.#transactionsRead,
      done: { receipts: done.filter((e) => 'voucherId' in e).length - paid.length, transactions: settled.size - this.#transactions.filter((t) => t.transaction.state !== 'assigned' && settled.has(t.transaction.id)).length },
      toPay: { count: whole.length, cents: whole.reduce((sum, e) => sum + (e.openCents ?? 0), 0), names: whole.map(owed), rests: rests.map(owed), untraced: untraced.map(([name, all]) => `${name}${all.length > 1 ? `, ${all.length} Belege` : ''}: ${euro(all.reduce((sum, e) => sum + (e.openCents ?? 0), 0))}`) }, late: this.#late(whole), missing: this.#missing(), paidTwice: findPaidTwice(this.#marked()).map((p) => p.message),
    };
  }

  /** Der zuletzt abgelesene Bescheid. Erst beim Speichern hebt er ihn auf. */
  #notice: Uint8Array<ArrayBuffer> | undefined;

  get #taxPlan(): TaxPlan {
    const own = this.#tools.taxes?.own;
    return own === undefined ? { rates: [] } : JSON.parse(own) as TaxPlan;
  }

  #rated(): RatedRate[] {
    const lines = this.#transactions.map((r) => r.transaction);
    return rateStates(this.#taxPlan, lines, this.#entries, this.#tools.today(), lines.map((l) => l.date).sort().at(-1));
  }

  #dueTaxes(): ReturnType<typeof dueTaxes> {
    return dueTaxes(this.#rated(), this.#owing().bills, isCorporation(this.#form), (id) => this.#tools.texts.ofVoucher(id));
  }

  /** Was zu Steuern und zur Kanzlei ansteht. Vom Kontostand geht ab, was in den nächsten Tagen ohnehin fällig wird. */
  taxNotices(): TaxNotice[] {
    const today = this.#tools.today(), until = shiftDay(today, plannedDays), due = this.#dueTaxes(), known = new Set(due.map((d) => d.id)), { filer, handoverDay } = this.#taxPlan;
    const planned = [...due.map((d) => ({ day: d.day, cents: d.cents })), ...this.#owing().bills.filter((e) => e.due && !known.has(e.id)).map((e) => ({ day: e.due!.slice(0, 10), cents: e.openCents ?? 0 }))].filter((p) => p.day >= today && p.day <= until).reduce((sum, p) => sum + p.cents, 0);
    const money = this.#money?.day === today ? this.#money.most - planned : undefined;
    return [...taxNotices(due, today, money), ...(filer === 'advisor' ? handoverNotice(handoverDay, today, (month) => this.#log().some((e) => 'month' in e && e.month === month && e.outcome === 'done')) : [])];
  }

  /** Im Übungsbetrieb gibt es keine Bank. */
  async #readMoney(page: Page): Promise<void> {
    const today = this.#tools.today();
    if (this.#tools.practice) return;
    try {
      const money = await this.#tools.live.step('browser', 'Ich sehe nach dem Kontostand.', () => readAccountMoney(page));
      this.#money = money && { ...money, day: today };
      this.#tools.live.send({ type: 'changed', what: ['reports'] });
    } catch (error) {
      if (this.#tools.live.stopping || error instanceof Stopped || error instanceof NotSignedIn) throw error;
      this.#noMoney = today;
      // Ohne Kontostand meldet er sich trotzdem vor dem nächsten Monat.
      this.#tools.live.note('local', explain(error), 'failed');
    }
  }

  #late(open: Entry[]): Overview['late'] {
    return lateLines([
      ...lateRates(this.#rated(), open, isCorporation(this.#form)), ...lateBills(open, this.#tools.today(), (id) => this.#tools.texts.ofVoucher(id)),
      ...this.#expected().filter((m) => m.certain).map(({ id, rule, dueDate }): LateItem => {
        const to = rule.payees.join(' / '), tax = isTaxOffice({ name: to, purpose: '' });
        return { id: `regel:${id}`, what: tax ? taxName(`${rule.name} ${rule.text}`) : to, due: dueDate, tax, expected: true, ...(tax ? { detail: to } : {}) };
      }),
    ]);
  }

  taxes(): TaxInfo {
    const today = this.#tools.today(), now = today.slice(0, 4), next = String(Number(now) + 1), { filer, handoverDay } = this.#taxPlan, guess = this.#filerGuess();
    // Nach dem letzten Termin im Dezember geht es um das nächste Jahr.
    return {
      year: today > rateDays('income', now).at(-1)! ? next : now, days: Object.fromEntries([now, next].map((year) => [year, { income: rateDays('income', year), trade: rateDays('trade', year) }])), rates: this.#rated(),
      ...(filer ? { filer } : guess ? { guess } : {}), ...(handoverDay ? { handoverDay } : {}), company: isCorporation(this.#form), trade: this.#facts?.facts.legalForm !== 'Freiberufler', vat: !this.#taxFree,
      papers: [now, next].flatMap((year) => (['income', 'trade'] as const).filter((tax) => this.#tools.papers?.has(tax, year)).map((tax) => ({ tax, year }))),
    };
  }

  /** Gibt der Nutzer in Lexware ab, legt Lexware dafür selbst Belege an. Exportierte Monate gehen an die Kanzlei. */
  #filerGuess(): Filer | undefined {
    return this.#log().some((e) => e.outcome === 'done' && 'month' in e) ? 'advisor' : undefined;
  }

  /** Der Nutzer sagt im Gespräch, wer die Voranmeldung abgibt. Die Raten bleiben. */
  setFiler(filer: Filer, handoverDay?: number): TaxInfo {
    const { taxes } = this.#tools, plan = this.#taxPlan;
    if (!taxes) throw new Refused('practice', 'Im Übungsbetrieb ist alles erfunden, hier merke ich mir das nicht.');
    taxes.own = JSON.stringify({ ...plan, filer, handoverDay: filer === 'advisor' ? handoverDay ?? plan.handoverDay : undefined });
    return this.taxes();
  }

  /** Sucht in einem Steuerbescheid die Vorauszahlungen. Darin stehen auch Einkommen und Konfession, deshalb liest ihn nur dieser Rechner und kein Modell. */
  async readTaxNotice(file: Uint8Array<ArrayBuffer>): Promise<Assessment> {
    const { taxes, readFile } = this.#tools;
    if (!taxes) throw new Refused('practice', 'Im Übungsbetrieb ist alles erfunden, hier lese ich keine Bescheide.');
    const text = await readFile(file).catch((error: unknown) => { throw new Refused('file', explain(error)); });
    this.#notice = file;
    return readAssessment(text);
  }

  /** Zu diesen Raten fehlt der Beleg in Lexware, und der Bescheid dafür liegt bereit. */
  missingTaxReceipts(): RatedRate[] {
    const open = this.#entries.filter((e) => e.type === 'purchaseinvoice');
    return withoutReceipt(this.#rated(), open, this.#tools.today()).filter((r) => this.#tools.papers?.has(r.tax, r.day.slice(0, 4)));
  }

  /** Was davon noch anzulegen ist. Eben erst angelegte Belege nennt die Liste von Lexware noch nicht, deshalb fragt er nach ihrer Nummer. */
  async planTaxReceipts(): Promise<TaxReceiptPlan[]> {
    this.#mustMayWrite();
    const plans: TaxReceiptPlan[] = [];
    for (const { state: _, debited, ...rate } of this.missingTaxReceipts()) {
      const plan = await planTaxReceipt(this.#tools.api, rate, isCorporation(this.#form));
      if (plan) plans.push(debited ? { ...plan, debited } : plan);
    }
    return plans;
  }

  /** Legt den Beleg zu einer Rate an, mit dem Bescheid daran. Zurück kommt seine ID. */
  async bookTaxReceipt(plan: TaxReceiptPlan): Promise<string> {
    this.#mustMayWrite();
    const { live, api, logbook, papers } = this.#tools, { rate, name, number } = plan, year = rate.day.slice(0, 4), paper = papers?.of(rate.tax, year);
    if (!paper) throw new Refused('missing', 'Den Bescheid dazu habe ich nicht mehr. Lies ihn bitte noch einmal ein.');
    try {
      const file = { ...paper, name: `Bescheid ${name} ${year}.${{ 'application/pdf': 'pdf', 'image/jpeg': 'jpg' }[paper.type] ?? 'png'}` };
      const { outcome, detail } = await this.#safely(() => live.step('local', `Ich lege den Beleg zur ${name} über ${euro(rate.cents)} an.`, () => bookTaxReceipt(api, logbook, { plan, company: isCorporation(this.#form), paper: file, trigger: { kind: 'user', device: 'desktop' } })), { after: () => this.#reload() });
      if (outcome !== 'done') throw new Refused('notBooked', outcome === 'failed' ? `Nicht angelegt: ${detail}` : `Unklar, ob der Beleg fertig ist: ${detail} Sag es mir bitte noch einmal, dann sehe ich nach.`);
      const found = await this.#safely(() => voucherByNumber(api, number));
      if (!found) throw new Refused('notBooked', 'Der Beleg ist angelegt, aber Lexware zeigt ihn mir gerade nicht.');
      return found.id;
    } finally {
      live.send({ type: 'changed', what: ['overview', 'receipts', 'log'] });
    }
  }

  setTaxes({ year, rates, filer, handoverDay, notice = [] }: NewTaxes): TaxInfo {
    const { live, taxes, papers } = this.#tools, file = this.#notice, type = file && paperType(file);
    if (!taxes) throw new Refused('practice', 'Im Übungsbetrieb ist alles erfunden, hier merke ich mir keine Steuertermine.');
    if (notice.length > 0 && !(file && type)) throw new Refused('missing', 'Den Bescheid habe ich nicht mehr. Lies ihn bitte noch einmal ein und speichere dann.');
    const plan: TaxPlan = { rates: [...this.#taxPlan.rates.filter((r) => !r.day.startsWith(year)), ...rates], filer, handoverDay };
    taxes.own = JSON.stringify(plan);
    for (const tax of ['income', 'trade'] satisfies PlannedTax[]) {
      if (!rates.some((r) => r.tax === tax)) papers?.remove(tax, year);
      else if (file && type && notice.includes(tax)) papers?.put(tax, year, { type, bytes: file });
    }
    this.#notice = undefined;
    live.send({ type: 'changed', what: ['overview'] });
    return this.taxes();
  }

  #expected(): (Missing & { id: number })[] {
    const lines = this.#transactions.map((r) => r.transaction);
    const days = lines.map((l) => l.date).sort();
    const from = days[0], until = days.at(-1);
    const payments = lines.map(({ name, purpose, date, cents }) => ({ payee: `${name} ${purpose}`, date, cents }));
    return this.#tools.rules.list().flatMap(({ id, rule }) => findMissing([rule], payments, this.#tools.today(), from && until ? { from, until } : undefined).map((m) => ({ id, ...m })));
  }

  #missing(): MissingRow[] {
    return this.#expected().map(({ id, overdue, certain, message }) => ({ id, overdue, ...(certain ? { late: true as const } : {}), message }));
  }

  receipts(): ReceiptRow[] {
    const asked = this.#asked();
    const waiting = this.#waiting().map((e): ReceiptRow => asked.get(e.id) ?? this.#receipts.get(e.id) ?? {
      id: e.id, supplier: e.name || 'Unbekannter Lieferant', ...(e.number ? { number: e.number } : {}), ...(e.date ? { date: e.date } : {}), ...(e.grossCents > 0 ? { grossCents: e.grossCents, foreign: bareAmount(e.grossCents) } : {}),
      state: 'waiting', shares: [], reason: 'Noch nicht angesehen.',
    });
    return [...waiting, ...this.#bookedRows(new Set(waiting.map((r) => r.id))), ...this.#left().values()];
  }

  /** Was er im jüngsten Durchgang gebucht hat. */
  justBooked(): ReceiptRow[] { return [...this.#receipts.values()].filter((r) => r.state === 'booked' && this.#looked.has(r.id)); }

  /** Was er selbst schon gebucht hat, obwohl es älter ist als der Tag in diesen Regeln. Hat bis dahin jemand anders gebucht, stehen diese Belege vielleicht doppelt in den Büchern. */
  bookedBefore(rules: readonly Rule[]): ReceiptRow[] {
    const limits = rules.flatMap((rule) => {
      if (rule.type !== 'ask') return [];
      const { before, suppliers, ...more } = rule.when;
      return before && Object.keys(more).length === 0 ? [{ before, suppliers }] : [];
    });
    if (limits.length === 0) return [];
    return this.#bookedRows(new Set()).filter(({ date, supplier }) => date && limits.some((l) => date < l.before && (!l.suppliers || l.suppliers.some((name) => containsName(supplier, name))))).sort((a, b) => a.date!.localeCompare(b.date!));
  }

  /** Was in dieser Sitzung gebucht wurde, und aus dem Logbuch alles davor. */
  #bookedRows(waiting: Set<string>): ReceiptRow[] {
    const here = [...this.#receipts.values()].filter((r) => r.state === 'booked');
    const known = new Set([...here.map((r) => r.id), ...waiting]), entries = new Map(this.#entries.map((e) => [e.id, e]));
    const row = (entry: Entry | undefined, at: number, items: Parameters<typeof shares>[0], reason: string) => {
      if (!entry || known.has(entry.id)) return [];
      known.add(entry.id);
      return [{ at, row: { id: entry.id, ...facts({ ...entry, supplier: entry.name }), state: 'booked', shares: shares(items, this.#taxFree), reason } satisfies ReceiptRow }];
    };
    const earlier = latestBookings(this.#log()).flatMap(({ id, voucherId, after }) => row(entries.get(voucherId), id, after.items, `Gebucht: ${sharesText(after.items)}`));
    // Selbst geschriebene Belege kennt das Logbuch nur unter ihrer Nummer.
    const written = this.#log().flatMap((e) => {
      if (e.outcome !== 'done') return [];
      const numbered = (number: string, income: boolean) => this.#entries.find((x) => x.number === number && (income ? isIncome(x.type) : isExpense(x.type)));
      if ('own' in e) return row(numbered(e.own.number, false), e.id, [{ category: e.own.category, grossCents: e.own.cents, taxPercent: 0 }], `${showChange(e)}.`);
      if ('trip' in e) return row(numbered(e.trip.number, false), e.id, [], `Gebucht: ${showChange(e)}.`);
      return 'takings' in e ? e.takings.vouchers.flatMap((v) => row(numbered(v.number, true), e.id, [], `Gebucht: ${e.subject}.`)) : [];
    });
    return [...here, ...[...earlier, ...written].sort((a, b) => b.at - a.at).map((r) => r.row)];
  }

  async inbox(): Promise<Inbox> {
    const waiting = await waitingFiles(this.#tools.inbox);
    this.#inInbox = waiting.length;
    return { folder: this.#tools.inbox, waiting, ...(this.#tools.chooseInbox ? { movable: true } : {}) };
  }

  /** Wie es um das Postfach steht. Im Übungsbetrieb gibt es keines. */
  get mailState(): MailSetup['state'] | undefined { return this.#tools.mail?.postbox.setup.state; }

  /** Was im bisherigen Ordner liegt, bleibt dort. */
  async moveInbox(): Promise<Inbox> {
    const { chooseInbox, live } = this.#tools;
    if (!chooseInbox) throw new Refused('folder', 'Den Ordner kannst du nur in der Desktop-Anwendung ändern.');
    await chooseInbox().catch((error: unknown) => { throw new Refused('folder', explain(error)); });
    live.send({ type: 'changed', what: ['inbox'] });
    return this.inbox();
  }

  /** Woraus die nächsten Schritte folgen. */
  situation(): Situation {
    const { open } = this.overview(), rows = this.transactions();
    return {
      ...(this.#taxFree || this.#taxPlan.filer === 'none' ? { taxFree: true as const } : {}),
      mayWrite: this.stage !== 'read', practice: this.stage === 'practice', questions: open.questions, receipts: open.receipts, inbox: this.#inInbox, transactionsRead: this.#transactionsRead, toLink: rows.filter((t) => t.state !== 'assigned' && !t.settled && t.match?.sure).length,
      withoutReceipt: rows.filter((t) => t.missing).length, amazon: rows.some((t) => t.missing && isAmazon(t)), mailbox: this.#tools.mail?.postbox.mailbox !== undefined, overdue: openInvoices(this.#entries, this.#tools.today()).flatMap((d) => d.invoices).filter((i) => i.daysOverdue > 0).length, today: this.#tools.today(),
    };
  }

  /** Legt eine Datei nur in den Ordner. Zu Lexware kommt sie erst mit dem Auftrag. */
  async addToInbox(name: string, content: Uint8Array): Promise<Inbox> {
    const checked = checkFile(name, content);
    if ('why' in checked) throw new Refused('file', `${name}: ${checked.why}`);
    await putIntoInbox(this.#tools.inbox, name, content);
    this.#tools.live.send({ type: 'changed', what: ['inbox'] });
    return this.inbox();
  }

  /** Liest einzelne neue Belege, ohne sie zu buchen. So fällt eine fremde Bankverbindung auf, bevor der Nutzer überweist. */
  look(ids: string[]): Promise<void> { return this.#safely(() => this.#receiptsJob(false, ids)); }

  /** Was der Beleg zu Steuer und Zahlung sagt. Fehlt, solange er nicht gelesen ist. */
  remarks(voucherId: string): string[] | undefined { const text = this.#tools.texts.ofVoucher(voucherId); return text === undefined ? undefined : remarksOf(text); }

  questions(): QuestionRow[] {
    const remarks = (voucherId: string) => { const found = this.remarks(voucherId); return found?.length ? { remarks: found } : {}; };
    return this.#tools.questions.open().map(({ id, askedAt, receipt, decision }) => ({
      id, receipt: receipt.id, askedAt, ...facts(receipt), ...this.#debitOf(receipt.id), doubts: decision.questions.map((q) => this.#doubt(receipt, q)), ...(decision.questions.some((q) => q.reason === 'iban') ? { fraud: true as const } : {}), ...(decision.questions.some((q) => q.reason === 'duplicate') ? { twin: true as const } : {}), ...(decision.questions.some((q) => q.reason === 'fewComparisons') ? { few: true as const } : {}),
      ...(receipt.positions.length > 1 ? { positions: receipt.positions.map((p) => ({ text: p.text, grossCents: grossOf(p), taxPercent: p.taxPercent })) } : {}), ...remarks(receipt.id),
      ...(decision.shares.length > 0 && receipt.supplier ? { proposal: shares(decision.shares, this.#taxFree) } : {}), ...(onlyConfirm(decision) && !needsMeal(decision) ? { asUsual: true as const } : {}), ...(needsMeal(decision) ? { needsMeal: true as const } : {}),
      ...(poorlyRead(receipt, decision) ? { poor: true as const, ...(this.#tools.reader ? { maySend: true as const } : {}) } : {}),
    }));
  }

  /** Der Zweifel, wie der Nutzer ihn liest. Was das Konto dazu sagt, kann nach dem Fragen dazukommen. */
  #doubt(receipt: Receipt, { reason, message }: Decision['questions'][number]): string {
    const paid = reason === 'duplicate' ? paidLikeTwo(receipt, this.#transactions.map((r) => r.transaction)) : undefined;
    return paid ? `${message} ${paid}` : message;
  }

  /** Was der Nutzer vor dem Ja sieht. `said` sind die Kategorien, die er statt des Vorschlags nennt. Ändert nichts. */
  async planAnswer(id: number, { separate, ...said }: Named & { /** Der Nutzer hat schon gesagt, dass es kein doppelter Beleg ist. */ separate?: boolean | undefined } = {}): Promise<{ row: QuestionRow; shares: Share[]; named?: Named; doubts: string[]; needsMeal: boolean }> {
    this.#mustMayWrite();
    const question = this.#tools.questions.open().find((q) => q.id === id), row = this.questions().find((q) => q.id === id);
    if (!question || !row) throw new Refused('settled', 'Diese Frage ist schon erledigt.');
    const twin = question.decision.questions.find((q) => q.reason === 'duplicate'), told = twin && this.#doubt(question.receipt, twin);
    const open = (doubts: string[]) => doubts.flatMap((d) => (!told || (d !== told && d !== twin.message) ? [d] : separate ? [] : [told]));
    if (said.category === undefined && !said.parts?.length) {
      if (!row.proposal) throw new Refused('noProposal', 'Zu diesem Beleg habe ich keinen Vorschlag. Auf welche Kategorie gehört er?');
      return { row, shares: row.proposal, doubts: open(row.doubts), needsMeal: row.needsMeal ?? false };
    }
    const all = await this.#safely(() => readCategories(this.#tools.api)), exact = (category: string) => targetCategory(category, all);
    const named: Named = { ...(said.category === undefined ? {} : { category: exact(said.category) }), ...(said.parts?.length ? { parts: said.parts.map((p) => ({ ...p, category: exact(p.category) })) } : {}) };
    const changed = answeredAs(question, named, this.#taxFree);
    return { row, shares: shares(changed.decision.shares, this.#taxFree), named, doubts: open(doubtsLeft(changed.decision)), needsMeal: needsMeal(changed.decision) };
  }

  async answer(id: number, { answer, finished, meal }: Answer, named?: Named): Promise<void> {
    const { live, api, questions, logbook } = this.#tools;
    /** Wozu der Nutzer Ja gesagt hat. Beim Buchen schließt sich die Frage, und nach einem Abbruch steht sie unter neuer Nummer wieder da. */
    let agreed: OpenQuestion | undefined;
    await this.#safely(async () => {
      const found = questions.open().find((q) => q.id === id), asked = found ?? (agreed && { ...agreed, id: questions.ask(agreed.receipt, agreed.decision).id });
      const settled = () => new Refused('settled', 'Diese Frage ist schon erledigt.');
      // Worum er sich selbst kümmern wollte, kann er später für erledigt erklären.
      if (!asked && answer === 'leave' && finished && questions.finish(id)) { this.#receipts.delete(questions.left().find((q) => q.id === id)!.receipt.id); return; }
      if (!asked) throw settled();
      const question = named === undefined ? asked : answeredAs(asked, named, this.#taxFree);
      const origin = question === asked ? 'Vorschlag aus deinen Regeln oder früheren Buchungen, von dir bestätigt.' : named?.model ? `Im Gespräch mit ${named.model} festgelegt, von dir bestätigt.` : 'Die Kategorie hast du genannt.';
      try {
        if (answer === 'leave') {
          if (!questions.answer(id, { kind: 'leave', device: 'desktop', ...(finished ? { finished } : {}) })) throw settled();
          this.#receipts.set(question.receipt.id, leftRow(question.receipt, question.decision.questions.map((q) => q.message), finished));
          return;
        }
        this.#mustMayWrite();
        if (needsMeal(question.decision) && !meal) throw new Refused('meal', 'Nenn bitte noch Anlass und Teilnehmer.');
        agreed = asked;
        const booking = await live.step('local', `Ich buche ${question.receipt.supplier ?? 'den Beleg'}, wie du gesagt hast.`, () => acceptProposal({ api, questions, logbook }, question, 'desktop', meal, origin));
        if (!booking) throw settled();
        if (booking.outcome !== 'done') throw new Refused('notBooked', `${missed(booking.outcome, 'Nicht gebucht', 'ob gebucht')}: ${booking.detail}`);
        this.#receipts.set(question.receipt.id, { id: question.receipt.id, ...facts(question.receipt), state: 'booked', shares: shares(question.decision.shares, this.#taxFree), reason: 'Von dir bestätigt.' });
      } finally {
        this.#shares.forget(question.receipt.id);
        live.send({ type: 'changed', what: ['overview', 'questions', 'receipts', 'log'] });
      }
    }).catch((error: unknown) => {
      // Abgebrochen und nicht angekommen: Dann hat Lexware nichts abgelehnt, und der Vorschlag gilt weiter.
      const now = agreed && error instanceof Refused && error.code === 'halted' ? questions.open().find((q) => q.receipt.id === agreed!.receipt.id) : undefined;
      if (now?.decision.questions.some((q) => q.reason === 'refused')) questions.ask(agreed!.receipt, agreed!.decision);
      throw error;
    });
  }

  /** Der Nutzer wollte sich selbst um den Beleg kümmern und möchte nun doch wieder gefragt werden. */
  askAgain(id: number): void {
    const { questions, live } = this.#tools;
    if (!questions.reopen(id)) throw new Refused('settled', 'Diese Rückfrage liegt nicht beiseite. Vielleicht ist der Beleg inzwischen erledigt.');
    const asked = questions.open().find((q) => q.id === id)!;
    this.#receipts.delete(asked.receipt.id);
    live.send({ type: 'changed', what: ['overview', 'questions', 'receipts'] });
  }

  /** Schickt die Dateien genau dieses Belegs an den KI-Anbieter. Aufgerufen wird das nur mit dem Ja des Nutzers dazu. Gebucht wird danach nichts, es entsteht eine neue Rückfrage. */
  async readAgain(id: number): Promise<ReadAgain> {
    this.#mustMayWrite();
    const { live, api, questions, texts } = this.#tools;
    let agreed: OpenQuestion | undefined;
    return this.#safely(async () => {
      const asked = agreed ?? questions.open().find((q) => q.id === id), reader = this.#tools.reader, receipt = asked?.receipt.id;
      if (!asked || !receipt) throw new Refused('settled', 'Diese Frage ist schon erledigt.');
      if (!reader) throw new Refused('aiOff', 'Der Assistent ist nicht eingerichtet.');
      if (!poorlyRead(asked.receipt, asked.decision)) throw new Refused('readable', 'Diesen Beleg konnte ich selbst lesen. Er bleibt auf deinem Rechner.');
      agreed = asked;
      // Nach einer Unterbrechung beginnt er von vorn. Was schon abgelesen ist, geht nicht noch einmal hinaus. Was nur aus der Abbuchung stammt, hat noch niemand abgelesen.
      if (!texts.reading(receipt)?.readBy) {
        const { files } = await api.get<{ files: string[] }>(`/vouchers/${receipt}`), pdfs: Uint8Array[] = [];
        for (const file of files) {
          const bytes = await api.download(file);
          pdfs.push(toPdf(isXml(bytes) ? await api.download(file, undefined, 'application/pdf') : bytes));
        }
        if (pdfs.length === 0) throw new Refused('file', 'An diesem Beleg hängt in Lexware keine Datei.');
        live.mayContinue();
        const reading = await live.step('cloud', `${this.#tools.mind ? `${this.#tools.mind.model} bei ${this.#tools.mind.company}` : 'Der Assistent'} liest den Beleg von ${asked.receipt.supplier ?? 'einem unbekannten Lieferanten'}.`, () => reader(pdfs, this.#company, live.signal));
        texts.keepOnly(receipt, files);
        texts.putReading(receipt, files, reading);
      }
      await this.#receiptsJob(true, [receipt]);
      const next = questions.open().find((q) => q.receipt.id === receipt);
      return next ? { question: next.id } : {};
    });
  }

  /** Übernimmt, was der Nutzer von einem unlesbaren Beleg abliest. Es bleibt auf diesem Rechner, und gebucht wird noch nichts. */
  async tellReceipt(id: number, told: Told): Promise<ReadAgain> {
    this.#mustMayWrite();
    const { api, questions, texts } = this.#tools;
    let agreed: OpenQuestion | undefined;
    return this.#safely(async () => {
      const asked = agreed ?? questions.open().find((q) => q.id === id);
      if (!asked) throw new Refused('settled', 'Diese Frage ist schon erledigt.');
      // Aus fremder Währung wird erst mit dem abgebuchten Betrag eine Buchung.
      const { foreign } = asked.receipt, debited = foreign && (asked.receipt.grossCents === undefined || asked.receipt.told) ? told.grossCents : undefined;
      if (debited === undefined && !asked.receipt.told && !poorlyRead(asked.receipt, asked.decision)) throw new Refused('readable', 'Diesen Beleg konnte ich lesen. Steht darauf etwas anderes, als ich gelesen habe, buch ihn bitte selbst in Lexware.');
      agreed = asked;
      const { id: receipt } = asked.receipt, { files, type } = await api.get<{ files: string[]; type: string }>(`/vouchers/${receipt}`);
      texts.keepOnly(receipt, files);
      const shown = type === 'purchasecreditnote' ? { ...asked.receipt, kind: 'creditNote' as const } : asked.receipt;
      texts.putReading(receipt, files, foreign && debited !== undefined ? toldDebit({ ...shown, foreign }, debited) : toldReceipt(shown, told));
      await this.#receiptsJob(true, [receipt]);
      const next = questions.open().find((q) => q.receipt.id === receipt);
      return next ? { question: next.id } : {};
    });
  }

  /** Nach einer Teilzahlung ist der Umsatz erledigt, der Beleg aber nicht. */
  #stillOpen(ids: string[]): string {
    const cents = this.#entries.filter((e) => ids.includes(e.id) && ['open', 'overdue'].includes(e.status)).reduce((sum, e) => sum + (e.openCents ?? 0), 0);
    return cents > 0 ? ` Danach sind noch ${euro(cents)} offen.` : '';
  }

  /** Zu jeder der beiden Zahlungen die Frage, ob eine zu viel ist. */
  #paidTwice(): Map<string, string> {
    return new Map(findPaidTwice(this.#marked()).flatMap((p) => p.ids.map((id) => [id, p.message] as const)));
  }

  /** Ohne Zuordnung in Lexware und auch nicht von jemand anderem gebucht. */
  #openPayments(): Payment[] {
    const remarks = this.#remarks.all();
    return this.#transactions.filter(({ transaction: { id, state } }) => state !== 'assigned' && !remarks.get(id)?.settled);
  }

  /** Alle Umsätze, mit dem Vermerk, welche jemand anders gebucht hat. Weggelassen werden sie nicht, sonst stimmte die Zeitspanne nicht, aus der er Umsätze kennt. */
  #marked(): (Transaction & { settled?: true })[] {
    const remarks = this.#remarks.all();
    return this.#transactions.map(({ transaction: t }) => (t.state !== 'assigned' && remarks.get(t.id)?.settled ? { ...t, settled: true as const } : t));
  }

  /** Der Umsatz, wenn er ihn buchen darf. Abgehaktes stünde sonst zweimal in den Büchern. */
  #bookable(id: string): Payment {
    const row = this.#payment(id);
    if (row.transaction.state !== 'assigned' && this.#remarks.all().get(id)?.settled) throw new Refused('settled', bookedElsewhere);
    return row;
  }

  /** Merkt sich, was der Nutzer zu diesen Zahlungen sagt. In Lexware ändert sich nichts. Ohne `remark` ist die Notiz weg und die Zahlung wieder offen. */
  async remarkPayments(rows: { id: string; remark?: Remark }[]): Promise<void> {
    const before = this.#openPayments().length;
    for (const { id, remark } of rows) if (remark) this.#remarks.put(id, remark); else this.#remarks.remove(id);
    const tell = () => { this.#tools.live.send({ type: 'changed', what: ['transactions', 'overview', 'reports'] }); };
    tell();
    // Welcher Beleg zu einer offenen Zahlung passt, hängt auch davon ab, was abgehakt ist.
    if (this.#openPayments().length === before) return;
    await this.#safely(() => this.#afterwards(() => this.#rematch()));
    tell();
  }

  transactions(): TransactionRow[] {
    const remarks = this.#remarks.all();
    const twice = this.#paidTwice();
    const searched = this.#tools.mail?.searches.all();
    // Woran eine Zahlung hängt, sagt die Liste von Lexware nicht. Was Belegritter selbst zugeordnet hat, steht im Logbuch.
    const released = this.#tools.logbook.released(), linked = Map.groupBy(this.#log().flatMap((e) => ('paidBy' in e && e.paidBy && e.outcome === 'done' && e.id > (released.get(e.paidBy) ?? 0) ? [{ ...e, line: e.paidBy }] : [])), (e) => e.line);
    const categorized = new Map(this.#log().flatMap((e) => ('transaction' in e && 'category' in e && e.outcome === 'done' && e.id > (released.get(e.transaction.id) ?? 0) ? [[e.transaction.id, e.category] as const] : [])));
    return this.#transactions.map(({ transaction, match }) => {
      const { id, account, date, name, purpose, cents, state, openCents } = transaction;
      const vouchers = state === 'assigned' ? linked.get(id) : undefined, category = state === 'assigned' ? categorized.get(id) : undefined;
      if (vouchers) return { id, account, date, name, purpose, cents, state, match: { sure: true, message: `Von mir zugeordnet: ${vouchers.map((e) => e.subject).join(' und ')}.${this.#stillOpen(vouchers.map((e) => e.voucherId))}`, ...this.#toShow(vouchers.map((e) => e.voucherId)) } };
      if (category) return { id, account, date, name, purpose, cents, state, match: { sure: true, message: `Ohne Beleg gebucht als ${category}.` } };
      const remark = remarks.get(id), noted = remark?.text ? { remark: remark.text } : {};
      // Wie sie zu buchen wäre, ist hier keine Frage mehr.
      if (remark?.settled && state !== 'assigned') return { id, account, date, name, purpose, cents, state, ...(openCents === undefined ? {} : { openCents }), ...noted, settled: true };
      const confirm = this.#confirmable(transaction, match);
      return {
        ...noted, id, account, date, name, purpose, cents, state, ...(openCents === undefined ? {} : { openCents }),
        ...(match?.kind === 'none' && state === 'open' && twice.has(id) ? { match: { sure: false, message: `${match.message} ${twice.get(id)}` } }
          : match && !(match.kind === 'none' && state === 'suggested') ? { match: { sure: match.kind !== 'none' && match.sure, message: match.kind === 'vouchers' && match.ids.every((v) => this.#receipts.get(v)?.state === 'booked') ? match.message.replace(bookItFirst, 'Der Beleg ist jetzt gebucht. Zuordnen kann ich die Zahlung, sobald ich die Umsätze wieder abgleiche.') : match.message, ...(match.kind === 'vouchers' ? this.#toShow(match.ids) : {}) } }
          : state === 'suggested' ? { match: { sure: false, message: 'Lexware schlägt hier selbst etwas vor. Nimm es dort an oder lehne es ab.' } } : {}),
        ...(isMissing({ transaction, match }) ? { missing: true as const, ...(searched?.has(id) ? { mail: mailText(searched.get(id)!.result) } : {}) } : {}),
        ...(confirm ? { confirm } : {}), ...(this.#mayBePrivate({ transaction, ...(match ? { match } : {}) }) ? { mayBePrivate: true as const } : {}), ...(state === 'open' && !confirm && isDeposit(transaction) ? { fromCash: true as const } : {}),
      };
    });
  }

  /** Lexware nimmt nur an, was ohne Rest aufgeht. Alles andere entscheidet der Nutzer dort selbst. */
  #confirmable({ state, ...line }: Transaction, match: Payment['match']): TransactionRow['confirm'] {
    if (state === 'assigned' || !match || match.kind === 'none' || match.sure) return undefined;
    if (match.kind === 'category') return 'partner' in match ? 'transit' : 'private';
    if (match.manual || match.undecided || match.later) return undefined;
    const cents = restCents(line);
    const open = this.#entries.filter((e) => match.ids.includes(e.id)).reduce((sum, e) => sum + (creditTypes(cents).includes(e.type) ? -1 : 1) * (e.openCents ?? 0), 0);
    if (open === Math.abs(cents)) return 'link';
    if (state !== 'partial' && match.partial && match.ids.length === 1 && open > Math.abs(cents)) return 'partial';
    if (state !== 'partial' && match.dunningCents && match.ids.length === 1 && open + match.dunningCents === cents) return 'dunning';
    return state !== 'partial' && match.discountCents && match.ids.length === 1 && open === Math.abs(cents) + match.discountCents ? 'discount' : undefined;
  }

  /** `shown` ist der Satz, den der Nutzer zu diesem Umsatz gelesen hat. Hat sich der Vorschlag seither geändert, gilt sein Ja nicht. */
  async confirmTransaction(id: string, shown: string): Promise<void> {
    this.#mustMayWrite();
    await this.#safely(() => this.#atTransaction(async () => {
      const row = this.#transactions.find((r) => r.transaction.id === id);
      if (!row || !this.#confirmable(row.transaction, row.match)) throw new Refused('settled', 'Hier gibt es nichts mehr zu bestätigen.');
      if (row.match?.message !== shown) throw new Refused('changed', 'Zu diesem Umsatz passt inzwischen etwas anderes. Sieh ihn dir bitte noch einmal an.');
      this.#bookable(id);
      const page = await this.#openToWrite();
      // Eine Umbuchung geht erst auf, wenn beide Seiten gebucht sind. Ein Ja gilt für beide.
      if ('partner' in row.match) return await this.#bookSides(page, this.#toBook([id, row.match.partner]), unasked(row.match.message));
      const { outcome, detail } = await this.#link(page, row, 'user');
      if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht erledigt')}: ${detail}`);
    }));
  }

  /** Eingänge gehören nicht dazu: Wer eine Einnahme versehentlich für privat erklärt, dem fehlt sie in der Steuer. Löhne und mögliche Doppelzahlungen auch nicht, dort wäre ein Klick zu schnell. */
  #mayBePrivate({ transaction, match }: Payment): boolean {
    return transaction.state === 'open' && transaction.cents < 0 && match?.kind === 'none' && !hasNoPrivate(this.#form) && !isWage(transaction) && !this.#paidTwice().has(transaction.id);
  }

  /** Bucht eine Abbuchung als privat, zu der Belegritter nichts weiß. `shown` ist der Satz, den der Nutzer dazu gelesen hat. */
  async bookPrivate(id: string, shown: string): Promise<void> {
    this.#mustMayWrite();
    const row = this.#transactions.find((r) => r.transaction.id === id);
    if (!row || !this.#mayBePrivate(row) || row.match?.message !== shown) throw new Refused('changed', 'Zu diesem Umsatz hat sich etwas geändert. Sieh ihn dir bitte noch einmal an.');
    const { problem } = await this.bookTogether([id], privateAccount, 'Du hast gesagt, dass das privat ist.');
    if (problem) throw new Refused('notBooked', problem);
  }

  /** Liest den Bericht von PayPal und zeigt, was daraus würde. */
  async readPaypal(content: Uint8Array): Promise<PaypalPreview> {
    this.#mustMayWrite();
    if (this.stage === 'practice') throw new Refused('practice', 'Im Übungsbetrieb kannst du keine Datei von PayPal einlesen.');
    const { live } = this.#tools;
    return this.#safely(async () => {
      const { lines, otherCurrency } = readReport(content);
      const accounts = await this.#atTransaction(async () => {
        const page = await this.#openToWrite();
        return live.step('browser', 'Ich sehe nach, in welches Konto die Umsätze passen.', () => readFileAccounts(page));
      });
      const draft = randomUUID(), dates = lines.map((l) => l.date).sort();
      this.#paypal = { draft, lines };
      const sum = (fits: (l: BankLine) => boolean) => lines.filter(fits).reduce((s, l) => s + Math.abs(l.cents), 0);
      return { draft, from: dates[0]!, to: dates.at(-1)!, count: lines.length, inCents: sum((l) => l.cents > 0), outCents: sum((l) => l.cents < 0 && !isFee(l)), feeCents: sum((l) => l.cents < 0 && isFee(l)), otherCurrency, accounts };
    });
  }

  /** Berichte überschneiden sich leicht. Weil jede Zeile den Code von PayPal trägt, lässt er weg, was in Lexware schon steht. */
  async importPaypal(draft: string, account: string): Promise<PaypalResult> {
    this.#mustMayWrite();
    const { live, logbook } = this.#tools;
    const file = this.#paypal;
    if (file?.draft !== draft) throw new Refused('unknownDraft', 'Diesen Bericht habe ich nicht mehr. Wähle ihn bitte noch einmal aus.');
    return this.#safely(async () => {
      return this.#atTransaction(async () => {
        const page = await this.#openToWrite();
        const there = (await live.step('browser', 'Ich sehe nach, was davon schon in Lexware steht.', () => readTransactions(page))).filter((t) => t.account === account);
        // Ausgeblendetes fehlt in der gewöhnlichen Liste, und Lexware selbst erkennt nichts Doppeltes.
        const hidden = (await live.step('browser', 'Ich sehe nach, was davon du ausgeblendet hast.', () => readHidden(page))).filter((t) => t.account === account);
        const lines = file.lines.filter((l) => ![...there, ...hidden].some((t) => same(t, l)));
        if (lines.length === 0) throw new Refused('settled', 'Alle Umsätze aus diesem Bericht stehen schon in Lexware.');
        live.mayContinue();
        // Vor dem Schreiben vergessen: Ein zweiter Klick liest nie ein zweites Mal ein.
        this.#paypal = undefined;
        const { outcome, detail } = await live.step('browser', `Ich lese ${count(lines.length, 'Umsatz', 'Umsätze')} in das Konto „${account}“ ein.`, () => importTransactions(page, logbook, { account, lines, trigger: { kind: 'user', device: 'desktop' }, reason: 'Aus dem Bericht von PayPal.' }));
        if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht eingelesen')}: ${detail}`);
        await this.#readTransactions(page);
        return { imported: lines.length, known: file.lines.length - lines.length };
      });
    });
  }

  /** Welcher Umsatz gemeint ist, wenn ein Teil davon privat sein soll. Beträge ohne Vorzeichen. */
  splittable(amounts: number[], fits: (line: BankLine) => boolean): { id: string; partCents: number; wholeCents: number; line: BankLine; /** Warum es so nicht geht. */ no?: string }[] {
    const remarks = this.#remarks.all();
    return this.#transactions.flatMap(({ transaction: t, match }) => {
      const wholeCents = Math.abs(restCents(t));
      // „Von den 100 € sind 15 € privat“ nennt auch den ganzen Betrag.
      const parts = amounts.length > 1 ? amounts.filter((a) => a !== Math.abs(t.cents) && a !== wholeCents) : amounts;
      const [partCents] = parts;
      if (t.state === 'assigned' || t.cents >= 0 || !fits(t) || parts.length !== 1 || partCents === undefined || partCents > wholeCents) return [];
      const no = remarks.get(t.id)?.settled ? bookedElsewhere : t.state === 'suggested' ? 'Lexware schlägt für diesen Umsatz selbst etwas vor. Lehne es dort erst ab, dann teile ich ihn auf.'
        : match?.kind === 'vouchers' ? `Dazu passt schon ein Beleg: ${match.message} Steckt der Teil auf dem Beleg, teile bitte den Beleg in Lexware auf.` : undefined;
      return [{ id: t.id, partCents, wholeCents, line: t, ...(no ? { no } : {}) }];
    });
  }

  /** `shownCents` ist der offene Betrag, den der Nutzer gesehen hat. */
  async splitPrivate(id: string, partCents: number, shownCents: number): Promise<void> {
    this.#mustMayWrite();
    this.#refusePrivate(privateAccount);
    await this.#split(id, shownCents, 'Du hast gesagt, dass dieser Teil privat ist.', [{ category: privateAccount, cents: partCents, as: 'privat' }]);
  }

  /** Bucht eine Kreditrate: erst die Zinsen, dann den Rest als Tilgung. */
  async splitLoan(id: string, interestCents: number, shownCents: number): Promise<void> {
    this.#mustMayWrite();
    if (interestCents <= 0 || interestCents >= shownCents) throw new Refused('changed', 'Die Zinsen sind nur ein Teil der Rate. Sag mir den Betrag bitte noch einmal.');
    await this.#split(id, shownCents, `Rate über ${euro(shownCents)}, davon ${euro(interestCents)} Zinsen, so von dir bestätigt.`, [{ category: loanAccounts.interest, cents: interestCents, as: 'Zinsen' }, { category: loanAccounts.repayment, cents: shownCents - interestCents, as: 'Tilgung' }]);
  }

  /** Bucht Teile einer Abbuchung nacheinander auf Kategorien. Beim ersten Problem hört er auf und sagt, was schon gebucht ist. */
  async #split(id: string, shownCents: number, reason: string, parts: { category: string; cents: number; as: string }[]): Promise<void> {
    const { live, logbook } = this.#tools, done: string[] = [], left = [...parts];
    let openNow = shownCents;
    await this.#safely(() => this.#atTransaction(async () => {
      if (left.length === 0) return;
      const row = this.#transactions.find((r) => r.transaction.id === id);
      if (!row) throw new Refused('settled', 'Den Umsatz habe ich nicht mehr vor mir. Lass mich die Umsätze bitte neu holen.');
      // Steht dieselbe Frage zweimal im Gespräch, bucht ein zweites Ja nicht noch einmal.
      if (row.transaction.state === 'assigned') throw new Refused('changed', 'Diese Zahlung ist inzwischen schon zugeordnet.');
      if (Math.abs(restCents(row.transaction)) !== openNow) throw new Refused('changed', 'Von dieser Zahlung ist inzwischen ein anderer Betrag offen. Sag es mir bitte noch einmal.');
      // Ist ein Teil schon gebucht, gehört der Rest dazu, auch wenn inzwischen ein Beleg zu ihm passt.
      const no = done.length === 0 && this.splittable([left[0]!.cents], (l) => l === row.transaction)[0]?.no;
      if (no) throw new Refused('changed', no);
      try {
        const page = await this.#openToWrite();
        for (let part = left[0]; part; part = left[0]) {
          const { category, cents, as } = part, { transaction } = row;
          const { outcome, detail } = await live.step('browser', `Ich buche ${euro(cents)} von ${transaction.name} als ${as}.`, () => assignCategory(page, logbook, { transaction, category, cents: -cents, reason, trigger: { kind: 'user', device: 'desktop' } }));
          if (outcome !== 'done') throw new Refused('notBooked', `${done.length > 0 ? `${as}: ` : ''}${missed(outcome, 'Nicht gebucht')}: ${detail}`);
          done.push(`${euro(cents)} ${as}`);
          left.shift();
          openNow -= cents;
          const openCents = restCents(transaction) + cents;
          const { openCents: _, ...line } = transaction;
          row.transaction = openCents === 0 ? { ...line, state: 'assigned' } : { ...line, state: 'partial', openCents };
        }
      } finally {
        // Zum Rest kann jetzt ein Beleg passen, der zum ganzen Betrag nicht gepasst hat.
        if (done.length > 0) await this.#afterwards(() => this.#rematch());
      }
    }), { goesOn: true }).catch((error: unknown) => {
      // Was schon gebucht ist, muss der Nutzer auch dann erfahren, wenn der Rest gar nicht erst anfing. Sonst sagt er denselben Satz noch einmal.
      if (done.length === 0 || (error instanceof Refused && error.code === 'halted')) throw error;
      throw new Refused('notBooked', `Gebucht sind erst ${done.join(' und ')}. ${explain(error)}`);
    });
  }

  /** Offene Abbuchungen, zu denen kein Beleg passt, die älteste zuerst. Wo Lexware selbst etwas vorschlägt, entscheidet der Nutzer dort. */
  withoutReceipt(fits: (line: BankLine) => boolean, /** Eingänge nur für Privates. Alles andere, was hereinkommt, ist erst einmal eine Einnahme. */ incoming = false): (BankLine & { id: string })[] {
    return this.#openPayments().flatMap(({ transaction: t, match }) => (t.state === 'open' && (incoming || t.cents < 0) && match?.kind !== 'vouchers' && fits(t) ? [t] : [])).sort((a, b) => a.date.localeCompare(b.date));
  }

  /** Bucht die Zahlungen, die der Nutzer gesehen und bestätigt hat, eine nach der anderen. Privates Geld, das hereinkam, ist eine Einlage. Beim ersten Problem hört er auf und sagt, wie weit er kam. */
  async bookTogether(ids: string[], wanted: string, reason = 'Du hast die Liste gesehen und zugestimmt.'): Promise<{ done: number; problem?: string }> {
    this.#mustMayWrite();
    this.#refusePrivate(wanted);
    const { live, logbook } = this.#tools, done = new Set<string>();
    try {
      await this.#safely(() => this.#atTransaction(async () => {
        const page = await this.#openToWrite();
        for (const id of ids.filter((i) => !done.has(i))) {
          live.mayContinue();
          const row = this.#bookable(id);
          const { transaction, match } = row;
          if (transaction.cents > 0 && wanted !== privateAccount) throw new Refused('changed', `${transaction.name} vom ${german(transaction.date)} ist ein Eingang. Ohne Beleg buche ich davon nur Privates.`);
          const category = transaction.cents > 0 ? privateCash.in : wanted;
          // Seit der Frage kann der Beleg dazu gekommen sein.
          if (match?.kind === 'vouchers') throw new Refused('changed', `Zu ${transaction.name} vom ${german(transaction.date)} passt inzwischen ein Beleg. Sieh dir die Zahlung bitte bei den Umsätzen an.`);
          const { outcome, detail } = await live.step('browser', `Ich buche ${transaction.name} vom ${german(transaction.date)} als ${category}.`, () => assignCategory(page, logbook, { transaction, category, reason, trigger: { kind: 'user', device: 'desktop' } }));
          if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht gebucht')}: ${transaction.name} vom ${german(transaction.date)}. ${detail}`);
          row.transaction = { ...transaction, state: 'assigned' };
          delete row.match;
          done.add(id);
        }
      }), { goesOn: true });
    } catch (error) {
      return { done: done.size, problem: explain(error) };
    }
    return { done: done.size };
  }

  /** Was davon noch zu buchen ist. Die andere Seite einer Umbuchung kann längst gebucht sein, auch von jemand anderem. */
  #toBook(ids: string[]): string[] {
    const open = new Set(this.#openPayments().map((r) => r.transaction.id));
    return ids.filter((id) => open.has(id));
  }

  async #bookSides(page: Page, ids: string[], reason: string): Promise<void> {
    const { live, logbook } = this.#tools;
    let booked = '';
    for (const id of ids) {
      const row = this.#bookable(id), { transaction } = row;
      if (transaction.state === 'assigned') continue;
      live.mayContinue();
      const { outcome, detail } = await live.step('browser', `Ich buche ${transaction.name} vom ${german(transaction.date)} als ${transitAccount}.`, () => assignCategory(page, logbook, { transaction, category: transitAccount, reason, trigger: { kind: 'user', device: 'desktop' } }));
      if (outcome !== 'done') throw new Refused('notBooked', `${booked}${missed(outcome, 'Nicht gebucht')}: ${transaction.name} vom ${german(transaction.date)} auf „${transaction.account}“. ${detail}`);
      row.transaction = { ...transaction, state: 'assigned' };
      delete row.match;
      booked = `Die Seite auf „${transaction.account}“ ist gebucht, die andere noch nicht. `;
    }
  }

  /** Umbuchungen, die der Nutzer meinen kann. Ohne Betrag die erkannten, mit Betrag auch solche, denen man es nicht ansieht. `ids` sind die Seiten, die noch zu buchen sind. */
  transits(amounts: number[], fits: (line: BankLine) => boolean, cash?: { direction?: 'out' | 'in' }): Transfer[] {
    const all = this.#transactions.map((r) => r.transaction), seen = new Set<string>();
    return this.#openPayments().flatMap(({ transaction: t, match }): Transfer[] => {
      const known = match && 'partner' in match ? match : undefined;
      if (seen.has(t.id) || t.state === 'partial' || (amounts.length === 0 ? !known : !amounts.includes(Math.abs(t.cents)))) return [];
      if (cash) return known || !fits(t) || (cash.direction && (cash.direction === 'out') !== t.cents < 0) ? [] : [{ ids: [t.id], lines: [t], ...taken(match) }];
      const other = known ? all.find((o) => o.id === known.partner) : otherSide(all, t);
      const lines = (other ? [t, other] : [t]).sort((a, b) => a.cents - b.cents);
      if (!lines.some(fits)) return [];
      for (const { id } of lines) seen.add(id);
      return [{ ids: this.#toBook(lines.map((l) => l.id)), lines, ...(other ? {} : taken(match)) }];
    });
  }

  /** Einträge im Kassenbuch, die noch zu keiner anderen Bewegung auf der Bank gehören. Sonst fehlte bei zwei gleich hohen Einzahlungen die zweite in der Kasse. */
  async #freeInCash<E extends { date: string; cents: number }>(page: Page, bank: Transaction, entries: E[]): Promise<E[]> {
    const free = [...entries];
    for (const { transaction: t } of this.#transactions) {
      const mine = free.filter((e) => e.cents === -t.cents && near(e, t)).sort((a, b) => Math.abs(Date.parse(a.date) - Date.parse(t.date)) - Math.abs(Date.parse(b.date) - Date.parse(t.date)))[0];
      if (!mine || t.id === bank.id || t.state !== 'assigned') continue;
      // Derselbe Betrag kann auch eine bezahlte Rechnung sein. Woran er hängt, weiß nur Lexware.
      const at = await this.#tools.live.step('browser', `Ich sehe nach, was an der Zahlung vom ${german(t.date)} hängt.`, () => readAssignments(page, t));
      if (at.some((a) => a.startsWith(transitAccount))) free.splice(free.indexOf(mine), 1);
    }
    return free;
  }

  /** Ob die andere Seite schon im Kassenbuch steht. Kam auf der Bank etwas weniger an, als aus der Kasse ging, nennt er den Betrag der Kasse. */
  async cashSide(id: string): Promise<{ date: string; cents: number } | undefined> {
    this.#mustMayWrite();
    const { transaction } = this.#payment(id);
    return this.#safely(() => this.#atTransaction(async () => {
      const page = await this.#openToWrite();
      const entries = await this.#tools.live.step('browser', 'Ich sehe im Kassenbuch nach.', () => readCash(page));
      return cashSideOf(transaction, await this.#freeInCash(page, transaction, entries.filter(inTransit)));
    }));
  }

  /** Bucht bestätigte Umbuchungen, eine nach der anderen. Mit `enterCash` trägt er die andere Seite zuerst in die Kasse ein: Reicht dort das Geld nicht, bleibt auch die Bank offen. */
  async bookTransits(transfers: string[][], enter: boolean): Promise<{ done: number; problem?: string }> {
    this.#mustMayWrite();
    const { live, logbook, api } = this.#tools, inCash = new Set<string[]>();
    let done = 0;
    try {
      await this.#safely(() => this.#atTransaction(async () => {
        const page = await this.#openToWrite();
        for (const ids of transfers.slice(done)) {
          const { transaction } = this.#bookable(ids[0]!);
          if (enter && transaction.state !== 'assigned' && !inCash.has(ids)) {
            const { date } = transaction, cents = -transaction.cents;
            const there = await live.step('browser', 'Ich sehe im Kassenbuch nach.', () => readCash(page));
            if (!(await this.#freeInCash(page, transaction, there.filter((e) => inTransit(e) && e.cents === cents && e.date === date))).length) {
              live.mayContinue();
              const { outcome, detail } = await live.step('browser', `Ich trage ${euro(cents)} ins Kassenbuch ein.`, () => enterCash(page, api, logbook, { date, cents, trigger: { kind: 'user', device: 'desktop' }, for: { category: transitAccount, note: cents > 0 ? 'Vom Bankkonto in die Kasse' : 'Aus der Kasse auf das Bankkonto' } }));
              if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht in die Kasse eingetragen', 'ob es in der Kasse steht')}: ${detail}`);
              inCash.add(ids);
            }
          }
          await this.#bookSides(page, ids, 'Du hast gesagt, dass es eine Umbuchung ist.');
          done++;
        }
      }), { goesOn: true });
    } catch (error) {
      return { done, problem: explain(error) };
    }
    return { done };
  }

  /** Sucht die Zahlung und ihre Rückzahlung. Hängt an der Zahlung schon etwas, sieht er in Lexware nach, was. */
  async planReturn(kind: ReturnKind, amounts: number[], fits: (line: BankLine) => boolean): Promise<Exclude<ReturnFound<Transaction>, { plan: unknown }> | { plan: ReturnPlan<Transaction>; /** Was vorher zu lösen ist. */ was: string[]; /** Die Zahlung selbst ist schon richtig gebucht, nur die Rückzahlung fehlt. */ onlyBack: boolean }> {
    const found = planReturn({ all: this.#transactions.map((r) => r.transaction), entries: this.#entries, matched: new Set(this.#transactions.flatMap((r) => (r.match?.kind === 'vouchers' ? [r.transaction.id] : []))), kind, amounts, fits });
    if (!('plan' in found)) return found;
    const { plan } = found, { first, back } = plan, marked = this.#marked();
    if ([first, back].some((t) => t && marked.some((m) => m.id === t.id && m.settled))) return { no: bookedElsewhere };
    if (first.state !== 'assigned') return { plan, was: [], onlyBack: false };
    const was = await this.viewAssigned(first.id);
    if (alreadyPassed(was, plan)) return { plan, was: [], onlyBack: true };
    if (plan.chargeback && Math.abs(back!.cents) >= Math.abs(first.cents)) return { plan, was, onlyBack: false };
    return { no: `Die Zahlung ${first.name} vom ${german(first.date)} über ${euro(first.cents)} ist schon zugeordnet: ${was.join('; ')}. War es eine Rücklastschrift, sag es mir bitte mit diesem Wort. Gab es für das Geld eine Gutschrift, gehört die Rückzahlung zu ihr.` };
  }

  /** Bucht, was der Nutzer gesehen und bestätigt hat. Beim ersten Problem hört er auf. Derselbe Satz noch einmal macht danach dort weiter. */
  async bookReturn({ plan: { first, back, voucher, feeCents }, was, onlyBack }: { plan: ReturnPlan<Transaction>; was: string[]; onlyBack: boolean }): Promise<void> {
    this.#mustMayWrite();
    const { live, logbook, api } = this.#tools;
    const trigger = { kind: 'user', device: 'desktop' } as const, reason = 'Du hast gesagt, dass dieses Geld zurückging oder zu viel war.';
    await this.#safely(() => this.#atTransaction(async () => {
      for (const t of [first, ...(back ? [back] : [])]) if (!isDeepStrictEqual(this.#bookable(t.id).transaction, t)) throw new Refused('changed', 'Diese Umsätze haben sich inzwischen geändert. Sag es mir bitte noch einmal.');
      let done = '';
      const must = ({ outcome, detail }: Assigned, what: string) => {
        if (outcome !== 'done') throw new Refused('notBooked', `${done}${missed(outcome, 'Nicht gebucht')}: ${detail}`);
        done += `${what} `;
      };
      const now = (id: string) => this.#payment(id);
      const book = async (id: string, category: string, cents = restCents(now(id).transaction)) => {
        const row = now(id), { transaction } = row, { openCents: _, ...line } = transaction, openCents = restCents(transaction) - cents;
        live.mayContinue();
        must(await live.step('browser', `Ich buche ${euro(cents)} von ${transaction.name} als ${category}.`, () => assignCategory(page, logbook, { transaction, category, cents, reason, trigger })), `${euro(cents)} vom ${german(transaction.date)} sind als ${category} gebucht.`);
        row.transaction = openCents === 0 ? { ...line, state: 'assigned' } : { ...line, state: 'partial', openCents };
      };
      const page = await this.#openToWrite();
      try {
        if (was.length > 0) {
          must(await live.step('browser', `Ich löse die Zuordnung der Zahlung ${first.name}.`, () => releaseTransaction(page, logbook, { transaction: first, was, reason, trigger })), 'Die Zuordnung der Zahlung ist gelöst.');
          now(first.id).transaction = { ...first, state: 'open' };
        }
        if (voucher) {
          const openCents = first.cents - Math.sign(first.cents) * voucher.openCents!;
          must(await live.step('browser', `Ich verknüpfe ${first.name} mit dem Beleg ${voucher.number ?? ''}.`, () => assignTransaction(page, api, logbook, { transaction: first, voucherIds: [voucher.id], overCents: Math.abs(openCents), mayContinue: () => live.mayContinue(), reason, trigger })), `Der Beleg ${voucher.number ?? ''} ist bezahlt.`);
          now(first.id).transaction = { ...first, state: 'partial', openCents };
        }
        // Ohne Rückzahlung bleibt der Mehrbetrag offen: Behält der Nutzer ihn, gehört er woandershin.
        if (!onlyBack && (back || !voucher)) await book(first.id, passAccount);
        if (back) {
          if (feeCents > 0) await book(back.id, passAccount, back.cents + feeCents);
          await book(back.id, feeCents > 0 ? feeAccount : passAccount);
        }
      } catch (error) {
        // Was schon gebucht ist, muss der Nutzer auch dann erfahren, wenn ein späterer Schritt gar nicht erst anfing.
        if (!done || error instanceof Refused || error instanceof Stopped || error instanceof NotSignedIn) throw error;
        throw new Refused('notBooked', `${done}${explain(error)}`);
      } finally {
        await this.#afterwards(() => this.#reload());
      }
    }));
  }

  planPayout(wanted: Omit<Parameters<typeof planPayout<Transaction>>[0], 'all' | 'entries'>): PayoutFound<Transaction> {
    const found = planPayout({ all: this.#transactions.map((r) => r.transaction), entries: this.#entries, ...wanted }), payout = 'plan' in found ? found.plan.payout : 'payout' in found ? found.payout : undefined;
    return payout && this.#marked().some((m) => m.id === payout.id && m.settled) ? { no: bookedElsewhere } : found;
  }

  /** Ordnet eine Sammelauszahlung allen Belegen auf einmal zu, so wie der Nutzer es gesehen und bestätigt hat. */
  async bookPayout({ payout, entries, feeCents }: PayoutPlan<Transaction>, tax: FeeTax): Promise<void> {
    this.#mustMayWrite();
    const { live, logbook, api } = this.#tools;
    await this.#safely(() => this.#atTransaction(async () => {
      if (!isDeepStrictEqual(this.#bookable(payout.id).transaction, payout)) throw new Refused('changed', 'Die Auszahlung hat sich inzwischen geändert. Sag es mir bitte noch einmal.');
      const page = await this.#openToWrite();
      const reason = `Du hast gesagt, dass diese Belege in der Auszahlung stecken.${feeCents > 0 ? ` ${euro(feeCents)} hat der Anbieter als Gebühr einbehalten, ${tax === 'with' ? 'mit' : 'ohne'} Steuer.` : ''}`;
      try {
        const { outcome, detail } = await live.step('browser', `Ich ordne ${payout.name} ${count(entries.length, 'Beleg', 'Belegen')} zu.`, () => assignTransaction(page, api, logbook, { transaction: payout, voucherIds: entries.map((e) => e.id), fee: { cents: feeCents, tax }, mayContinue: () => live.mayContinue(), reason, trigger: { kind: 'user', device: 'desktop' } }));
        if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht gebucht')}: ${detail}`);
        const { openCents: _, ...line } = payout;
        this.#payment(payout.id).transaction = { ...line, state: 'assigned' };
      } finally {
        await this.#afterwards(() => this.#reload());
      }
    }));
  }

  /** Eingangsbelege, die der Nutzer meinen kann. Unter einem Sammelkontakt steht der echte Name nur im Logbuch, und die Belegliste hinkt einer Buchung etwas nach. */
  receiptsLike(fits: (entry: Entry, alsoCalled: string) => boolean): Entry[] {
    const called = new Map<string, string>();
    for (const e of this.#log()) if ('voucherId' in e) called.set(e.voucherId, e.subject);
    return this.#entries.filter((e) => isExpense(e.type) && (settledStates.includes(e.status) || called.has(e.id)) && fits(e, [...bothWays(e.name).slice(1), called.get(e.id) ?? ''].join(' ').trim()));
  }

  /** Alles aus der Belegliste, was der Nutzer meinen kann, der neueste Beleg zuerst. Lexware liefert in der Reihenfolge des Anlegens, das entscheidet bei gleichem Tag. */
  documentsLike(fits: (entry: Entry, alsoCalled: string) => boolean): Entry[] {
    const called = this.#called();
    return this.#entries.filter((e) => e.status !== 'blank' && fits(e, [...bothWays(e.name).slice(1), called.get(e.id) ?? ''].join(' ').trim())).toReversed().sort((a, b) => (b.date ?? b.created).localeCompare(a.date ?? a.created));
  }

  transactionsLike(fits: (line: BankLine) => boolean): (BankLine & { id: string })[] {
    return this.#transactions.map((r) => r.transaction).filter(fits).sort((a, b) => b.date.localeCompare(a.date));
  }

  /** Die Positionen eines Belegs an einen Kunden. */
  async soldItems(id: string): Promise<string[]> {
    const entry = this.#entries.find((e) => e.id === id);
    return entry ? this.#safely(() => readSold(this.#tools.api, entry)) : [];
  }

  async viewDocument(id: string): Promise<DocumentView> {
    const entry = await this.#entry(id);
    // Gleich danach fragt die Oberfläche nach der Datei. Dafür noch einmal nachzulesen, ließe den Nutzer warten.
    this.#details = { id, reading: readDetails(this.#tools.api, entry) };
    const { files, shares: parts, why, preview } = await this.#details.reading;
    const { name, type, status, number, date, due, grossCents, openCents } = entry;
    // Lexware hält den Betrag eines ungebuchten Belegs für Euro. Was darauf gelesen wurde, ist genauer.
    const row = this.#asked().get(id) ?? this.#receipts.get(id), read = status === 'unchecked' ? row : undefined;
    return {
      id, title: name || row?.supplier || 'Ohne Namen', type: typeName(type), state: stateName(status), ...(number ? { number } : {}), ...(date ? { date } : {}), ...(due ? { due } : {}), grossCents: read?.grossCents ?? grossCents, ...(read?.foreign ? { foreign: read.foreign } : status === 'unchecked' && read?.grossCents === undefined && grossCents > 0 ? { foreign: storedAmount(entry) } : {}), ...(openCents ? { openCents } : {}),
      shares: parts, files: files.length, ...(why ? { why } : {}), ...(preview ? { preview } : {}),
    };
  }

  async documentFile(id: string, index: number): Promise<ViewedFile> {
    const entry = await this.#entry(id);
    const files = this.#details?.id === id ? (await this.#details.reading).files : await readFiles(this.#tools.api, entry);
    const file = files[index];
    if (!file) throw new Refused('file', 'Diese Datei gibt es an dem Beleg nicht mehr.');
    const known = this.#viewed.get(file);
    if (known) return known;
    const loading = readFileOf(this.#tools.api, entry, file);
    this.#viewed.set(file, loading);
    loading.catch(() => { this.#viewed.delete(file); });
    const oldest = this.#viewed.keys().next().value;
    if (this.#viewed.size > 8 && oldest !== undefined) this.#viewed.delete(oldest);
    return loading;
  }

  /** Ein eben angelegter Beleg fehlt in der gelesenen Liste. Deshalb liest er sie noch einmal, bevor er aufgibt. */
  async #entry(id: string): Promise<Entry> {
    const find = () => this.#entries.find((e) => e.id === id);
    if (!find()) await this.#refresh();
    const entry = find();
    if (!entry) throw new Refused('settled', 'Diesen Beleg finde ich in Lexware nicht. Ist er ganz neu, versuch es bitte in einer Minute noch einmal. Sonst wurde er vielleicht gelöscht.');
    return entry;
  }

  /** Unter einem Sammelkontakt steht der echte Name nur im Logbuch oder auf dem gelesenen Beleg. */
  #called(): Map<string, string> {
    const called = new Map([...this.#receipts.values()].map((r) => [r.id, r.supplier]));
    for (const e of this.#log()) if ('voucherId' in e) called.set(e.voucherId, e.subject);
    return called;
  }

  async planRebook(entry: Entry, category: string, meal?: Meal): Promise<RebookPlan> {
    const { api, texts } = this.#tools;
    return this.#safely(() => planRebook(api, entry, category, { ...(meal ? { meal } : {}), text: texts.ofVoucher(entry.id) ?? '' }));
  }

  async rebook(plan: RebookPlan, text: string): Promise<void> {
    this.#mustMayWrite();
    const { live, api, logbook } = this.#tools;
    await this.#safely(async () => {
      try {
        const { outcome, detail } = await live.step('local', `Ich buche ${plan.supplier} auf ${plan.to} um.`, () => rebook(api, logbook, plan, text));
        this.#shares.forget(plan.voucherId);
        if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht umgebucht', 'ob umgebucht')}: ${detail}`);
        const row = this.#receipts.get(plan.voucherId);
        if (row) this.#receipts.set(row.id, { ...row, shares: row.shares.map((s) => ({ ...s, category: plan.to })), reason: 'Von dir umgebucht.' });
        // Eine offene Rückfrage zu diesem Beleg ist damit beantwortet.
        this.#tools.questions.drop(plan.voucherId);
      } finally {
        live.send({ type: 'changed', what: ['overview', 'questions', 'receipts', 'log'] });
      }
    });
  }

  /** Holt die BWA als PDF. Liest nur. */
  async fetchBwa(period: BwaPeriod): Promise<Bwa> {
    const { inbox, readFile } = this.#tools;
    return this.#inWindow(`Ich hole die BWA für ${period.label}.`, (page) => saveBwa(page, period, { folder: join(inbox, reportFolder), readFile }));
  }

  /** Sieht nach, was Lexware aus einem Dauerbeleg macht. Speichert nichts. */
  async planStanding(wish: StandingWish): Promise<StandingPlan> {
    return this.#inWindow(`Ich fülle den Dauerbeleg für ${wish.supplier} probeweise aus.`, (page) => planStanding(page, wish));
  }

  async draftStanding(plan: StandingPlan): Promise<void> {
    this.#mustMayWrite();
    const { live, logbook, today } = this.#tools;
    try {
      const { outcome, detail } = await this.#inWindow(`Ich lege den Dauerbeleg für ${plan.supplier} als Entwurf an.`, (page) => draftStanding(page, logbook, plan, { kind: 'user', device: 'desktop' }, today()));
      if (outcome !== 'done') throw new Refused('notCreated', outcome === 'failed' ? `Der Dauerbeleg ist nicht angelegt: ${detail}` : `Unklar, ob es geklappt hat: ${detail} Sieh bitte in Lexware bei den Dauerbelegen nach.`);
    } finally {
      live.send({ type: 'changed', what: ['overview', 'log'] });
    }
  }

  setTaxNumber(number: string): void { this.#tools.permissions.taxNumber = number; }

  /** Welche offenen Belege zu überweisen sind. Liest nur. */
  async planTransfers(name?: string): Promise<{ rows: TransferRow[]; left: number }> {
    const { live, checkReading } = this.#tools;
    checkReading();
    return this.#safely(async () => {
      await this.#refresh();
      return live.step('local', 'Ich sehe nach, welche Belege noch zu überweisen sind.', () => this.#planTransfers(name));
    });
  }
  /** Die Abbuchung, die zu einem offenen Beleg passt. Was schon abgebucht ist, soll niemand ein zweites Mal überweisen, auch wenn die Zahlung noch nicht zugeordnet ist. */
  #debitFor(voucherId: string): Transaction | undefined {
    return this.#transactions.find(({ transaction: t, match }) => t.state !== 'assigned' && t.cents < 0 && match?.kind === 'vouchers' && match.ids.includes(voucherId))?.transaction;
  }
  #debitOf(voucherId: string): Pick<QuestionRow, 'debit'> {
    const line = this.#debitFor(voucherId);
    return line ? { debit: { date: line.date, cents: Math.abs(line.cents) } } : {};
  }
  async #planTransfers(name?: string): Promise<{ rows: TransferRow[]; left: number }> {
    const { rows, left } = await this.#planEach(name);
    return { left, rows: rows.map((r) => {
      const { plan } = r, line = this.#debitFor(r.voucherId);
      if (plan.action === 'none') return r;
      if (line) return { ...r, plan: { action: 'none', why: `Dazu passt schon die Abbuchung vom ${german(line.date)} über ${euro(Math.abs(line.cents))}. Ordne sie erst zu.` } };
      // Was sonst abgebucht wird, überweist der Nutzer womöglich doppelt. Nur seine eigene Regel wiegt schwerer.
      const last = plan.action === 'prepare' && !plan.byRule ? this.#lastDebit(r.voucherId) : undefined;
      return last ? { ...r, plan: { action: 'ask', why: [`Der Lieferant bucht sonst ab, zuletzt am ${german(last.date)}. Zu diesem Beleg finde ich keine Abbuchung. Frag dort nach, bevor du überweist.`] } } : r;
    }) };
  }
  /** Die jüngste Lastschrift dieses Lieferanten aus den letzten Monaten. */
  #lastDebit(voucherId: string): Transaction | undefined {
    const entry = this.#entries.find((e) => e.id === voucherId), since = shiftDay(this.#tools.today(), -100);
    return entry && this.#transactions.map((r) => r.transaction).filter((t) => t.cents < 0 && t.date >= since && /lastschrift/i.test(t.purpose) && sameParty(t, entry)).sort((a, b) => b.date.localeCompare(a.date))[0];
  }
  #planEach(name?: string): Promise<{ rows: TransferRow[]; left: number }> {
    const { api, rules, logbook, texts, readFile, today, live, permissions } = this.#tools;
    return planTransfers({ api, rules, logbook, texts, readFile, today: today() }, this.#entries, { ownName: this.#company, name, taxNumber: permissions.taxNumber, mayContinue: () => live.mayContinue() });
  }

  /** Bereitet vor, was der Nutzer bestätigt hat, und sagt zu jedem Beleg, bei dem es nicht ging, warum. */
  async prepareTransfers(orders: TransferOrder[]): Promise<{ done: number; problems: string[] }> {
    this.#mustMayWrite();
    const { api, logbook, live } = this.#tools, problems: string[] = [], ready = new Set<string>();
    try {
      await this.#inWindow(orders.length === 1 ? `Ich bereite die Überweisung an ${orders[0]!.supplier} vor.` : `Ich bereite ${orders.length} Überweisungen vor.`, (page) => {
        // Nach einer Störung kommt nur noch dran, was fehlt. Was davon nicht geht, sagt der letzte Anlauf.
        problems.length = 0;
        return prepareEach(page, api, logbook, orders.filter((o) => !ready.has(o.voucherId)).map((order) => ({ order, trigger: { kind: 'user', device: 'desktop' }, reason: 'Von dir bestätigt.' })), () => live.mayContinue(), ({ voucherId, supplier }, { outcome, detail }) => {
          if (outcome === 'done') ready.add(voucherId);
          else problems.push(outcome === 'failed' ? `${supplier}: ${detail}` : `${supplier}: Unklar, ob es geklappt hat. ${detail} Sieh bitte in Lexware am Beleg nach.`);
        });
      }, { goesOn: true });
    } catch (error) {
      if (ready.size + problems.length === 0) throw error;
      problems.push(explain(error));
    } finally {
      live.send({ type: 'changed', what: ['overview', 'log'] });
    }
    return { done: ready.size, problems };
  }

  /** Im Takt bereitet er nur vor, was eine Regel des Nutzers ausdrücklich immer verlangt. Was dabei nicht ging, sagt er einmal und versucht es erst nach einem Neustart wieder. */
  async #transfersByRule(page: Page): Promise<void> {
    const { rules, live, api, logbook } = this.#tools;
    const stored = rules.list();
    if (!stored.some(({ rule }) => rule.type === 'transfer' && rule.prepare === 'always')) return;
    const { rows } = await this.#planTransfers();
    const jobs = byRule(rows, stored.map((r) => r.rule)).flatMap((row): TransferJob[] => {
      const { plan } = row;
      if (plan.action !== 'prepare' || this.#notTransferred.has(row.voucherId)) return [];
      const used = stored.filter(({ rule }) => rule.type === 'transfer' && plan.why.includes(rule.text)).map(({ id, version, rule }) => ({ id, version, text: rule.text }));
      return [{ order: { ...row, transfer: plan.transfer }, trigger: { kind: 'rule', rules: used }, reason: plan.why }];
    });
    await prepareEach(page, api, logbook, jobs, () => live.mayContinue(), ({ voucherId, supplier, transfer }, { outcome, detail }) => {
      if (outcome !== 'done') this.#notTransferred.add(voucherId);
      live.note('local', outcome === 'done' ? `${supplier}: Überweisung über ${euro(transfer.cents)} vorbereitet. Übermitteln musst du sie selbst.` : `${supplier}: ${detail}`, outcome === 'done' ? 'done' : 'failed');
    });
  }
  readonly #notTransferred = new Set<string>();

  /** Jede Änderung auf ein Ja des Nutzers: Sie scheitert mit einem Satz für ihn, wenn sie nicht nachweislich geklappt hat, und danach lädt die Oberfläche neu, was sich geändert haben kann. */
  async #change(what: Extract<LiveEvent, { type: 'changed' }>['what'], work: () => Promise<{ outcome: string; detail: string }>, not: string, unclear = (detail: string) => `Unklar, ob es geklappt hat: ${detail}`): Promise<void> {
    this.#mustMayWrite();
    try {
      const { outcome, detail } = await work();
      if (outcome !== 'done') throw new Refused('notBooked', outcome === 'failed' ? `${not}: ${detail}` : unclear(detail));
    } finally {
      this.#tools.live.send({ type: 'changed', what });
    }
  }

  /** `rebuilt`: Diese Seite ist auch im Übungsbetrieb nachgebaut. */
  async #inWindow<T>(text: string, work: (page: Page) => Promise<T>, { rebuilt = false, goesOn = false, after }: { rebuilt?: boolean; goesOn?: boolean; after?: () => Promise<void> } = {}): Promise<T> {
    const { live, practice } = this.#tools;
    if (practice && !rebuilt) throw new Refused('practice', 'Das gibt es im Übungsbetrieb nicht, denn hier ist alles erfunden.');
    return this.#safely(async () => {
      try {
        const page = await this.#tools.page();
        await this.#checkAccount(page);
        await this.#settleInWindow(page);
        return await live.step('browser', text, () => work(page));
      } catch (error) {
        if (error instanceof NotSignedIn) this.#signedIn = false;
        throw error;
      }
    }, { goesOn, ...(after ? { after } : {}) });
  }

  /** Umsätze, an denen schon etwas hängt. */
  assignedTo(fits: (line: BankLine & { id: string }) => boolean): (BankLine & { id: string })[] {
    return this.#transactions.flatMap(({ transaction: t }) => (['assigned', 'partial'].includes(t.state) && fits(t) ? [t] : []));
  }

  /** Sieht in Lexware nach, was an dem Umsatz hängt. Liest nur. */
  async viewAssigned(id: string): Promise<string[]> {
    const { live } = this.#tools;
    return this.#safely(() => this.#atTransaction(async () => {
      const { transaction } = this.#payment(id);
      const page = await this.#tools.page();
      await this.#checkAccount(page);
      return live.step('browser', `Ich sehe nach, was an der Zahlung ${transaction.name} hängt.`, () => readAssignments(page, transaction));
    }));
  }

  /** Ob diese Zahlung zu diesen Belegen gehen kann, was danach offen bleibt und was als Skonto gilt. */
  planLink(id: string, voucherIds: string[], discount = false): LinkPlan | { no: string } {
    const { transaction } = this.#payment(id), cents = restCents(transaction), paid = Math.abs(cents);
    if (transaction.state === 'assigned') return { no: 'Diese Zahlung ist schon zugeordnet. Soll sie zu einem anderen Beleg, löse ich zuerst die Zuordnung.' };
    if (this.#remarks.all().get(id)?.settled) return { no: bookedElsewhere };
    const ids = [...new Set(voucherIds)], one = ids.length === 1;
    let open = 0, billed = false, credited = false;
    for (const voucherId of ids) {
      const entry = this.#entries.find((e) => e.id === voucherId);
      if (!entry) throw new Refused('changed', 'Diesen Beleg finde ich in Lexware nicht mehr.');
      const which = one ? 'Dieser Beleg' : `Der Beleg ${entry.number ?? entry.name}`;
      if (entry.status === 'unchecked') return { no: `${which} ist noch nicht gebucht. Buch ihn zuerst, dann ordne ich die Zahlung zu.` };
      const credit = !one && creditTypes(cents).includes(entry.type);
      if (!credit && entry.type !== 'purchaseinvoice' && !['invoice', 'salesinvoice'].includes(entry.type)) return { no: 'Zu dieser Art Beleg kann ich keine Zahlung zuordnen.' };
      if (!credit && (entry.type === 'purchaseinvoice') !== cents < 0) return { no: cents < 0 ? `Mit dieser Zahlung hast du ${euro(paid)} ausgegeben. ${which} ist aber eine Rechnung, die dein Kunde bezahlt. Welchen Beleg von einem Lieferanten hast du damit bezahlt? War es eine Rückzahlung an den Kunden, sag mir bitte, wofür.` : `Mit dieser Zahlung hast du ${euro(paid)} bekommen. ${which} ist aber eine Rechnung, die du selbst bezahlst. Welche Rechnung hat dein Kunde damit bezahlt? War es eine Erstattung vom Lieferanten, sag mir bitte, wofür.` };
      if (!entry.openCents) return { no: `${which} ist schon ${credit ? 'verrechnet' : 'bezahlt'}.` };
      open += credit ? -entry.openCents : entry.openCents;
      if (credit) credited = true; else billed = true;
    }
    if (!billed) return { no: 'Gutschriften allein kann ich dieser Zahlung nicht zuordnen. Nenn mir auch die Rechnung, mit der sie verrechnet sind.' };
    const missing = open - paid;
    if (credited && missing !== 0) return { no: `Rechnungen und Gutschriften ergeben zusammen ${euro(open)}, gezahlt wurden ${euro(paid)}. Verrechnen kann ich sie nur, wenn es genau aufgeht.` };
    if (missing < 0) {
      if (transaction.state === 'open') return { leftCents: 0, discountCents: 0, overCents: -missing };
      return { no: `${one ? 'Am Beleg' : 'An diesen Belegen'} sind nur ${euro(open)} offen, gezahlt wurden ${euro(paid)}. ${transaction.state === 'partial' ? 'Von der Zahlung ist schon ein Teil zugeordnet. Nenn mir alle Belege, die den Rest genau ergeben.' : 'Lexware schlägt für diesen Umsatz selbst etwas vor. Lehne es dort erst ab, dann ordne ich einen Teil zu.'}` };
    }
    if (missing === 0) return { leftCents: 0, discountCents: 0 };
    if (!one) return { no: `Zusammen sind ${euro(open)} offen, gezahlt wurden ${euro(paid)}. Mehrere Belege kann ich nur zuordnen, wenn es genau aufgeht.` };
    if (transaction.state === 'partial') return { no: 'Von dieser Zahlung ist schon ein Teil zugeordnet. Den Rest ordne bitte in Lexware selbst zu.' };
    const usual = missing <= open * maxDiscount, returned = returnedFor(this.#entries.find((e) => e.id === voucherIds[0])!, [transaction]);
    if (!discount) return { leftCents: missing, discountCents: 0, ...(usual && !returned ? { maybeDiscount: true as const } : {}) };
    if (!usual) return { no: `Es fehlen ${euro(missing)} von ${euro(open)}. Das ist mehr, als bei Skonto üblich ist. Steckt noch ein Guthaben oder eine Gutschrift darin? Ich kann die Zahlung als Teilzahlung zuordnen, dann bleibt der Rest offen. Skonto und Guthaben zusammen ordnest du bitte in Lexware selbst zu.` };
    return { leftCents: 0, discountCents: missing };
  }

  /** Ordnet eine Zahlung den Belegen zu, die der Nutzer genannt hat. `shown` hat er vor seinem Ja gelesen. */
  async linkPayment(id: string, voucherIds: string[], shown: LinkPlan): Promise<void> {
    this.#mustMayWrite();
    await this.#safely(() => this.#atTransaction(async () => {
      const plan = this.planLink(id, voucherIds, shown.discountCents > 0);
      if ('no' in plan || plan.leftCents !== shown.leftCents || plan.discountCents !== shown.discountCents || plan.overCents !== shown.overCents) throw new Refused('changed', 'no' in plan ? plan.no : 'Am Beleg hat sich inzwischen etwas geändert. Frag mich bitte noch einmal.');
      const row = this.#payment(id);
      row.match = { kind: 'vouchers', ids: [...new Set(voucherIds)], sure: false, ...(plan.leftCents > 0 ? { partial: true as const } : {}), ...(plan.discountCents > 0 ? { discountCents: plan.discountCents } : {}), ...(plan.overCents ? { overCents: plan.overCents } : {}), message: `Du hast gesagt, dass sie zusammengehören.${plan.discountCents > 0 ? ` ${euro(plan.discountCents)} sind Skonto.` : ''}` };
      const { outcome, detail } = await this.#link(await this.#openToWrite(), row, 'user');
      if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht zugeordnet')}: ${detail}`);
    }));
  }

  /** Löst, was der Nutzer gesehen und bestätigt hat. */
  async release(id: string, was: string[]): Promise<void> {
    this.#mustMayWrite();
    const { live, logbook } = this.#tools;
    await this.#safely(() => this.#atTransaction(async () => {
      const row = this.#payment(id);
      const { transaction } = row;
      const page = await this.#openToWrite();
      const { outcome, detail } = await live.step('browser', `Ich löse die Zuordnung der Zahlung ${transaction.name}.`, () => releaseTransaction(page, logbook, { transaction, was, reason: 'Du hast gesagt, dass die Zuordnung nicht stimmt.', trigger: { kind: 'user', device: 'desktop' } }));
      if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht gelöst')}: ${detail}`);
      const { openCents: _, ...line } = transaction;
      row.transaction = { ...line, state: 'open' };
      // „Wieder offen“ gilt dann auch hier, selbst wenn er sie früher abgehakt hatte.
      const remark = this.#remarks.all().get(id);
      if (remark?.settled) { if (remark.text) this.#remarks.put(id, { ...remark, settled: false }); else this.#remarks.remove(id); }
      // Die Belege warten jetzt wieder auf eine Zahlung.
      await this.#afterwards(() => this.#reload());
    }));
  }

  /** Fremde Empfänger auf angesehenen Belegen und Namen an ausgeblendeten Umsätzen. */
  readonly #strangers = new Set<string>();
  /** Fallstricke auf angesehenen Belegen: Handwerker ohne Freistellung, Hotels im Ausland, bloße PDF-Rechnungen. */
  readonly #onReceipts = new Map<string, Pitfall>();
  /** Angebote und Rechnungen, die schon angesehen sind, mit dem Hinweis dazu. */
  readonly #seenSales = new Map<string, Pitfall[]>();
  /** Kunden mit einer Anschrift im Ausland, einmal am Tag gelesen. */
  #abroad: { on: string; names: Set<string> } = { on: '', names: new Set() };
  /** Alle Kontakte, auch die im Archiv. */
  #names: { at: number; list: Known[]; companies: string[] } | undefined;
  /** Wer gerade in einer Kontaktliste steht, wird damit auch versteckt, sonst ginge ein eben angelegter Kontakt mit Namen hinaus. */
  #remember(cards: ContactCard[]) {
    return this.#names = { at: Date.now(), companies: cards.filter((c) => !c.person).map((c) => c.name), list: cards.flatMap(({ name, listed, person, people = [] }) => [...(person ? [{ name, also: [listed, name.split(/\s+/).at(-1)!] }] : []), ...people.map((p) => ({ name: p }))]) };
  }

  /** Personen, die im Gespräch vorkommen können. Ihre Namen gehen an keinen KI-Anbieter. `strict`: Der Betrieb arbeitet mit besonders heiklen Daten, dort zählt jeder Kunde als Person. */
  async names(strict = false): Promise<Known[]> {
    const { list, companies } = this.#names && Date.now() - this.#names.at <= 600_000 ? this.#names : this.#remember(await readContactCards(this.#tools.api));
    // Wer auf einem Beleg oder am Konto steht, muss kein Kontakt sein.
    const others = privateNames({ strict, companies: [...companies, ...this.#entries.filter((e) => isExpense(e.type)).map((e) => e.name)], customers: this.#entries.filter((e) => isIncome(e.type)).map((e) => e.name), payers: [...this.#transactions.map((r) => r.transaction.name), ...this.#strangers] });
    return apartFromCompanies([...list, ...others.map((name) => ({ name, also: [name.includes(',') ? name.split(',').reverse().join(' ').trim() : name.split(/\s+/).at(-1)!] })), ...this.#tools.questions.open().flatMap((q) => q.receipt.foreignNames ?? []).map((name) => ({ name }))], companies);
  }
  async contactCards(): Promise<ContactCard[]> {
    if (this.#tools.practice) throw new Refused('practice', 'Kontakte ändern kann ich im Übungsbetrieb nicht.');
    const cards = await readContactCards(this.#tools.api);
    this.#remember(cards);
    return cards;
  }

  planContactEdit(id: string, facts: ContactFacts): Promise<ContactEdit> { this.#mustMayWrite(); return planEdit(this.#tools.api, id, facts); }
  async planNewContact(contact: NewContact, facts: ContactFacts): Promise<ContactEdit | { exists: ContactCard }> {
    this.#mustMayWrite();
    if (this.#tools.practice) throw new Refused('practice', 'Kontakte anlegen kann ich im Übungsbetrieb nicht.');
    return planNew(this.#tools.api, contact, facts);
  }
  /** Liest die Anschrift aus dem Impressum der Webseite, die der Nutzer nennt. */
  async imprint(site: string, name: string): Promise<Imprint & { host: string }> {
    const { live, loadImprint } = this.#tools;
    if (!loadImprint) throw new Refused('practice', 'Webseiten öffne ich im Übungsbetrieb nicht.');
    const { text, host } = await this.#safely(() => live.step('local', `Ich lese das Impressum von ${site}.`, () => loadImprint(site))), found = readImprint(text, name);
    if (!found) throw new Error(`Im Impressum von ${host} finde ich keine deutsche Anschrift. Sag sie mir bitte selbst.`);
    return { ...found, host };
  }

  async viewTemplate(order: Pick<Template, 'id' | 'kind'>, wish?: NamedItemsWish): Promise<Template> {
    this.#mustMayWrite();
    if (this.#tools.practice) throw new Refused('practice', 'Einen früheren Beleg als Vorlage nehmen kann ich im Übungsbetrieb nicht.');
    return viewTemplate(this.#tools.api, order, wish);
  }

  /** Einleitung, Schlusstext und Positionen der Vorlage, passend für den neuen Kunden. */
  async adaptTexts({ kind, customer: from, city: fromCity, lines, texts }: Template, to: string, toCity?: string): Promise<AdaptedTexts> {
    const { live, mind } = this.#tools;
    return live.agent('Passt Texte an', mind?.model, (signal) => this.#withModel('passt die Texte an den Kunden an', () => this.#tools.adaptTexts({ kind, from, to, ...(fromCity ? { fromCity } : {}), ...(toCity ? { toCity } : {}), lines, texts }, signal)));
  }

  /** Legt den Entwurf nach der Vorlage an. */
  async draftLikeLast(template: Template, contact: { id: string; name: string }, texts: SalesTexts & Performed): Promise<{ id?: string }> {
    this.#mustMayWrite();
    const { live, api, logbook, today } = this.#tools;
    try {
      const { outcome, detail, id } = await this.#safely(() => copySales(api, logbook, template, contact, texts, today(), { kind: 'user', device: 'desktop' }));
      if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht angelegt')}: ${detail}`);
      return id ? { id } : {};
    } finally { live.send({ type: 'changed', what: ['log'] }); }
  }

  /** Gibt die Kennung des Kontakts zurück. */
  async saveContact(edit: ContactEdit): Promise<string> {
    this.#mustMayWrite();
    const { live, api, logbook } = this.#tools;
    try {
      const { outcome, detail, id } = await this.#safely(() => live.step('api', edit.id ? `Ich ändere den Kontakt ${edit.name}.` : `Ich lege den Kontakt ${edit.name} an.`, () => saveContact(api, logbook, edit, { kind: 'user', device: 'desktop' })));
      if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht gespeichert')}: ${detail}`);
      return id!;
    } finally { this.#names = undefined; live.send({ type: 'changed', what: ['log'] }); }
  }
  async countDocuments(ids: string[]): Promise<Map<string, number>> { return countDocuments(this.#tools.api, ids); }

  /** Legt ins Archiv oder holt zurück, was der Nutzer gesehen und bestätigt hat. Beim ersten Problem hört er auf. */
  async archiveContacts(contacts: ContactCard[], back: boolean): Promise<{ done: number; problem?: string }> {
    this.#mustMayWrite();
    const { live, api, logbook } = this.#tools;
    let done = 0;
    try {
      for (const contact of contacts) {
        const { outcome, detail } = await this.#inWindow(back ? `Ich hole ${contact.name} aus dem Archiv.` : `Ich lege ${contact.name} ins Archiv.`, (page) => { live.mayContinue(); return archiveContact(page, api, logbook, { contact, back, reason: back ? 'Du wolltest den Kontakt zurück.' : 'Du hast dem Archivieren zugestimmt.', trigger: { kind: 'user', device: 'desktop' } }); });
        if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht geändert')}: ${contact.name}, Nr. ${contact.number}. ${detail}`);
        done++;
      }
    } catch (error) {
      return { done, problem: explain(error) };
    } finally {
      const gone = new Set(contacts.slice(0, done).map((c) => c.id));
      if (this.#findings) this.#findings = this.#findings.filter((f) => f.kind !== 'contacts' || !f.ids.some((id) => gone.has(id)));
      live.send({ type: 'changed', what: ['reports', 'log'] });
    }
    return { done };
  }

  /** Umsätze, die mehrfach dastehen. `loose`, wenn der Nutzer sie selbst genannt hat. */
  doubles(fits: (line: BankLine) => boolean, loose: boolean): ReturnType<typeof findDoubles<Transaction>> {
    if (this.#tools.practice) throw new Refused('practice', 'Umsätze ausblenden kann ich im Übungsbetrieb nicht.');
    return findDoubles(this.#transactions.map((r) => r.transaction).filter(fits), loose);
  }

  /** Umsätze ohne Zuordnung, mit und ohne Vorschlag von Lexware. */
  unassigned(fits: (line: BankLine) => boolean): Transaction[] {
    return this.#transactions.flatMap(({ transaction: t }) => (['open', 'suggested'].includes(t.state) && fits(t) ? [t] : []));
  }

  /** Blendet aus, was der Nutzer gesehen und bestätigt hat. Beim ersten Problem hört er auf und sagt, wie weit er kam. */
  async hideTransactions(rows: (Omit<Double<Transaction>, 'keep'> & { keep?: Transaction })[]): Promise<{ done: number; problem?: string }> {
    this.#mustMayWrite();
    const { live, logbook } = this.#tools;
    const gone = new Set<string>();
    try {
      await this.#safely(() => this.#atTransaction(async () => {
        const page = await this.#openToWrite();
        for (const { hide, keep } of rows.filter((r) => !gone.has(r.hide.id))) {
          live.mayContinue();
          const { outcome, detail } = await live.step('browser', `Ich blende ${hide.name} vom ${german(hide.date)} aus.`, () => hideTransaction(page, logbook, { transaction: hide, ...(keep ? { keep } : {}), note: keep ? 'Doppelter Umsatz' : 'Von mir ausgeblendet', reason: keep ? 'Du hast gesagt, dass der Umsatz doppelt ist.' : 'Du wolltest den Umsatz ausblenden.', trigger: { kind: 'user', device: 'desktop' } }));
          if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht ausgeblendet')}: ${hide.name} vom ${german(hide.date)}. ${detail}`);
          gone.add(hide.id);
        }
      }), { goesOn: true, after: async () => { if (gone.size > 0) await this.#matchTransactions(this.#transactions.map((r) => r.transaction).filter((t) => !gone.has(t.id))); } });
    } catch (error) {
      return { done: gone.size, problem: explain(error) };
    }
    return { done: gone.size };
  }

  async hiddenTransactions(): Promise<HiddenTransaction[]> {
    return this.#inWindow('Ich sehe bei den ausgeblendeten Umsätzen nach.', async (page) => {
      const hidden = await readHidden(page);
      for (const { name } of hidden) this.#strangers.add(name);
      return hidden;
    });
  }

  async showAgain(transaction: HiddenTransaction): Promise<void> {
    this.#mustMayWrite();
    const { live, logbook } = this.#tools;
    await this.#safely(() => this.#atTransaction(async () => {
      const page = await this.#openToWrite();
      const { outcome, detail } = await live.step('browser', `Ich blende ${transaction.name} wieder ein.`, () => showAgain(page, logbook, { transaction, reason: 'Du wolltest den Umsatz wieder sehen.', trigger: { kind: 'user', device: 'desktop' } }));
      if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht eingeblendet')}: ${detail}`);
      await this.#afterwards(async () => this.#matchTransactions(await readTransactions(page)));
    }));
  }

  /** Was nach einer Änderung nur noch die Anzeige auffrischt. Scheitert es, ist die Änderung trotzdem geschehen und darf nicht als Fehler erscheinen. Ob sie geschehen ist, sagt das Logbuch, denn aufgefrischt wird auch nach einem Stopp. */
  async #afterwards(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      const booked = this.#log().some((e) => e.id > this.#since && e.outcome === 'done');
      this.#tools.live.note('local', `${booked ? 'Die Änderung ist gebucht. Nur den' : 'Den'} neuen Stand konnte ich nicht holen: ${explain(error)}`, 'failed');
    }
  }

  #payment(id: string): Payment {
    const row = this.#transactions.find((r) => r.transaction.id === id);
    if (!row) throw new Refused('settled', 'Den Umsatz habe ich nicht mehr vor mir. Lass mich die Umsätze bitte neu holen.');
    return row;
  }

  async #atTransaction<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof NotSignedIn) this.#signedIn = false;
      throw error;
    } finally {
      this.#tools.live.send({ type: 'changed', what: ['overview', 'transactions', 'log'] });
    }
  }

  /** Lexware zeigt eine Änderung manchmal erst nach Minuten. Der Übungsbetrieb zeigt sie sofort, dort gilt das erste Nachsehen. */
  #lookingAt(): number { return Date.now() + (this.#tools.practice ? failedAfterMs : 0); }

  /** Vor jeder Änderung an Umsätzen: das richtige Konto, und nichts Unklares aus früheren Läufen. */
  async #openToWrite(given?: Page): Promise<Page> {
    const { api, logbook } = this.#tools;
    const page = given ?? await this.#tools.page();
    await this.#checkAccount(page);
    await resolveOpen(api, logbook, this.#lookingAt());
    await resolveMovements(page, logbook, this.#lookingAt());
    return page;
  }

  async #link(page: Page, row: Payment, by: 'job' | 'user'): Promise<Assigned> {
    const { live, api, logbook } = this.#tools;
    const { transaction, match } = row;
    const user = { kind: 'user', device: 'desktop' } as const;
    if (!match || match.kind === 'none') throw new Error('Zu diesem Umsatz gibt es nichts zu verknüpfen.');
    const result = match.kind === 'vouchers'
      ? await live.step('browser', `Ich verknüpfe ${transaction.name} über ${euro(Math.abs(transaction.cents))}.`, () => assignTransaction(page, api, logbook, { transaction, voucherIds: match.ids, mayContinue: () => live.mayContinue(), ...(match.partial ? { partial: true } : {}), ...(match.discountCents ? { discountCents: match.discountCents } : {}), ...(match.dunningCents ? { dunningCents: match.dunningCents } : {}), ...(match.overCents ? { overCents: match.overCents } : {}), reason: unasked(match.message), trigger: by === 'user' ? user : { kind: 'match' } }))
      : 'partner' in match
      ? await live.step('browser', `Ich buche ${transaction.name} über ${euro(Math.abs(transaction.cents))} als ${match.category}.`, () => assignCategory(page, logbook, { transaction, category: match.category, reason: unasked(match.message), trigger: by === 'user' ? user : { kind: 'match' } }))
      : await live.step('browser', `Ich buche ${transaction.name} über ${euro(Math.abs(transaction.cents))} als privat.`, () => {
        const { id, version, rule } = this.#rule(match.rule);
        // Seit dem Lesen der Umsätze kann der Nutzer die Regel geändert haben.
        const [now] = applyPrivateRules([transaction], [{ kind: 'none', missing: true, message: '' }], this.#tools.rules.list());
        if (!isDeepStrictEqual(careful(now!, this.#tools.logbook.released().has(transaction.id)), match)) throw new Refused('changed', 'Deine Regeln haben sich geändert. Hol die Umsätze bitte noch einmal.');
        return assignCategory(page, logbook, { transaction, category: match.category, reason: unasked(match.message), trigger: by === 'user' ? user : { kind: 'rule', rules: [{ id, version, text: rule.text }] } });
      });
    if (result.outcome === 'done') {
      const { openCents: _, ...line } = transaction;
      const rest = match.kind === 'vouchers' ? Math.sign(line.cents) * (match.overCents ?? 0) : 0;
      row.transaction = rest === 0 ? { ...line, state: 'assigned' } : { ...line, state: 'partial', openCents: rest };
      // Bezahltes darf zu keinem weiteren Umsatz passen, auch wenn die Belegliste noch hinterherhinkt.
      if (match.kind === 'vouchers') this.#entries = this.#entries.map((e) => (!match.ids.includes(e.id) ? e : match.partial ? { ...e, openCents: (e.openCents ?? 0) - Math.abs(restCents(transaction)) } : { ...e, openCents: 0, status: 'paid' }));
      // Nach einer Anzahlung kann der Rest zu einer anderen Zahlung passen, nach einer Sammelzahlung zu einem anderen Beleg.
      if (match.kind === 'vouchers' && (match.partial || rest !== 0)) await this.#rematch();
    }
    return result;
  }

  /** Ein kurzer Satz geht an das Modell des Assistenten, ohne ihn an das kleine auf diesem Rechner. */
  #withModel<T>(does: string, work: () => Promise<T>): Promise<T> {
    const { live, mind } = this.#tools;
    return mind && !mind.local ? live.step('cloud', `${mind.model} bei ${mind.company} ${does}.`, work) : live.step('local', `Das Modell auf deinem Rechner ${does}.`, work);
  }

  rules(): RuleRow[] { return this.#tools.rules.list().map(ruleRow); }
  /** Ob eine Regel einen Beleg dieser Lieferanten ohne weitere Frage buchen könnte. Ohne Namen zählt jede, die allein buchen darf. */
  mayBookAlone(suppliers: readonly string[]): boolean {
    return this.#tools.rules.list().some(({ rule }) => rule.type === 'book' && rule.autonomous && (suppliers.length === 0 || !rule.when.suppliers || rule.when.suppliers.some((name) => suppliers.some((s) => containsName(s, name)))));
  }

  /** Der Tag des ältesten dieser Belege, wenn ihn schon jemand anders gebucht haben kann: Er selbst hat noch nie gebucht, und der Beleg ist älter als der Vormonat. Gibt es eine Regel mit Stichtag, ist das geklärt. */
  perhapsBooked(days: readonly string[]): string | undefined {
    const [oldest] = [...days].sort(), known = this.#tools.rules.list().some(({ rule }) => rule.type === 'ask' && rule.when.before !== undefined);
    if (!oldest || this.#tools.practice || known || this.#log().some((e) => 'voucherId' in e && e.outcome === 'done')) return undefined;
    return oldest.slice(0, 7) < shiftMonth(this.#tools.today().slice(0, 7), -1) ? oldest : undefined;
  }

  /** Sagt in einem Satz, was die Regel tut. Gespeichert ist damit noch nichts. */
  draftRule(rule: Rule, replaces?: number): RuleDraft {
    const meaning = describeRule(rule);
    // Ob sie ohne Rückfrage buchen darf, macht aus demselben Satz keine andere Regel.
    const same = this.#tools.rules.list().find((r) => describeRule(r.rule.type === 'book' ? { ...r.rule, autonomous: false } : r.rule) === describeRule(rule.type === 'book' ? { ...rule, autonomous: false } : rule));
    const trusts = same?.rule.type === 'book' && rule.type === 'book' && rule.autonomous && !same.rule.autonomous, draft = randomUUID();
    if (!same || trusts) this.#drafts.set(draft, rule);
    const others = this.#tools.rules.list().filter((r) => r.id !== replaces && r.id !== same?.id).map((r) => r.rule);
    return { draft, meaning, notes: ruleNotes(rule, others, this.#tools.questions.open().map((q) => q.receipt)), ...(same ? { [trusts ? 'trusts' : 'sameAs']: same.id } : {}) };
  }

  saveRule({ draft, replaces }: SaveRule): RuleRow {
    const rule = this.#drafts.get(draft);
    if (!rule) throw new Refused('unknownDraft', 'Diesen Entwurf gibt es nicht mehr. Schreib die Regel bitte noch einmal.');
    const stored = replaces === undefined ? this.#tools.rules.add(rule) : this.#tools.rules.change(replaces, this.#rule(replaces).version, rule);
    this.#drafts.delete(draft);
    this.#tools.live.send({ type: 'changed', what: ['overview', 'rules', 'suggestions'] });
    return ruleRow(stored);
  }

  /** Die Belege unter den Rückfragen, auf die eine dieser Regeln passt. */
  openFor(rules: Rule[]): string[] {
    return this.#tools.questions.open().filter(({ receipt }) => rules.some((r) => r.type === 'book' && ruleHits(r, receipt))).map(({ receipt }) => receipt.id);
  }

  /** Regeln, die etwas buchen und auf Name oder Wortlaut passen. */
  bookRules(name: string | undefined, texts: string[] = []): RuleRow[] {
    return this.#tools.rules.list().filter(({ rule }) => rule.type === 'book' && (name === undefined ? texts.includes(rule.text) : plain([rule.name, rule.text, ...rule.when.suppliers ?? []].join(' ')).includes(plain(name)))).map(ruleRow);
  }

  /** Was eine Regel gebucht hat und so noch gilt, und wie sie berichtigt hieße. Ändert nichts. */
  async planRuleFix(id: number, category: string): Promise<RuleFix> {
    const { version, rule } = this.#rule(id);
    if (rule.type !== 'book') throw new Refused('unknownRule', 'Diese Regel bucht nichts.');
    const { api, logbook } = this.#tools;
    const byRule = new Set(logbook.byRule(id).map((e) => e.id)), corrected = new Set(this.#log().flatMap((e) => ('corrects' in e && e.corrects !== undefined && e.outcome === 'done' ? [e.corrects] : [])));
    const booked = this.bookings().filter((e) => byRule.has(e.id) && !corrected.has(e.id)).map((e) => `${e.subject}: ${e.change}`);
    const to = targetCategory(category, await this.#safely(() => readCategories(api))), fixed = to === rule.category ? undefined : fixRule(rule, to);
    return { id, version, text: rule.text, booked, ...(fixed ? { fixed, meaning: describeRule(fixed) } : {}) };
  }

  fixRule({ id, version, fixed }: RuleFix): void {
    if (!fixed) throw new Error('Zu dieser Regel gibt es keinen Vorschlag.');
    if (this.#rule(id).version !== version) throw new Refused('unknownRule', 'Diese Regel hat sich inzwischen geändert. Sag es mir bitte noch einmal.');
    this.#tools.rules.change(id, version, fixed);
    this.#tools.live.send({ type: 'changed', what: ['overview', 'rules', 'suggestions'] });
  }

  /** Der Nutzer erlaubt einer Regel, ohne Rückfrage zu buchen, oder nimmt es zurück. */
  trustRule(id: number, autonomous: boolean): RuleRow {
    const { version, rule } = this.#rule(id);
    if (rule.type !== 'book') throw new Refused('unknownRule', 'Diese Regel bucht nichts.');
    const stored = this.#tools.rules.change(id, version, { ...rule, autonomous });
    this.#tools.live.send({ type: 'changed', what: ['overview', 'rules'] });
    return ruleRow(stored);
  }

  suggestions(): SuggestionRow[] {
    const { rules } = this.#tools;
    const known = new Set(rules.list().map((r) => r.rule.text));
    const offered = catalog.map((entry, i) => ({ id: i + 1, ...entry })).filter((e) => e.state === 'offered' && e.rule.type !== 'expect' && !known.has(e.rule.text));
    return [
      ...this.#learned.map(({ id, suggestion: { rule, evidence }, deviating }): SuggestionRow => ({
        id, source: 'books', text: rule.text, meaning: describeRule(rule), deviating,
        why: `${evidence.length} Belege sind so gebucht${deviating.length === 0 ? ', unter den angesehenen keiner anders' : ''}.`,
      })),
      ...rules.withoutDeclined(offered).map(({ id, rule, why }): SuggestionRow => ({ id, source: 'catalog', text: rule.text, meaning: describeRule(rule, { brief: true }), why, deviating: [] })),
    ];
  }

  answerSuggestion(id: number, accept: boolean): void {
    if (!this.suggestions().some((s) => s.id === id)) throw new Refused('settled', 'Dieser Vorschlag ist schon erledigt.');
    const learned = this.#learned.find((l) => l.id === id);
    const rule = learned?.suggestion.rule ?? catalog[id - 1]!.rule;
    if (accept) this.#tools.rules.add(rule);
    // Auch Angenommenes kommt nicht wieder: Wer die Regel später ändert oder löscht, will sie so nicht mehr.
    this.#tools.rules.decline({ rule });
    this.#learned = this.#learned.filter((l) => l !== learned);
    this.#tools.live.send({ type: 'changed', what: ['overview', 'rules', 'suggestions'] });
  }

  removeRule(id: number): void {
    this.#tools.rules.remove(id, this.#rule(id).version);
    this.#tools.live.send({ type: 'changed', what: ['overview', 'rules', 'suggestions'] });
  }

  /** Was dieses Jahr nach einem bekannten Fallstrick aussieht. */
  async pitfalls(): Promise<Pitfall[]> {
    const today = this.#tools.today(), entries = await this.#countedOnce({ from: shiftMonth(today.slice(0, 7), -23), to: today.slice(0, 7) });
    const booked = (year: number, category: RegExp) => this.log().some((e) => e.at.startsWith(String(year)) && e.outcome === 'done' && category.test(e.change)), year = Number(today.slice(0, 4));
    return [...this.taxNotices(), ...await this.#lookAbroad(today), ...this.#onReceipts.values(), ...pitfallsFor({ advertised: booked(year - 1, /Werbung|Marketing/i), freelancers: booked(year, /Freelancer|Freie Mitarbeiter/i), till: this.log().some((e) => e.outcome === 'done' && 'takings' in e), today, entries, transactions: this.#transactions.map((r) => r.transaction), smallBusiness: this.#small, taxFree: this.#taxFree, company: isCorporation(this.#form), ...(this.#facts ? { freelance: this.#facts.facts.legalForm === 'Freiberufler', balance: this.#facts.facts.profit === 'balance' } : {}) })];
  }

  /** Auch was in Lexware selbst geschrieben wurde, kann zu einer Reise ins Ausland gehören. */
  async #lookAbroad(today: string): Promise<Pitfall[]> {
    const recent = this.#entries.filter((e) => (e.type === 'invoice' || (e.type === 'quotation' && ['draft', 'open', 'accepted'].includes(e.status))) && e.date && e.date >= shiftDay(today, -30)), { api } = this.#tools;
    if (recent.some((e) => !this.#seenSales.has(e.id)) && this.#abroad.on !== today) this.#abroad = { on: today, names: new Set((await readCustomers(api)).filter((c) => c.country && c.country !== 'DE').map((c) => c.name)) };
    for (const e of recent.filter((r) => this.#abroad.names.has(r.name) && !this.#seenSales.has(r.id))) {
      const sale = await readSaleAbroad(api, { id: e.id, kind: e.type === 'invoice' ? 'invoice' : 'quotation' });
      this.#seenSales.set(e.id, sale ? [saleAbroad(sale, today), vatIdFirst(sale, today), proofOfArrival(sale, today)].filter((p) => p !== undefined) : []);
    }
    return recent.flatMap((e) => this.#seenSales.get(e.id) ?? []);
  }

  #rule(id: number) {
    const found = this.#tools.rules.list().find((r) => r.id === id);
    if (!found) throw new Refused('unknownRule', 'Diese Regel gibt es nicht mehr.');
    return found;
  }

  /** Wie lange das Geld reicht und was regelmäßig abgeht. Rechnet nur mit dem, was er schon gelesen hat. */
  outlook(): OutlookRow {
    const today = this.#tools.today(), lines = this.#transactions.map((r) => r.transaction), dates = lines.map((l) => l.date).sort(), until = dates.at(-1) ?? today;
    const transit = findTransit(lines, this.#company), dueTaxes = this.#dueTaxes(), taxed = new Set(dueTaxes.map((d) => d.id));
    // Geplante Steuern stehen mit ihrem Termin in der Rechnung, sonst zählten sie doppelt.
    const planned = new Set(this.#taxPlan.rates.map((r) => r.tax)), elsewhere = (l: Transaction) => { const tax = taxOf(l); return !!transit.get(l.id)?.sure || (isTaxOffice(l) && (tax === 'income' || tax === 'trade') && planned.has(tax)); };
    const regular = findRegular(lines, until, (l) => elsewhere(l as Transaction) || isTaxOffice(l)), counted = new Set(regular.flatMap((r) => r.ids));
    const otherCents = usualMonth(lines.filter((l) => l.cents < 0 && !counted.has(l.id) && !elsewhere(l)), today, dates[0] ?? today);
    // Zu einer festen Abbuchung liegt oft auch die Rechnung da. Bezahlt wird sie nur einmal.
    const covered = (e: Entry) => regular.some((r) => similarCompany(r.name, e.name) && (e.openCents ?? 0) <= r.cents * 1.15 && !!e.due && e.due.slice(0, 10) >= shiftDay(r.next, -14) && e.due.slice(0, 10) <= shiftDay(r.next, 14));
    const due: Planned[] = [...dueTaxes.map((d) => ({ day: d.day, cents: d.cents, what: d.name })), ...this.#owing().bills.filter((e) => !taxed.has(e.id) && !covered(e)).map((e) => ({ day: (e.due ?? today).slice(0, 10), cents: e.openCents ?? 0, what: e.name }))];
    // Was der Kunde schon überwiesen hat, liegt auf dem Konto. Überfälliges zählt nicht mit, denn wann es kommt, weiß niemand.
    const income: Planned[] = openInvoices(this.#entries, today).flatMap((d) => d.invoices.filter((i) => i.daysOverdue === 0).map(({ entry, openCents }) => ({ day: (entry.due ?? shiftDay(today, 30)).slice(0, 10), cents: openCents - (this.#received(entry).receivedCents ?? 0), what: d.name }))).filter((p) => p.cents > 0);
    const found = this.#transactionsRead && this.#money && otherCents !== undefined ? outlook({ today, cents: this.#money.total, due, regular, otherMonthly: otherCents, income }) : undefined;
    const sum = (all: Planned[]) => all.reduce((cents, p) => cents + p.cents, 0);
    return {
      read: this.#transactionsRead, ...(this.#money ? { money: { cents: this.#money.total, day: this.#money.day } } : {}),
      ...(found ? { ...(found.until ? { until: found.until } : { beyond: true as const }), ...(found.next ? { next: found.next } : {}), ...(found.paid ? { paid: { cents: sum(income), ...(found.paid.until ? { until: found.paid.until } : {}) } } : {}) } : {}),
      costs: regular.map(({ name, cents, varies, every, next }) => ({ name, cents, ...(varies ? { varies } : {}), every, next })), monthlyCents: regular.reduce((cents, r) => cents + monthly(r), 0), ...(otherCents === undefined ? {} : { otherCents }), dueCents: sum(due),
    };
  }

  reports(): Reports {
    const reminded = new Set(this.#log().flatMap((e) => ('invoiceId' in e && e.outcome === 'done' ? [e.invoiceId] : [])));
    const invoices = openInvoices(this.#entries, this.#tools.today()).flatMap((d) => d.invoices.map(({ entry, openCents, daysOverdue }) => ({
      id: entry.id, customer: d.name || 'Ohne Namen', ...(entry.number ? { number: entry.number } : {}), ...(entry.due ? { due: entry.due } : {}), openCents, grossCents: entry.grossCents, daysOverdue,
      ...this.#received(entry), ...(returnedFor(entry, this.#transactions.map((r) => r.transaction)) ? { creditMissing: true as const } : {}),
      ...(reminded.has(entry.id) ? { reminder: 'done' as const } : entry.type === 'invoice' && daysOverdue > 0 && this.stage !== 'read' ? { reminder: 'possible' as const } : {}),
    })));
    const months = [...new Set(this.#entries.flatMap((e) => (e.date ? [e.date.slice(0, 7)] : [])))].filter((m) => countedInMonth(this.#entries, m).length > 0).sort().reverse();
    const month = this.#month && { ...monthReport(this.#month.entries, this.#month.month, this.#month.taxes, this.#taxShare), ...(this.#taxShare === undefined ? {} : { incomeTaxPercent: this.#taxShare }), todos: [...this.#outdated(this.#month), ...monthTodos(this.#entries, this.#marked(), this.#month.month, this.#tools.today(), this.#month.cash)] };
    return { invoices, months, outlook: this.outlook(), ...(month ? { month } : {}), ...(this.#findings ? { findings: this.#findings.map(({ kind, ids, message }) => ({ id: `${kind}:${ids.join()}`, kind, message, ...this.#toShow(kind === 'contacts' ? [] : ids) })) } : {}), ...(this.#binder ? { binder: this.#binder } : {}), ...(this.#export ? { export: this.#export } : {}) };
  }

  #toShow(ids: string[]): { show?: Viewable[] } {
    const show = this.#entries.filter((e) => ids.includes(e.id)).map((e): Viewable => ({ kind: 'document', id: e.id, label: documentLabel(e) }));
    return show.length > 0 ? { show } : {};
  }

  /** Die Summen stammen vom Auswerten. Kam danach etwas dazu, passen sie nicht mehr zu dem, was noch zu klären ist. */
  #outdated({ month, entries }: { month: string; entries: Entry[] }): MonthTodo[] {
    const counted = (from: Entry[]) => countedInMonth(from, month).map((e) => `${e.id} ${e.type} ${e.grossCents}`).sort().join();
    return counted(entries) === counted(this.#entries) ? [] : [{ kind: 'outdated', message: 'Seit dieser Auswertung haben sich Belege des Monats geändert. Werte ihn bitte noch einmal aus.', items: [] }];
  }

  /** Was vor der Übergabe eines Monats an die Steuerkanzlei zu wissen ist. */
  handover(month: string): { count: number; todos: MonthTodo[]; /** Der letzte Export desselben Monats. `unclear`: Ob er fertig wurde, weiß Belegritter nicht. */ earlier?: { at: string; unclear: boolean } } {
    if (this.#tools.practice) throw new Refused('practice', 'Einen Export für die Steuerkanzlei gibt es im Übungsbetrieb nicht, denn hier ist alles erfunden.');
    const earlier = this.#tools.logbook.exports().findLast((e) => e.month === month && e.outcome !== 'failed');
    return { count: countedInMonth(this.#entries, month).length, todos: monthTodos(this.#entries, this.#marked(), month, this.#tools.today()), ...(earlier ? { earlier: { at: earlier.at, unclear: earlier.outcome !== 'done' } } : {}) };
  }

  #received(invoice: Entry): { receivedCents?: number } {
    const receivedCents = receivedFor(invoice, this.#transactions.map((r) => r.transaction)).reduce((sum, r) => sum + r.cents, 0);
    if (receivedCents > 0) return { receivedCents };
    // Kunden kürzen die Nummer oft ab. Was beim Zuordnen als eindeutig gilt, ist auch hier bezahlt.
    const sure = this.#transactions.filter(({ transaction: t, match }) => t.cents > 0 && t.state !== 'assigned' && match?.kind === 'vouchers' && match.sure && match.ids.length === 1 && match.ids[0] === invoice.id).reduce((sum, { transaction }) => sum + restCents(transaction), 0);
    return sure > 0 ? { receivedCents: sure } : {};
  }

  /** Liegt schon Geld zu der Rechnung auf dem Konto, stünde im Schreiben ein zu hoher Betrag. */
  #refuseIfReceived(id: string): void {
    const invoice = this.#entries.find((e) => e.id === id), { receivedCents = 0 } = invoice ? this.#received(invoice) : {};
    if (receivedCents === 0) return;
    const left = (invoice!.openCents ?? 0) - receivedCents;
    throw new Refused('settled', `Auf dem Konto liegen schon ${euro(receivedCents)} zur Rechnung ${invoice!.number}, zugeordnet sind sie noch nicht. ${left > 0 ? `Offen wären danach nur noch ${euro(left)}.` : 'Damit ist sie bezahlt.'} Ordne die Zahlung zuerst zu, sonst stimmt der Betrag im Schreiben nicht.`);
  }

  /** Schreibt vor, was der Kunde bekäme. In Lexware liest er dafür nur. */
  async planReminder(id: string, wish: ReminderWish): Promise<ReminderPlan> {
    this.#mustMayWrite();
    this.#refuseIfReceived(id);
    return planReminder(this.#tools.api, id, wish, this.#tools.today());
  }

  /** Was dem Kunden zu dieser Rechnung schon geschrieben wurde. */
  letters(id: string): Promise<Letter[]> { return readLetters(this.#tools.api, id); }

  /** Ohne Plan entsteht eine schlichte Zahlungserinnerung. */
  async remind(id: string, plan?: ReminderPlan): Promise<void> {
    this.#mustMayWrite();
    const { live, api, logbook, today } = this.#tools;
    await this.#safely(async () => {
      if (this.reports().invoices.find((i) => i.id === id)?.reminder !== 'possible' && !plan) throw new Refused('settled', 'Zu dieser Rechnung lege ich keine Zahlungserinnerung an.');
      this.#refuseIfReceived(id);
      try {
        await resolveReminders(api, logbook);
        const { outcome, detail } = await createReminder(api, logbook, { plan: plan ?? await planReminder(api, id, { kind: 'reminder', feeCents: 0 }, today()), today: today(), trigger: { kind: 'user', device: 'desktop' } });
        if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht angelegt')}: ${detail}`);
      } finally {
        live.send({ type: 'changed', what: ['reports', 'log'] });
      }
    });
  }

  /** Liest die E-Mail, wie Lexware sie verschicken würde. Sie geht dabei nicht hinaus. */
  async previewMail(order: MailOrder): Promise<{ mail: MailPreview; before?: string }> {
    this.#mustMayWrite();
    const { api, logbook } = this.#tools;
    const mail = await this.#inWindow('Ich sehe nach, welche E-Mail Lexware verschicken würde.', (page) => previewMail(page, api, order));
    const before = mailedBefore(logbook, mail);
    return { mail, ...(before ? { before } : {}) };
  }

  /** Verschickt an einen Kunden. Dafür gibt es keine Regel und keinen Auftrag im Takt, nur das Ja des Nutzers zu genau dieser E-Mail. */
  async sendMail(mail: MailPreview): Promise<void> {
    const { api, logbook } = this.#tools;
    await this.#change(['overview', 'reports', 'log'], () => this.#inWindow(`Ich verschicke ${mail.number} an ${mail.customer}.`, (page) => sendMail(page, api, logbook, mail, { kind: 'user', device: 'desktop' })), 'Nicht verschickt', (detail) => `Unklar, ob die E-Mail hinausging: ${detail} Frag im Zweifel den Kunden, bevor du sie noch einmal schickst.`);
  }

  /** Liest die Reklamation, wie Lexware sie dem Lieferanten schicken würde. Zurück kommt nichts, wenn Lexware an der E-Rechnung keinen Fehler sieht. */
  async previewComplaint(receipt: Pick<Complaint, 'voucherId' | 'supplier' | 'number'>): Promise<{ complaint: Complaint; before?: string } | undefined> {
    this.#mustMayWrite();
    if (this.#tools.practice) throw new Refused('practice', 'Reklamieren kann ich im Übungsbetrieb nicht.');
    const { api, logbook } = this.#tools, complaint = await this.#inWindow('Ich sehe nach, was Lexware an der E-Rechnung beanstandet.', (page) => previewComplaint(page, api, receipt));
    if (!complaint) return undefined;
    const before = mailedBefore(logbook, { id: complaint.voucherId, sentOn: complaint.askedAt ? [complaint.askedAt] : [] });
    return { complaint, ...(before ? { before } : {}) };
  }

  /** Schreibt einem Lieferanten. Wie beim Verschicken gibt es dafür keine Regel, nur das Ja des Nutzers zu genau dieser E-Mail. */
  async sendComplaint(complaint: Complaint): Promise<void> {
    const { api, logbook } = this.#tools;
    await this.#change(['log'], () => this.#inWindow(`Ich reklamiere ${complaint.number} bei ${complaint.supplier}.`, (page) => sendComplaint(page, api, logbook, complaint, { kind: 'user', device: 'desktop' })), 'Nicht verschickt', (detail) => `Unklar, ob die E-Mail hinausging: ${detail} Sieh bitte in Lexware am Beleg nach, bevor du sie noch einmal schickst.`);
  }

  /** Liest eine Rechnung und sagt, was gegen das Stornieren oder Gutschreiben spricht. Ohne Betrag geht es ums Stornieren. */
  async viewInvoice(id: string, creditCents?: number | 'whole'): Promise<{ invoice: InvoiceView; no?: string }> {
    if (this.#tools.practice) throw new Refused('practice', 'Stornieren und Gutschriften gibt es im Übungsbetrieb nicht.');
    this.#mustMayWrite();
    const { api } = this.#tools, invoice = await viewInvoice(api, id);
    const no = creditCents === undefined ? await whyNotCancel(api, invoice) : await whyNotCredit(api, invoice, creditCents === 'whole' ? invoice.grossCents : creditCents);
    return { invoice, ...(no ? { no } : {}) };
  }

  /** Was am Monatsende in den Büchern steht, je Bankkonto und für die Kasse, mit allem, was sich dort bewegt hat. Liest nur. */
  async balances(month: string): Promise<{ balance: Balance; lines: Moved[] }[]> {
    return this.#inWindow('Ich vergleiche Kontostand und Kasse mit den Büchern.', async (page) => {
      const all = await readTransactions(page);
      const found = await readBalances(page, month, [...new Set(all.map((t) => t.account))], new Set(all.filter((t) => t.state === 'assigned' && t.cents !== 0 && t.date.startsWith(month.slice(0, 4)) && t.date.slice(0, 7) <= month).map((t) => t.account)));
      const cash = found.some((b) => b.cash) ? await readCash(page) : [];
      return found.map((balance) => ({ balance, lines: balance.cash ? cash.map((c) => ({ ...c, openCents: 0 })) : all.filter((t) => t.account === balance.account).map((t) => ({ ...t, openCents: t.state === 'assigned' ? 0 : restCents(t) })) }));
    });
  }

  /** Was im Kassenbuch steht und wie viel darin ist. */
  async cashBook(): Promise<{ balance: number; entries: CashLine[] }> {
    return this.#inWindow('Ich sehe im Kassenbuch nach.', async (page) => { const entries = await readCash(page); return { entries, balance: await readCashBalance(page) }; }, { rebuilt: true });
  }

  /** Storniert einen Eintrag im Kassenbuch, den der Nutzer gesehen und bestätigt hat. */
  async cancelCash(line: CashLine, why: string): Promise<void> {
    const { logbook } = this.#tools;
    await this.#change(['overview', 'transactions', 'log'], () => this.#inWindow(`Ich storniere ${euro(line.cents)} im Kassenbuch.`, (page) => cancelCash(page, logbook, line, why, { kind: 'user', device: 'desktop' }), { rebuilt: true, after: () => this.#reload() }), 'Nicht storniert', (detail) => `Unklar, ob der Eintrag storniert ist: ${detail}`);
  }

  /** Trägt eine Barzahlung ein, die der Nutzer gesehen und bestätigt hat, auch wenn das Gleiche schon einmal dasteht. */
  async enterCash(entry: { date: string; cents: number; for: { voucherId: string } | { category: string; note: string } }): Promise<void> {
    this.#mustMayWrite();
    if ('category' in entry.for) this.#refusePrivate(entry.for.category);
    const { api, logbook } = this.#tools, { date, cents } = entry;
    await this.#change(['overview', 'transactions', 'log'], () => this.#inWindow(`Ich trage ${euro(cents)} ins Kassenbuch ein.`, (page) => enterCash(page, api, logbook, { date, cents, again: true, trigger: { kind: 'user', device: 'desktop' }, for: 'voucherId' in entry.for ? { ...entry.for, reason: 'Du hast gesagt, dass er bar bezahlt ist.' } : entry.for }), { rebuilt: true, after: () => this.#reload() }), 'Nicht in die Kasse eingetragen', (detail) => `Unklar, ob es in der Kasse steht: ${detail}`);
  }

  planTakings(takings: Takings): Promise<TakingsPlan> {
    this.#mustMayWrite();
    return planTakings(this.#tools.api, takings, this.#tools.today());
  }

  /** Legt die Belege zu den Tageseinnahmen an und trägt den baren ins Kassenbuch ein. Bleibt es auf halbem Weg stehen, führt derselbe Auftrag es zu Ende. */
  async bookTakings(plan: TakingsPlan): Promise<void> {
    this.#mustMayWrite();
    const { live, api, logbook, today } = this.#tools, { date } = plan.takings;
    try {
      const { outcome, detail, vouchers } = await this.#safely(() => live.step('api', `Ich lege die Einnahmen vom ${german(date)} an.`, () => createTakings(api, logbook, { plan, today: today(), trigger: { kind: 'user', device: 'desktop' } })), { after: () => this.#refresh() });
      if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht gebucht')}: ${detail}`);
      for (const v of vouchers) if (v.side === 'cash' && !v.paid && v.id) await this.enterCash({ date, cents: v.cents, for: { voucherId: v.id } });
    } finally {
      for (const { id } of plan.vouchers) if (id) this.#shares.forget(id);
      live.send({ type: 'changed', what: ['overview', 'log'] });
    }
  }

  /** Umsätze, die zu diesem Beleg passen. Dann hat ihn vielleicht doch das Geschäftskonto bezahlt. */
  paymentsFor(voucherId: string): Transaction[] { return this.#transactions.filter((r) => r.match?.kind === 'vouchers' && r.match.ids.includes(voucherId)).map((r) => r.transaction); }

  /** Erfasst einen offenen Eingangsbeleg als privat bezahlt. */
  async payPrivately(voucherId: string, cents: number, date: string): Promise<void> {
    const { live, api, logbook } = this.#tools;
    await this.#change(['overview', 'transactions', 'log'], () => this.#safely(async () => {
      const page = await this.#openToWrite();
      return live.step('browser', 'Ich erfasse den Beleg als privat bezahlt.', () => payPrivately(page, api, logbook, { voucherId, cents, date, trigger: { kind: 'user', device: 'desktop' } }));
    }, { after: () => this.#reload() }), 'Nicht als bezahlt erfasst');
  }

  /** Die private Zahlung an einem Beleg. Fehlt sie, kam das Geld von Bank oder Kasse. */
  ownPayment(voucherId: string): Promise<OwnPayment | undefined> { return this.#safely(() => readOwnPayment(this.#tools.api, voucherId)); }

  /** Nimmt eine private Zahlung zurück. Der Beleg ist danach wieder offen. */
  async undoPrivate(payment: OwnPayment): Promise<void> {
    const { live, api, logbook } = this.#tools;
    await this.#change(['overview', 'transactions', 'log'], () => this.#safely(async () => {
      const page = await this.#openToWrite();
      return live.step('browser', 'Ich nehme die private Zahlung zurück.', () => undoPrivatePayment(page, api, logbook, payment, { kind: 'user', device: 'desktop' }));
    }, { after: () => this.#reload() }), 'Nicht zurückgenommen');
  }

  get companyName(): string { return this.#company; }
  /** Der Satz dazu, wenn er ohne Abo nicht mehr arbeitet. */
  get over(): string | undefined { return this.#tools.subscription?.over; }
  get subscriptionFacts(): string | undefined { return this.#tools.subscription?.facts; }
  orderedSubscription(): void {
    this.#tools.subscription?.ordered();
    this.#tools.live.send({ type: 'changed', what: ['overview'] });
  }
  /** Ein Satz, solange die gebuchte Version von Lexware Office nicht reicht. */
  get tariffWarning(): string | undefined { return this.#tariff && !this.#tariff.tariff.enough ? tariffWarning(this.#tariff.tariff) : undefined; }
  /** Was in den Einstellungen von Lexware über den Betrieb steht, sobald es gelesen ist. */
  get companyFacts(): CompanyFacts | undefined { return this.#facts?.facts; }
  get #form(): string { return this.#facts?.facts.legalForm ?? this.#company; }
  /** Ob in Lexware eingestellt ist, dass der Betrieb keine Umsatzsteuer ausweist. */
  get taxFree(): boolean { return this.#taxFree; }
  /** Ob er das als Kleinunternehmer tut. Sonst sind seine Leistungen steuerfrei. */
  get smallBusiness(): boolean { return this.#small; }
  /** Was ein Kleinunternehmer wissen muss, bevor er eine Rechnung über diesen Betrag schreibt. */
  limitNotice(cents: number): string | undefined { return this.#small ? crossesLimit(this.#entries, this.#tools.today(), cents) : undefined; }
  /** Warum dieser Betrieb nichts als privat buchen kann. Fehlt der Satz, geht es. */
  get noPrivate(): string | undefined { return hasNoPrivate(this.#form) ? noPrivateText(this.#form) : undefined; }

  #refusePrivate(category: string): void {
    if (this.noPrivate && [privateAccount, taxes.income.category, privateCash.in, privateCash.out].includes(category)) throw new Refused('noPrivate', this.noPrivate);
  }

  /** Belege, die als privat bezahlt gelten, obwohl diese Abbuchung sie bezahlt haben kann. Bucht man die Abbuchung dann ohne Beleg, zählt die Ausgabe doppelt. */
  async privatelyPaid(lines: BankLine[]): Promise<Entry[]> {
    const near = (line: BankLine, e: Entry) => isExpense(e.type) && ['paid', 'paidoff'].includes(e.status) && e.grossCents === Math.abs(line.cents) && !!e.date && e.date <= shiftDay(line.date, 5) && e.date >= shiftDay(line.date, -60) && sameParty(line, e);
    const found = this.#entries.filter((e) => lines.some((l) => near(l, e))).slice(0, 10), own: Entry[] = [];
    for (const e of found) {
      const { paymentItems = [] } = await this.#tools.api.get<{ paymentItems?: { paymentItemType: string }[] }>(`/payments/${e.id}`);
      if (paymentItems.some((i) => i.paymentItemType === 'manualPayment')) own.push(e);
    }
    return own;
  }

  planTrip(trip: Trip): Promise<TripPlan> {
    this.#mustMayWrite();
    return planTrip(this.#tools.api, trip, this.#tools.today());
  }

  planOwn(own: OwnReceipt, category: string): Promise<OwnPlan> {
    this.#mustMayWrite();
    return planOwn(this.#tools.api, own, category, this.#tools.today());
  }
  /** Gibt die Kennung des Belegs zurück. */
  async bookOwn(plan: OwnPlan): Promise<string> {
    this.#mustMayWrite();
    const { live, api, logbook, today } = this.#tools;
    try {
      const { outcome, detail } = await this.#safely(() => live.step('local', `Ich buche den Eigenbeleg über ${euro(plan.own.cents)}.`, () => bookOwn(api, logbook, { plan, company: this.#company, today: today(), trigger: { kind: 'user', device: 'desktop' } })), { after: () => this.#refresh() });
      if (outcome !== 'done') throw new Refused('notBooked', outcome === 'failed' ? `Nicht gebucht: ${detail}` : `Unklar, ob der Eigenbeleg fertig ist: ${detail} Sag es mir bitte noch einmal, dann sehe ich nach.`);
      // Gebucht ist er schon. Scheitert nur das Nachsehen, darf es nicht klingen, als fehlte er.
      const booked = `Der Eigenbeleg ${plan.number} ist gebucht, aber Lexware zeigt ihn mir gerade nicht. Sag mir bitte gleich noch, wie du bezahlt hast, zum Beispiel: ${plan.number} habe ich privat bezahlt.`;
      const found = await this.#safely(() => voucherByNumber(api, plan.number)).catch((error: unknown) => { throw new Refused('notShown', `${booked} ${explain(error)}`); });
      if (!found) throw new Refused('notShown', booked);
      return found.id;
    } finally {
      live.send({ type: 'changed', what: ['overview', 'receipts', 'log'] });
    }
  }

  /** Bucht eine Fahrt mit dem privaten Auto. Bleibt sie auf halbem Weg stehen, führt derselbe Plan sie zu Ende. */
  async bookTrip(plan: TripPlan): Promise<void> {
    const { live, api, logbook, today } = this.#tools;
    await this.#change(['overview', 'log'], () => this.#inWindow(`Ich buche die Fahrt vom ${german(plan.trip.date)}.`, (page) => bookTrip(page, api, logbook, { plan, company: this.#company, today: today(), trigger: { kind: 'user', device: 'desktop' }, mayContinue: () => live.mayContinue() }), { rebuilt: true, after: () => this.#refresh() }), 'Nicht gebucht', (detail) => `Die Fahrt ist noch nicht fertig gebucht: ${detail}`);
  }

  async viewDraft(order: Pick<DraftView, 'id' | 'kind'>): Promise<DraftView> {
    this.#mustMayWrite();
    if (this.#tools.practice) throw new Refused('practice', 'Entwürfe fertigstellen oder löschen kann ich im Übungsbetrieb nicht.');
    return viewDraft(this.#tools.api, order);
  }

  /** Was aus dem Entwurf würde. Geändert ist damit noch nichts. */
  async planDraftChange(order: Pick<DraftChange, 'id' | 'kind' | 'wish' | 'fields'>, seen?: number): Promise<DraftChange> {
    this.#mustMayWrite();
    if (this.#tools.practice) throw new Refused('practice', 'Entwürfe ändern kann ich im Übungsbetrieb nicht.');
    return planDraftChange(this.#tools.api, order, seen);
  }

  /** Die Positionen eines Entwurfs. */
  draftItems(order: Pick<DraftChange, 'id' | 'kind'>): Promise<DraftItems> { return readDraftItems(this.#tools.api, order); }

  /** Die Kategorien, die Lexware kennt. */
  /** Kleinunternehmer können in Lexware keine Kategorie nach § 13b auswählen. */
  async categories(): Promise<string[]> { return (await readCategories(this.#tools.api)).filter((c) => !(this.#taxFree && owesTax(c))); }

  /** Ändert Positionen, Preise oder Rabatt eines Entwurfs. Er bleibt ein Entwurf. */
  async changeDraft(change: DraftChange): Promise<void> {
    const { api, logbook } = this.#tools;
    await this.#change(['overview', 'reports', 'log'], () => this.#inWindow(`Ich ändere den Entwurf für ${change.customer}.`, (page) => changeDraft(page, api, logbook, change, { kind: 'user', device: 'desktop' })), 'Nicht geändert', (detail) => `Unklar, ob der Entwurf geändert ist: ${detail}`);
  }

  /** Schließt einen Entwurf ab, ohne ihn zu verschicken. Fehlt Lexware dafür etwas, kommt `lacks` zurück, und der Entwurf bleibt einer. */
  async finishDraft(draft: DraftView, despite: Lack[]): Promise<{ lacks?: Lack[]; number?: string }> {
    this.#mustMayWrite();
    const { live, api, logbook } = this.#tools, own = { saved: false };
    try {
      const { outcome, detail, lacks, number } = await this.#inWindow(`Ich stelle den Entwurf für ${draft.customer} fertig.`, (page) => finishDraft(page, api, logbook, draft, despite, { kind: 'user', device: 'desktop' }, { own }));
      if (lacks) return { lacks };
      if (outcome !== 'done') throw new Refused('notBooked', outcome === 'failed' ? `Nicht fertiggestellt: ${detail}` : `Unklar, ob der Beleg fertig ist: ${detail}`);
      // Die Belegliste von Lexware hinkt bis zu einer Minute nach.
      this.#entries = this.#entries.map((e) => (e.id === draft.id ? { ...e, status: 'open', openCents: draft.grossCents, ...(number ? { number } : {}) } : e));
      return number ? { number } : {};
    } finally {
      live.send({ type: 'changed', what: ['overview', 'reports', 'log'] });
    }
  }

  /** Löscht einen Entwurf endgültig, nur nach dem Ja des Nutzers zu genau diesem. */
  async deleteDraft(draft: DraftView): Promise<void> {
    const { api, logbook } = this.#tools;
    await this.#change(['overview', 'reports', 'log'], () => this.#inWindow(`Ich lösche den Entwurf für ${draft.customer}.`, (page) => deleteDraft(page, api, logbook, draft, { kind: 'user', device: 'desktop' })), 'Nicht gelöscht', (detail) => `Unklar, ob der Entwurf gelöscht ist: ${detail} Sieh bitte in Lexware nach.`);
  }

  /** Eingangsbelege, die mehrfach da sind. Was Belegritter selbst vom Beleg las, zählt vor dem, was Lexware dort erkannt hat. */
  doubled(): ReceiptPair[] {
    const called = this.#called();
    return doubledReceipts(this.#entries.filter((e) => isExpense(e.type) && e.status !== 'blank').map((e) => {
      const read = this.#receipts.get(e.id), number = read?.number ?? e.number, date = read?.date ?? e.date, names = [read?.supplier, ...bothWays(e.name), called.get(e.id)].filter((n): n is string => !!n);
      return { id: e.id, type: e.type, status: e.status, created: e.created, names, grossCents: e.status === 'unchecked' ? read?.grossCents ?? e.grossCents : e.grossCents, ...(number ? { number } : {}), ...(date ? { date } : {}), ...(e.openCents === undefined ? {} : { openCents: e.openCents }) };
    }));
  }
  async viewDoubled(pair: ReceiptPair): Promise<DoubledReceipt> {
    this.#mustMayWrite();
    if (this.#tools.practice) throw new Refused('practice', 'Belege löschen kann ich im Übungsbetrieb nicht. Ich kann den doppelten aber beiseitelegen, dann bucht ihn niemand.');
    return viewDoubled(this.#tools.api, pair);
  }

  /** Löscht das doppelte Stück eines Eingangsbelegs, nur nach dem Ja des Nutzers zu genau diesem. */
  async deleteReceipt(doubled: DoubledReceipt): Promise<void> {
    this.#mustMayWrite();
    const { live, api, logbook, questions } = this.#tools, { id, names } = doubled.drop;
    try {
      const { outcome, detail } = await this.#inWindow(`Ich lösche den doppelten Beleg von ${names[0]}.`, (page) => deleteReceipt(page, api, logbook, doubled, { kind: 'user', device: 'desktop' }));
      if (outcome !== 'done') throw new Refused('notBooked', outcome === 'failed' ? `Nicht gelöscht: ${detail}` : `Unklar, ob der Beleg gelöscht ist: ${detail} Sieh bitte in Lexware nach.`);
      // Zu einem Beleg, den es nicht mehr gibt, bleibt nichts zu fragen.
      for (const q of questions.open().filter((o) => o.receipt.id === id)) questions.answer(q.id, { kind: 'leave', device: 'desktop', finished: true });
      this.#receipts.delete(id);
      this.#deleted.add(id);
      this.#entries = this.#entries.filter((e) => e.id !== id);
    } finally {
      this.#shares.forget(id);
      live.send({ type: 'changed', what: ['overview', 'questions', 'receipts', 'reports', 'log'] });
    }
  }

  /** Trägt an einem Angebot ein, was der Kunde geantwortet hat. */
  async markQuote(quote: { id: string; number: string; customer: string; as: QuoteAnswer }): Promise<void> {
    const { api, logbook } = this.#tools;
    await this.#change(['overview', 'reports', 'log'], () => this.#inWindow(`Ich trage die Antwort am Angebot ${quote.number} ein.`, (page) => markQuote(page, api, logbook, quote, { kind: 'user', device: 'desktop' }), { after: () => this.#refresh() }), 'Nicht eingetragen');
  }

  /** Bucht aus, was an einer eigenen Rechnung offen ist und nicht mehr kommt. `openCents` ist der Betrag, den der Nutzer gesehen hat. */
  async writeOff(id: string, openCents: number, why: string): Promise<void> {
    const { live, api, logbook, today } = this.#tools;
    await this.#change(['overview', 'transactions', 'reports', 'log'], () => this.#safely(async () => {
      const page = await this.#openToWrite();
      return live.step('browser', 'Ich buche die Forderung aus.', () => writeOff(page, api, logbook, { id, openCents, why, date: today(), trigger: { kind: 'user', device: 'desktop' } }));
    }, { after: () => this.#reload() }), 'Nicht ausgebucht');
  }

  /** Storniert endgültig. Wie beim Verschicken gibt es dafür weder Regel noch Takt. */
  async cancelInvoice(invoice: InvoiceView, reason: string): Promise<void> {
    this.#mustMayWrite();
    const { live, api, logbook } = this.#tools;
    try {
      const { outcome, detail } = await this.#inWindow(`Ich storniere die Rechnung ${invoice.number}.`, (page) => cancelInvoice(page, api, logbook, invoice, reason, { kind: 'user', device: 'desktop' }));
      if (outcome !== 'done') throw new Refused('notBooked', outcome === 'failed' ? `Nicht storniert: ${detail}` : `Unklar, ob die Rechnung storniert ist: ${detail} Sieh bitte in Lexware nach.`);
      // Sonst stünde sie auf der Seite „Berichte“ weiter unter den offenen.
      this.#entries = this.#entries.map((e) => (e.id === invoice.id ? { ...e, status: 'voided', openCents: 0 } : e));
    } finally {
      live.send({ type: 'changed', what: ['overview', 'reports', 'log'] });
    }
  }

  /** Legt zu einer Rechnung eine Gutschrift oder zu einer stornierten die neue Rechnung an, immer als Entwurf. */
  async draftFollowUp(invoice: InvoiceView, follow: Follow): Promise<void> {
    this.#mustMayWrite();
    const { live, api, logbook, today } = this.#tools;
    await this.#safely(async () => {
      try {
        const { outcome, detail } = await draftFollowUp(api, logbook, invoice, follow, today(), { kind: 'user', device: 'desktop' });
        if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht angelegt')}: ${detail}`);
      } finally {
        live.send({ type: 'changed', what: ['overview', 'log'] });
      }
    });
  }

  /** Belege, aus denen eine Rechnung, eine Auftragsbestätigung oder ein Lieferschein werden kann. */
  sources(target: Target): Entry[] { return sourcesFor(this.#entries, target); }

  async viewSource(source: Source, target: Target, differs: Differs = {}): Promise<SourceView> {
    this.#mustMayWrite();
    if (this.#tools.practice && target !== 'invoice') throw new Refused('practice', 'Auftragsbestätigungen und Lieferscheine gibt es im Übungsbetrieb nicht.');
    return viewSource(this.#tools.api, source, target, differs);
  }

  async carryForward(source: Source, target: Target, grossCents: number, differs: Differs = {}): Promise<{ id?: string; number?: string }> {
    this.#mustMayWrite();
    const { live, api, logbook, today } = this.#tools;
    return this.#safely(async () => {
      try {
        const { outcome, detail, id, number } = await carryForward(api, logbook, { source, target, grossCents, differs, today: today(), trigger: { kind: 'user', device: 'desktop' } });
        if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht angelegt')}: ${detail}`);
        return { ...(id ? { id } : {}), ...(number ? { number } : {}) };
      } finally {
        live.send({ type: 'changed', what: ['log'] });
      }
    });
  }

  /** Vorhaben, zu denen sich ein Abschlag oder die Schlussrechnung schreiben lässt. */
  async projects(kind: 'downPayment' | 'closingInvoice', fits: (customer: string) => boolean): Promise<Project[]> {
    this.#mustMayWrite();
    if (this.#tools.practice) throw new Refused('practice', 'Abschläge gibt es im Übungsbetrieb nicht.');
    const entries = this.#entries.filter((e) => fits(e.name));
    return kind === 'downPayment' ? openProjects(this.#tools.api, entries) : projectsWithDownPayments(this.#tools.api, entries);
  }
  planDownPayment(wish: DownPaymentWish, of: { project?: Project; customer?: string }): Promise<DownPaymentPlan> { this.#mustMayWrite(); return planDownPayment(this.#tools.api, wish, of, this.#tools.today()); }
  planClosing(project: Project): Promise<ClosingPlan> { this.#mustMayWrite(); return planClosing(this.#tools.api, project); }

  /** Legt eine bestätigte Abschlags- oder Schlussrechnung als Entwurf an. */
  async createProjectInvoice(plan: DownPaymentPlan | ClosingPlan): Promise<void> {
    const { live, api, logbook, today } = this.#tools, order = { today: today(), trigger: { kind: 'user', device: 'desktop' } } as const;
    await this.#change(['overview', 'log'], () => this.#safely(async () => {
      const page = await this.#openToWrite();
      return live.step('browser', `Ich lege die ${'claimCents' in plan ? 'Schlussrechnung' : 'Abschlagsrechnung'} als Entwurf an.`, () => ('claimCents' in plan ? createClosing(page, api, logbook, plan, order) : createDownPayment(page, api, logbook, plan, order)));
    }, { after: () => this.#refresh() }), 'Nicht angelegt');
  }

  planSeries(invoiceId: string, wish: SeriesWish): Promise<SeriesPlan> {
    this.#mustMayWrite();
    if (this.#tools.practice) throw new Refused('practice', 'Serienrechnungen gibt es im Übungsbetrieb nicht.');
    return planSeries(this.#tools.api, invoiceId, wish);
  }

  series(): Promise<RunningSeries[]> {
    if (this.#tools.practice) throw new Refused('practice', 'Serienrechnungen gibt es im Übungsbetrieb nicht.');
    return this.#safely(() => readSeries(this.#tools.api));
  }

  /** Hält eine Serie an oder setzt sie ab `next` fort. */
  async changeSeries(series: RunningSeries, next?: string): Promise<void> {
    const { api, logbook, today } = this.#tools;
    await this.#change(['log'], () => this.#inWindow(next ? 'Ich setze die Serie fort.' : 'Ich halte die Serie an.', (page) => changeSeries(page, api, logbook, series, next, { today: today(), trigger: { kind: 'user', device: 'desktop' } })), 'Nicht geändert');
  }

  /** Legt eine bestätigte Serienvorlage an. Zurück kommt, was Lexware für eine E-Rechnung fehlt. Dann ist noch nichts gespeichert. */
  async createSeries(plan: SeriesPlan, withoutEInvoice: boolean): Promise<string[] | undefined> {
    this.#mustMayWrite();
    const { live, api, logbook, today } = this.#tools;
    try {
      const { outcome, detail, missing } = await this.#safely(async () => {
        const page = await this.#openToWrite();
        return live.step('browser', 'Ich lege die Serienrechnung an.', () => createSeries(page, api, logbook, plan, { today: today(), trigger: { kind: 'user', device: 'desktop' }, withoutEInvoice }));
      });
      if (missing) return missing;
      if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht angelegt')}: ${detail}`);
      return undefined;
    } finally {
      live.send({ type: 'changed', what: ['log'] });
    }
  }

  /** Zeigt, was im Entwurf stünde. In Lexware ändert sich noch nichts. */
  async proposeSales(wish: SalesWish, sentence: string): Promise<SalesPreview> {
    this.#mustMayWrite();
    const { api, today } = this.#tools, usual = wish.taxPercent === undefined && wish.items.some((i) => i.taxPercent === undefined) ? await this.#usualTax(wish.customer) : undefined;
    const plan = await planSales(api, usual ? { ...wish, taxPercent: usual.percent } : wish, today());
    const draft = randomUUID();
    this.#sales.set(draft, { plan, sentence });
    const { kind, contact, items, tax, totals, date, serviceDay, serviceUntil, validUntil, discount, introduction, remark, terms } = plan, taxes = taxShares(items, tax, discount);
    return { draft, kind, customer: contact.name, ...(terms ? { terms: termsText(terms) } : {}), items: items.map(({ taxPercent = tax.percent, ...i }) => ({ ...i, ...(taxes.length > 1 ? { taxPercent } : {}), cents: itemCents(i) })), prices: tax.type, taxes, ...(usual ? { taxFrom: usual } : {}), ...totals, date, ...(serviceDay ? { serviceDay, ...(serviceUntil ? { serviceUntil } : {}), ...(wish.serviceDay ? {} : { serviceAssumed: true as const }) } : {}), ...(discount ? { discount: { ...discount, cents: discountCents(items, discount) } } : {}), ...(validUntil ? { validUntil } : {}), ...(introduction ? { introduction } : {}), ...(remark ? { remark } : {}) };
  }

  /** Nennt der Nutzer keinen Steuersatz, gilt der aus der letzten Rechnung an diesen Kunden, sonst aus der letzten überhaupt. */
  async #usualTax(customer: string): Promise<{ percent: 7 | 19; number: string } | undefined> {
    const past = this.#entries.filter((e) => e.type === 'invoice' && !['draft', 'voided'].includes(e.status)).sort((a, b) => (b.date ?? b.created).localeCompare(a.date ?? a.created));
    if (past.length === 0 || isTaxFree(await this.#tools.api.get<TaxSettings>('/profile'))) return undefined;
    const own = past.filter((e) => containsName(e.name, customer)), others = past.filter((e) => !own.includes(e));
    // Eine Rechnung ganz ohne Umsatzsteuer sagt über die nächste nichts. Dann gilt die davor, aber weit zurück sucht er nicht.
    for (const { id, number = '' } of [...own.slice(0, 3), ...others.slice(0, 3)]) {
      const percent = await taxRateOf(this.#tools.api, id);
      if (percent === 'several') throw new Refused('missing', `In deiner Rechnung ${number} steht mehr als ein Steuersatz. Sag mir bitte für jede Position, ob 7 oder 19 % gelten.`);
      if (percent !== 'none') return { percent, number };
    }
    throw new Refused('missing', 'In deinen letzten Rechnungen steht keine Umsatzsteuer. Sag mir bitte, ob diesmal 7 oder 19 % gelten.');
  }

  async createSales(draft: string): Promise<void> {
    this.#mustMayWrite();
    const { live, api, logbook } = this.#tools;
    const sales = this.#sales.get(draft);
    if (!sales) throw new Refused('unknownDraft', 'Diesen Entwurf gibt es hier nicht mehr. Sieh in Lexware nach, ob er schon angelegt ist, und schreib ihn sonst noch einmal.');
    await this.#safely(async () => {
      // Vor dem Schreiben vergessen: Ein zweiter Klick legt nie einen zweiten Entwurf an.
      this.#sales.delete(draft);
      try {
        const { outcome, detail } = await createSalesDraft(api, logbook, sales.plan, sales.sentence, { kind: 'user', device: 'desktop' });
        if (outcome !== 'done') throw new Refused('notBooked', `${missed(outcome, 'Nicht angelegt')}: ${detail}`);
      } finally {
        live.send({ type: 'changed', what: ['log'] });
      }
    });
  }

  /** Der Satz hängt von den Verhältnissen des Nutzers ab. Er steht nur im Arbeitsspeicher. */
  setTaxShare(percent: number | null): void {
    this.#taxShare = percent ?? undefined;
    this.#tools.live.send({ type: 'changed', what: ['reports'] });
  }

  /** Einträge ins Kassenbuch ohne Beleg, die noch gelten, nach ihrer Nummer im Logbuch. */
  cashEntered(): Map<number, BankLine> {
    const log = this.#log().filter((e) => e.outcome === 'done'), gone = log.flatMap((e) => ('cashCancelled' in e ? [{ id: e.id, line: e.cashCancelled }] : []));
    const found = new Map<number, BankLine>();
    for (const e of log) {
      const [line, ...more] = 'lines' in e && e.place === 'cash' ? e.lines : [];
      if (!line || more.length > 0) continue;
      const storno = gone.findIndex((g) => g.id > e.id && g.line.date === line.date && g.line.cents === line.cents);
      if (storno >= 0) gone.splice(storno, 1); else found.set(e.id, line);
    }
    return found;
  }

  log(): LogRow[] {
    const cash = this.cashEntered(), released = this.#tools.logbook.released();
    const payment = (e: AnyEntry) => {
      const id = 'paidBy' in e ? e.paidBy : 'transaction' in e ? e.transaction.id : undefined;
      return id !== undefined && e.outcome === 'done' && e.id > (released.get(id) ?? 0) ? { payment: id } : {};
    };
    const current = new Set<number>(), seen = new Set<string>();
    for (const e of this.#log().reverse()) {
      if (!('voucherId' in e) || e.outcome !== 'done' || kinds(e.before.items) === kinds(e.after.items) || seen.has(e.voucherId)) continue;
      seen.add(e.voucherId);
      current.add(e.id);
    }
    return this.#log().reverse().map((e) => ({ ...logRow(e), ...(current.has(e.id) ? { current: true as const } : {}), ...(cash.has(e.id) ? { cash: true as const } : {}), ...payment(e) }));
  }

  /** Der Nutzer hat in Lexware nachgesehen, wie eine unklare Änderung ausging. Ohne das bliebe alles Weitere gesperrt, wenn sich der Beleg seither verändert hat. */
  async settleEntry(id: number, happened: boolean): Promise<void> {
    const { live, logbook } = this.#tools;
    await live.exclusive(undefined, async () => {
      const entry = logbook.list().find((e) => e.id === id);
      if (!entry || (entry.outcome ?? 'unclear') !== 'unclear') throw new Refused('settled', 'Zu diesem Eintrag ist nichts mehr zu klären.');
      logbook.conclude(id, happened ? 'done' : 'failed', `Du hast in Lexware nachgesehen: ${happened ? 'Die Änderung ist dort angekommen.' : 'Die Änderung ist dort nicht angekommen.'}`);
    });
    live.send({ type: 'changed', what: ['overview', 'receipts', 'transactions', 'reports', 'log'] });
  }

  /** Nur was eine Kategorie festgelegt hat und so in Lexware steht, das Neueste zuerst. */
  bookings(): LogRow[] {
    const released = this.#tools.logbook.released();
    return this.#log().filter((e) => e.outcome === 'done' && (('transaction' in e && e.id > (released.get(e.transaction.id) ?? 0)) || ('voucherId' in e && kinds(e.before.items) !== kinds(e.after.items)))).reverse().map(logRow);
  }

  /** Holt den Stand der Belege neu, solange nichts anderes läuft. Während einer Aufgabe gilt der letzte. */
  async freshen(): Promise<void> {
    const { live } = this.#tools;
    if (live.busy) return;
    await live.exclusive(undefined, () => this.#refresh());
    live.send({ type: 'changed', what: ['overview', 'receipts', 'reports'] });
  }

  /** Sieht von sich aus nach neuen Belegen. Bei *Nur ansehen* liest er nur, bei *Arbeiten* lädt er den Ordner hoch und bucht, was eine Regel ohne Rückfrage erlaubt. Was der Nutzer im Lexware-Fenster gerade vor sich hat, bleibt unberührt. */
  async round(): Promise<Outcome & { /** So viele Rückfragen kamen dazu. */ asked: number; /** Für die Umsätze fehlt die Anmeldung bei Lexware. */ signedOut?: true }> {
    const { questions, live } = this.#tools;
    const before = new Set(questions.open().map((q) => q.id));
    let signedOut: true | undefined;
    const outcome = await this.#carry('round', async () => {
      const work = this.stage !== 'read';
      await this.#settleLater();
      if (work && (await this.inbox()).waiting.length > 0) await this.#uploadReceipts(true);
      else await this.#refresh();
      if (this.#canRead()) await this.#readFresh(work);
      if (!this.#tools.aside) return;
      const knownOut = this.#signedIn === false;
      live.mayContinue();
      try {
        await this.#tools.aside(async (page) => {
          this.#tab = page;
          try { await (work ? this.#linkTransactions(page) : this.#readTransactions(page)); if (work) await this.#transfersByRule(page); if (this.#noMoney !== this.#tools.today()) await this.#readMoney(page); } finally { this.#tab = undefined; }
        });
        if (this.#tools.mail?.postbox.mailbox) await this.#searchMail(true);
      } catch (error) {
        if (live.stopping || error instanceof Stopped) throw error;
        // Was mit den Belegen schon erledigt ist, gilt trotzdem.
        if (!(error instanceof NotSignedIn)) { live.note('local', explain(error), 'failed'); return; }
        // Gesagt wird es nur einmal. Nachgesehen wird jede Runde, denn der Nutzer kann sich auch direkt im Fenster anmelden.
        this.#signedIn = false;
        if (!knownOut) signedOut = true;
      }
    });
    return { ...outcome, asked: questions.open().filter((q) => !before.has(q.id)).length, ...(signedOut ? { signedOut } : {}) };
  }

  async #readFresh(work: boolean): Promise<void> {
    const asked = this.#asked(), left = this.#left();
    // Nur angesehen ist noch nicht gebucht. Bei *Arbeiten* kommt auch dran, was er vorher bloß gezeigt hat.
    const fresh = this.#waiting().filter((e) => (work || !this.#receipts.has(e.id)) && !asked.has(e.id) && !left.has(e.id)).slice(0, perRound).map((e) => e.id);
    if (fresh.length > 0) await this.#receiptsJob(work, fresh, this.#entries);
  }

  /** Beginnt den Auftrag. Wirft sofort, wenn er nicht beginnen kann; danach steht im Ergebnis, wie er ausging. */
  begin(order: InnerJob): Promise<Outcome> {
    const { job } = order;
    if (this.over && !withoutSubscription.includes(job)) throw new Refused('subscription', this.over);
    if (writing.includes(job)) this.#mustMayWrite();
    return this.#carry(job, () => this.#run(order));
  }

  #carry(job: Task, work: () => Promise<void>): Promise<Outcome> {
    const { live } = this.#tools;
    if (!live.accepts) throw new Busy(live.paused);
    return live.exclusive(job, async () => {
      let before = 0, ok = true, stopped = false, attempt = 0, waited = false;
      // Lässt der Nutzer nach einem Halt weitermachen, beginnt der Auftrag von vorn. So sieht er auch, was der Nutzer inzwischen selbst geändert hat. Ist unklar, ob etwas geklappt hat, wiederholt er nichts.
      for (;;) {
        before = live.activity.steps.at(-1)?.id ?? 0;
        const known = this.#log().at(-1)?.id ?? 0;
        ok = true; stopped = waited = false; attempt++;
        live.begin();
        this.#recovery.takeMissed();
        let problem: unknown;
        try {
          await work();
        } catch (error) {
          problem = error;
          // Der Takt kommt von selbst wieder. Alles andere hat der Nutzer bestellt, deshalb wartet es und beginnt noch einmal. Fertiges erkennt der Auftrag dabei.
          if (job !== 'round' && !live.wasCut && attempt < mostAttempts && await this.#recovery.overcome(error).catch((e: unknown) => { waited = isStop(e); return false; })) continue;
          if (error instanceof NotSignedIn) this.#signedIn = false;
          // Ein geschlossenes Fenster ist auch ein Stopp, meldet sich aber mit einem technischen Fehler.
          stopped = waited || isStop(error) || ((live.stopping || live.wasCut) && !(error instanceof LexwareError) && !isOffline(error));
          const unsure = stopped ? this.#log().filter((e) => e.id > known && asksUser(e)) : [];
          ok = stopped && unsure.length === 0;
          const text = !stopped ? explain(error) : ok ? live.paused ? 'Angehalten. Lässt du mich weitermachen, fange ich damit noch einmal an. Was fertig ist, bleibt fertig.' : 'Angehalten. Ich mache nichts weiter.' : `Angehalten. Unklar ist, ob das noch geklappt hat: ${unsure.map((e) => e.subject).join('; ')}. Sieh bitte in Lexware nach.`;
          live.note('local', text, ok ? 'done' : 'failed');
        } finally {
          live.send({ type: 'changed', what: ['overview', 'inbox', 'receipts', 'questions', 'transactions', 'suggestions', 'reports', 'log'] });
        }
        if (!stopped && problem === undefined && this.#recovery.takeMissed() && attempt < mostAttempts) continue;
        if (!stopped || !ok) break;
        const asked = live.paused;
        if (await live.continued()) continue;
        if (asked) live.note('local', 'Verworfen. Ich mache nichts weiter.');
        break;
      }
      const note = live.lastNote;
      return { ok, stopped, text: note && note.id > before ? note.text : 'Fertig.', problems: [...live.problems] };
    }).catch((error: unknown) => {
      // Wer angehalten wird, bevor er dran war, hat nichts getan.
      if (error instanceof Stopped) return { ok: true, stopped: true, text: 'Angehalten, bevor es losging.', problems: [] };
      throw error;
    });
  }

  #run({ job, month = '', receipt, receipts, onlyAsk, binder, seen }: InnerJob): Promise<void> {
    switch (job) {
      case 'loadReading': return this.#loadReading();
      case 'signIn': return this.#signIn();
      case 'checkSubscription': return this.#checkSubscription();
      case 'checkTariff': return this.#checkTariff();
      case 'uploadReceipts': return this.#uploadReceipts();
      case 'previewReceipts': return this.#receiptsJob(false);
      case 'bookReceipts': return this.#receiptsJob(true, receipts ?? (receipt === undefined ? undefined : [receipt]), undefined, onlyAsk);
      case 'fetchFromBank': return this.#fetchFromBank();
      case 'readTransactions': return this.#readTransactions().then((page) => this.#readMoney(page));
      case 'linkTransactions': return this.#linkTransactions(undefined, seen);
      case 'searchMail': return this.#searchMail();
      case 'searchAmazon': return this.#searchAmazon();
      case 'suggestRules': return this.#suggestRules();
      case 'reviewBookings': return this.#reviewBookings();
      case 'readMonth': return this.#readMonth(month);
      case 'exportMonth': return this.#exportMonth(month);
      case 'checkBooks': return this.#checkBooks();
      case 'collectBinder': return binder ? this.#collectBinder(binder) : Promise.reject(new Error('Für die Belegmappe fehlt der Zeitraum.'));
    }
  }

  async #readTaxes(counted: Entry[]): Promise<Map<string, Taxed>> {
    const { live, api } = this.#tools;
    const taxes = await readTaxCents({ get: (path) => { live.mayContinue(); return api.get(path); } }, counted, this.#shares);
    const without = counted.filter((e) => !taxes.has(e.id));
    if (without.length > 0) throw new Error(`Lexware nennt zu ${without.length === 1 ? 'einem Beleg' : `${without.length} Belegen`} keine Umsatzsteuer: ${without.slice(0, 3).map((e) => `${e.name || 'Ohne Namen'}${e.number ? `, Nr. ${e.number}` : ''}`).join('; ')}. Ohne sie wäre der Überblick falsch.`);
    return taxes;
  }

  /** Alle Belege, die Schlussrechnungen des Zeitraums nur mit dem, was ihre Abschläge noch nicht enthalten. Sonst zählte dasselbe Geld zweimal. */
  async #countedOnce({ from, to }: Period): Promise<Entry[]> {
    const unread = mayClose(this.#entries).filter((e) => e.date && e.date.slice(0, 7) >= from && e.date.slice(0, 7) <= to && !this.#closings.has(e.id));
    if (unread.length > 0) for (const [id, taxed] of await this.#safely(() => this.#readTaxes(unread))) this.#closings.set(id, taxed);
    return withoutAdvances(this.#entries, this.#closings);
  }

  /** Umsatzsteuer der Monate, geschätzt nach Belegdatum, und was dort noch zu klären ist. Liest nur. */
  async vat(months: string[]): Promise<VatRow> {
    const { entries, taxes, cash } = await this.#safely(async () => {
      await this.#refresh();
      const now = this.#entries;
      return { entries: now, taxes: await this.#readTaxes(months.flatMap((m) => countedInMonth(now, m))), cash: await this.#cashFor(months) };
    });
    const transactions = this.#marked();
    const reports = months.map((m) => monthReport(entries, m, taxes));
    const sum = (of: (r: (typeof reports)[number]) => number) => reports.reduce((s, r) => s + of(r), 0);
    const todos = months.flatMap((m) => monthTodos(entries, transactions, m, this.#tools.today(), cash).map((t) => ({ ...t, message: months.length === 1 ? t.message : `${monthLabel(m)}: ${t.message}` })));
    return {
      ...(todos.some((t) => t.kind === 'takings') ? { withoutTakings: true as const } : {}), todos: todos.map((t) => t.message),
      count: sum((r) => r.income.count + r.expenses.count), incomeTaxCents: sum((r) => r.income.taxCents), expenseTaxCents: sum((r) => r.expenses.taxCents), vatCents: sum((r) => r.vatCents),
    };
  }

  /** Einnahmen und Ausgaben mehrerer Monate aus der Belegliste. */
  /** `aside`: Um so viele Belege kümmert sich der Nutzer selbst, etwa um eine Kartenabrechnung. Ob sie in die Summe gehören, weiß nur er. */
  /** `name`: nur, was zu diesem Kunden oder Lieferanten gehört. Welche Namen er dabei gezählt hat, steht in `names`. Unter einem Sammelkontakt steht der echte nur im Logbuch. */
  async sums(period: Period, name?: string): Promise<ReturnType<typeof periodSums> & { aside: number }> {
    const listed = await this.#countedOnce(period);
    const called = this.#called(), real = (e: Entry) => (called.get(e.id) ?? '').replace(/, Nr\. .*$/, ''), named = (e: Entry) => [...bothWays(e.name), real(e)].filter(Boolean);
    const whole = (e: Entry) => named(e).some((n) => containsName(n, name!) || (n.length >= 3 && containsName(name!, n)));
    // Erst ganze Wörter: „Bahn“ meint nicht die Bahnhofsapotheke. Schreibt sich der Name nirgends so, zählt auch ein Teil.
    const fits = name === undefined ? () => true : this.#entries.some(whole) ? whole : (e: Entry) => named(e).some((n) => plain(n).includes(plain(name)));
    const left = this.#left(), own = this.#entries.filter((e) => left.has(e.id) && !left.get(e.id)!.finished);
    const entries = listed.map((e) => (collectiveContact.test(e.name) && real(e) ? { ...e, name: real(e) } : e));
    return { ...periodSums(entries, period, (e) => !left.has(e.id) && fits(e), this.#tools.today().slice(0, 7)), aside: periodSums(own, period, fits).unbooked };
  }

  #ownShares: ShareStore | undefined;
  get #remarks(): RemarkStore { return this.#tools.remarks ?? (this.#ownRemarks ??= new RemarkStore(':memory:')); }
  #ownRemarks: RemarkStore | undefined;
  get #shares(): ShareStore { return this.#tools.shares ?? (this.#ownShares ??= new ShareStore(':memory:')); }

  /** Was in einem Zeitraum für eine Kategorie ausgegeben wurde, etwa für Miete. `unbooked` hat noch keine Kategorie und fehlt darin. */
  async spent(period: Period, category: string): Promise<Spent & { unbooked: number }> {
    const { live, api } = this.#tools, left = this.#left(), entries = this.#entries.filter((e) => !left.has(e.id));
    const sum = await this.#safely(() => spentOn(api, this.#shares, entries, { ...period, category }, (text, work) => live.step('api', text, work), () => live.mayContinue()));
    return { ...sum, unbooked: periodSums(entries, period, (e) => isExpense(e.type)).unbooked };
  }

  /** Gebuchte Steuern, die in Lexware unter einer anderen Kategorie stehen als vorgesehen. */
  async reviewTaxes(period: Period): Promise<TaxReview> {
    const { live, api } = this.#tools, company = isCorporation(this.#form);
    return this.#safely(() => live.step('api', 'Ich sehe nach, unter welcher Kategorie deine Steuern stehen.', () => reviewTaxes(api, this.#entries, period, company, () => live.mayContinue())));
  }

  /** Liest das Kassenbuch, wenn in einem der Monate Tageseinnahmen fehlen. Dort stehen vielleicht welche ohne Beleg. */
  async #cashFor(months: string[]): Promise<CashLine[] | undefined> {
    const { live, today } = this.#tools, lines = this.#transactions.map((r) => r.transaction);
    if (!months.some((m) => monthTodos(this.#entries, lines, m, today()).some((t) => t.kind === 'takings'))) return undefined;
    try {
      const page = await this.#tools.page();
      await this.#checkAccount(page);
      return await live.step('browser', 'Ich sehe im Kassenbuch nach.', () => readCash(page));
    } catch (error) {
      if (isStop(error) || live.stopping) throw error;
      // Die Summen aus den Belegen gelten auch ohne Kassenbuch. Der Hinweis im Bericht sagt dann, dass der Nutzer dort selbst nachsehen muss.
      live.note('local', `Das Kassenbuch konnte ich nicht lesen: ${explain(error)}`);
      return undefined;
    }
  }

  async #readMonth(month: string): Promise<void> {
    const { live } = this.#tools;
    await this.#refresh();
    const entries = this.#entries;
    const counted = countedInMonth(entries, month);
    const taxes = await this.#readTaxes(counted);
    const cash = await this.#cashFor([month]);
    this.#month = { month, entries, taxes, ...(cash ? { cash } : {}) };
    live.note('local', counted.length === 0 ? 'In diesem Monat gibt es keine gebuchten Belege.' : `Fertig. ${counted.length} ${counted.length === 1 ? 'Beleg' : 'Belege'} zusammengezählt.`);
  }

  async #exportMonth(month: string): Promise<void> {
    const { live, logbook, inbox } = this.#tools;
    await this.#refresh();
    const { count } = this.handover(month);
    const page = await this.#tools.page();
    await this.#checkAccount(page);
    live.mayContinue();
    this.#export = await live.step('browser', `Ich lasse Lexware den ${monthLabel(month)} zusammenstellen und lade die Datei herunter.`, () => exportMonth(page, logbook, { month, expected: count, folder: join(inbox, advisorFolder), trigger: { kind: 'user', device: 'desktop' }, mayContinue: () => live.mayContinue() }));
    live.note('local', `Fertig. ${this.#export.count} ${this.#export.count === 1 ? 'Beleg liegt' : 'Belege liegen'} in der Datei.`);
  }

  /** Sucht zu Abbuchungen ohne Beleg die Rechnung im Postfach. Ändert nichts in Lexware: Gefundenes liegt danach im Belegordner. */
  async #searchMail(alone = false): Promise<void> {
    const { mail } = this.#tools;
    if (!mail) throw new Refused('practice', 'Im Übungsbetrieb gibt es kein Postfach.');
    const { mailbox } = mail.postbox;
    if (!mailbox) throw new Refused('mail', 'Dein Postfach ist noch nicht verbunden. Das machst du auf der Seite „Belege“.');
    try {
      await this.#hunt({ alone, start: async () => ({ mailbox }) });
    } catch (error) {
      if (error instanceof MailSignedOut) mail.postbox.expired(error.message);
      throw error;
    }
  }

  /** Dasselbe in den Bestellungen bei Amazon. Das geschieht nur auf Wunsch, denn Amazon fragt dabei oft nach der Anmeldung. */
  async #searchAmazon(): Promise<void> {
    const { live } = this.#tools;
    if (!this.#tools.mail) throw new Refused('practice', 'Im Übungsbetrieb gibt es kein Konto bei Amazon.');
    await this.#hunt({ portal: 'Amazon', fits: isAmazon, start: async () => {
      const amazon = new Amazon(await this.#tools.page(), { mayContinue: () => live.mayContinue() });
      await live.step('browser', 'Ich öffne deine Bestellungen bei Amazon. Fragt Amazon nach der Anmeldung, machst du das bitte selbst. Ich warte so lange.', () => { live.yourTurn(true); return amazon.signIn().finally(() => { live.yourTurn(false); }); });
      return { mailbox: amazon, queries: orderQueries, ownSender: true };
    } });
  }

  async #hunt({ portal, alone = false, fits = () => true, start }: { portal?: string; alone?: boolean; fits?: (t: Transaction) => boolean; start: () => Promise<Pick<Parameters<typeof searchMail>[0], 'mailbox' | 'queries' | 'ownSender'>> }): Promise<void> {
    const { live, inbox: folder, readFile, today } = this.#tools, { searches } = this.#tools.mail!;
    if (!this.#transactionsRead) await this.#readTransactions();
    const missing = this.#openPayments().filter((t) => isMissing({ transaction: t.transaction, match: t.match }) && fits(t.transaction)).map((t) => t.transaction);
    const { now, left } = dueForSearch(missing, searches.all(), await waitingFiles(folder), today(), alone);
    if (now.length === 0) {
      if (!alone) live.note('local', `Es gibt keine Abbuchung${portal ? ` von ${portal}` : ''}, zu der ich noch einen Beleg suchen müsste.`);
      return;
    }
    const source = await start();
    const results = await live.step(portal ? 'browser' : 'local', `Ich suche ${portal ? `bei ${portal}` : 'in deinem Postfach'} nach ${oneOrMany(now.length, 'einem fehlenden Beleg', 'fehlenden Belegen')}.`, () => searchMail({ ...source, folder, read: readFile, ownName: this.#company }, now.map((t) => ({ ...t, cents: restCents(t) })), {
      mayContinue: () => live.mayContinue(),
      report: (h) => {
        const { name, cents } = now.find((t) => t.id === h.id)!;
        if (h.did === 'failed') { live.note('local', `${name}, ${euro(cents)}: ${h.why}`, 'failed'); return; }
        const { id, ...outcome } = h, result = { ...outcome, ...(portal ? { portal } : {}) };
        // Wer bei Amazon nichts findet, hat das Postfach noch nicht durchsucht.
        if (!portal || h.did !== 'nothing') searches.put(id, today(), result);
        if (h.did !== 'nothing' || h.unread) live.note('local', `${name}, ${euro(cents)}: ${mailText(result)}`);
        live.send({ type: 'changed', what: ['inbox', 'transactions'] });
      },
    }));
    const found = results.filter((h) => h.did === 'found').length, unsure = results.filter((h) => h.did === 'unsure').length;
    if (alone && found + unsure === 0) return;
    const from = portal ? `von ${portal}` : 'aus deinem Postfach';
    live.note('local', [
      found === 0 ? `${portal ? `Bei ${portal}` : 'Im Postfach'} war kein eindeutig passender Beleg.` : `${oneOrMany(found, `Ein Beleg ${from} liegt`, `Belege ${from} liegen`)} jetzt im Belegordner.`,
      ...(unsure > 0 ? [`Bei ${oneOrMany(unsure, 'einer Abbuchung', 'Abbuchungen')} bin ich mir nicht sicher. Sieh bitte unter „Umsätze“ nach.`] : []),
      ...(left > 0 && !alone ? [`${oneOrMany(left, 'Eine Abbuchung habe', 'Abbuchungen habe')} ich noch nicht durchsucht. Sag es mir einfach noch einmal.`] : []),
    ].join(' '));
  }

  async #checkBooks(): Promise<void> {
    const { live, api, today } = this.#tools;
    await this.#refresh();
    live.mayContinue();
    this.#findings = reviewBooks(this.#entries, await readContacts(api), today());
    live.note('local', this.#findings.length === 0 ? 'Ich habe nichts gefunden, was aufzuräumen wäre.' : `Fertig. ${this.#findings.length} ${this.#findings.length === 1 ? 'Hinweis' : 'Hinweise'} gefunden.`);
  }

  async #collectBinder(wish: BinderWish): Promise<void> {
    const { live, api, inbox } = this.#tools;
    this.#binder = undefined;
    live.send({ type: 'changed', what: ['reports'] });
    this.#binder = await collectBinder(api, join(inbox, binderFolder), wish, () => live.mayContinue());
    live.note('local', `Fertig. ${this.#binder.count} ${this.#binder.count === 1 ? 'Beleg liegt' : 'Belege liegen'} in der Mappe.`);
  }

  async #uploadReceipts(alone = false): Promise<void> {
    const { live, api, logbook, inbox: folder } = this.#tools, since = new Date(Date.now() - clockSkewMs);
    await resolveUploads({ folder, api, logbook });
    const results = await bringIn({ folder, api, logbook, ...(alone ? { trigger: { kind: 'match' } as const } : {}) }, {
      mayContinue: () => live.mayContinue(),
      report: (b) => {
        live.note('local', `${b.name}: ${broughtText(b)}`, b.did === 'uploaded' ? 'done' : 'failed');
        live.send({ type: 'changed', what: ['inbox', 'log'] });
      },
    });
    const ids = results.flatMap((r) => (r.did === 'uploaded' ? [r.voucherId] : []));
    const uploaded = ids.length;
    const known = results.filter((r) => r.did === 'known').length;
    live.note('local', results.length === 0 ? 'In deinem Ordner liegt kein neuer Beleg.' : `${known > 0 ? `${oneOrMany(known, 'Einen Beleg', 'Belege')} habe ich früher schon hochgeladen und nur einsortiert. ` : ''}${uploaded === 1 ? 'Ein Beleg ist' : `${uploaded} Belege sind`} neu in Lexware.${uploaded > 0 ? ` ${uploaded === 1 ? 'Die Datei liegt' : 'Die Dateien liegen'} jetzt im Unterordner „${doneFolder}“.` : ''}`);
    await this.#refresh();
    if (uploaded === 0) return;
    // Lexware liest neue Belege erst und führt sie danach in der Liste. Ohne das Warten sähe es aus, als wären sie verschwunden.
    const missing = () => ids.filter((id) => !this.#entries.some((e) => e.id === id && e.status !== 'blank')).length;
    await live.step('api', 'Lexware liest die neuen Belege. Ich warte, bis sie in der Liste stehen.', async () => {
      for (const deadline = Date.now() + 180_000; missing() > 0 && Date.now() < deadline;) {
        live.mayContinue();
        await sleep(3000);
        const read = await readNew(api, ids, since);
        this.#entries = [...this.#entries.filter((e) => !read.some((n) => n.id === e.id)), ...read];
      }
    });
    // Was der Nutzer in der Zwischenzeit selbst gebucht hat, muss dabei sein. Sonst fiele ein doppelter Beleg nicht auf.
    await this.#refresh();
    if (missing() > 0) live.note('local', 'Lexware ist noch nicht fertig. Mit „Belege prüfen“ siehst du später, was dazugekommen ist.');
  }

  async #suggestRules(): Promise<void> {
    const { live, api, rules, today } = this.#tools;
    const booked = await readBooked(api, today(), rules.list().map((r) => r.rule), () => live.mayContinue(), rules.declinedSuppliers(), this.#shares);
    const name = new Map(booked.map((b) => [b.id, [b.supplier, b.number && `Nr. ${b.number}`, euro(b.grossCents!), b.categories.join(' und ')].filter(Boolean).join(', ')]));
    // Die mitgelieferten Regeln haben die kleinen Nummern. Jede Nummer kommt nur einmal vor, sonst träfe ein Ja aus einem alten Fenster einen neuen Vorschlag.
    this.#learned = rules.withoutDeclined(suggestRules(booked, rules.list().map((r) => r.rule)))
      .map((suggestion) => ({ id: this.#nextSuggestion++, suggestion, deviating: suggestion.deviating.map((d) => name.get(d) ?? d) }));
    const count = this.#learned.length;
    const seen = `${booked.length === 1 ? 'Einen gebuchten Beleg' : `${booked.length} gebuchte Belege`} angesehen.`;
    live.note('local', count === 0 ? `${booked.length > 0 ? `${seen} ` : ''}Aus deinen Buchungen ergibt sich gerade keine neue Regel. Du kannst mir jederzeit selbst eine sagen, etwa: Holz ist immer Materialeinkauf.` : `${seen} ${count === 1 ? 'Eine Regel schlage' : `${count} Regeln schlage`} ich dir vor.`);
  }

  async #reviewBookings(): Promise<void> {
    const { live, api, logbook } = this.#tools;
    await resolveOpen(api, logbook);
    const { asked, locked, payments, unread } = await reviewBookings({ ...this.#tools, today: this.#tools.today() }, () => live.mayContinue());
    live.note('local', asked === 0 ? (locked.length + payments.length === 0 ? 'Keine Buchung muss berichtigt werden.' : 'Berichtigen kann ich davon selbst nichts.') : `${asked === 1 ? 'Eine Buchung passt' : `${asked} Buchungen passen`} nicht zu deinen heutigen Regeln. Sieh sie dir bei den Rückfragen an.`);
    for (const subject of locked) live.note('local', `${subject}: anders gebucht als nach deinen heutigen Regeln, aber schon bezahlt. Ändere das bitte selbst in Lexware.`, 'failed');
    for (const subject of payments) live.note('local', `${subject}: nach einer früheren Regel als privat gebucht, heute passt das nicht mehr. Sag mir im Gespräch, dass ich die Zuordnung lösen soll.`, 'failed');
    if (unread > 0) live.note('local', `${unread === 1 ? 'Eine Buchung konnte' : `${unread} Buchungen konnten`} nicht verglichen werden, weil der gelesene Text fehlt.`, 'failed');
  }

  async #loadReading(): Promise<void> {
    await this.#tools.loadReading();
    this.#tools.live.note('local', 'Die Texterkennung ist da. Ab jetzt lese ich deine Belege auf diesem Rechner.');
  }

  #canRead(): boolean {
    try { this.#tools.checkReading(); return true; } catch { return false; }
  }

  /** Der Nutzer meldet sich selbst an. Belegritter wartet nur, bis das Dashboard zu sehen ist. */
  /** Mit Frist gibt er irgendwann auf, sonst wartet er, bis der Nutzer angemeldet ist oder anhält. */
  async #signIn(limitMs = Infinity): Promise<void> {
    const { live } = this.#tools, end = Date.now() + limitMs;
    const page = await this.#tools.page();
    live.yourTurn(true);
    await live.step('browser', 'Bitte melde dich bei Lexware an. Ich warte so lange.', async () => {
      await page.goto('https://app.lexware.de/dashboard/');
      const heading = page.locator('h1').filter({ hasText: /\S/ }).first();
      while (!(page.url().includes('/dashboard') && await heading.isVisible().catch(() => false))) {
        live.mayContinue();
        if (Date.now() > end) throw new NotSignedIn('Du bist bei Lexware noch nicht angemeldet. Melde dich an und starte es dann noch einmal.');
        await page.waitForTimeout(1000);
      }
    }).finally(() => { live.yourTurn(false); });
    await this.#checkAccount(page);
    await this.#lookAtTariff(page);
  }

  async #checkAccount(page: Page): Promise<void> {
    await this.#tools.live.step('browser', 'Ich prüfe, ob das richtige Konto angemeldet ist.', () => checkAccount(page, { companyName: this.#company, organizationId: this.#organizationId }));
    this.#signedIn = true;
  }

  /** Ungeprüfte Belege führt Lexware oft ohne Betrag oder mit einem falschen Namen. Hat Belegritter sie schon gelesen, gilt das. */
  #asRead(): Entry[] {
    return this.#entries.map((e) => {
      const row = e.status === 'unchecked' ? this.#receipts.get(e.id) : undefined;
      return row ? { ...e, name: row.supplier, grossCents: row.grossCents ?? e.grossCents, ...(row.number ? { number: row.number } : {}), ...(row.date ? { date: row.date } : {}) } : e;
    });
  }

  /** `listed`: die Belegliste, wenn sie gerade eben gelesen wurde. */
  async #receiptsJob(write: boolean, only?: string[], listed?: Entry[], onlyAsk?: true): Promise<void> {
    const { live, api, rules, questions, logbook, texts, today } = this.#tools;
    this.#tools.checkReading();
    if (write) await resolveOpen(api, logbook, this.#lookingAt());
    this.#looked = new Set();
    const readFile = (file: Uint8Array, of?: string) => live.step('local', of ? `Ich lese den Beleg von ${of.replace(/\.$/, '')}.` : 'Ich lese den Text auf dem Beleg.', () => this.#tools.readFile(file));
    // Was er eben gelöscht hat, nennt die Liste noch eine Weile.
    const known = (listed ?? (this.#deleted.size > 0 ? await readEntries(api) : undefined))?.filter((e) => !this.#deleted.has(e.id));
    const results = await processReceipts({ api, rules, questions, logbook, texts, shares: this.#shares, readFile, today: today() }, {
      write, ...(only ? { only: new Set(only) } : {}), ...(known ? { listed: known } : {}), ...(onlyAsk ? { onlyAsk } : {}), mayContinue: () => live.mayContinue(),
      report: (result) => {
        this.#tools.note?.('decision', { ...result, text: texts.ofVoucher(result.receipt.id) });
        const row = receiptRow(result, this.#taxFree);
        if (result.did === 'booked') this.#shares.forget(row.id);
        this.#receipts.set(row.id, row);
        for (const name of result.receipt.foreignNames ?? []) this.#strangers.add(name);
        const text = texts.ofVoucher(result.receipt.id) ?? '';
        for (const found of [buildingTax(result.receipt, text, today(), this.#asRead()), bigCash(result.receipt, text), gym(result.receipt), hotelAbroad(text, today()), this.#taxFree ? undefined : onlyPdf(result.receipt)]) if (found) this.#onReceipts.set(found.key, found);
        this.#looked.add(row.id);
        live.note('local', `${row.supplier}: ${row.reason}`, result.did === 'booked' && result.booking.outcome !== 'done' ? 'failed' : result.did === 'asked' ? 'asks' : 'done');
        live.send({ type: 'changed', what: ['receipts', ...(write ? ['questions', 'log'] as const : [])] });
      },
    });
    // Ob ein Beleg doppelt ist oder zweimal gekauft wurde, zeigt oft erst das Konto. Die Belege sind dann schon fertig, deshalb scheitert der Auftrag daran nicht.
    if (write && !this.#transactionsRead && results.some((r) => r.did === 'asked' && r.decision.questions.some((q) => q.reason === 'duplicate'))) {
      try { await this.#readTransactions(); } catch (error) {
        if (error instanceof Stopped) throw error;
        live.note('local', `Ein Beleg ist vielleicht doppelt. Auf dem Konto konnte ich dazu nicht nachsehen: ${explain(error)}`, 'failed');
      }
    }
    const looked = results.filter((r) => r.did !== 'left').length, booked = results.filter((r) => r.did === 'booked' && r.booking.outcome === 'done').length, all = count(looked, 'Beleg', 'Belege');
    // Wer buchen lassen wollte, will wissen, wie viel davon geschafft ist. „Fertig“ heißt es nur, wenn nichts übrig bleibt.
    const seen = !write || looked === 0 ? `Fertig. ${all} angesehen.` : booked === looked ? `Fertig. ${all} gebucht.` : `${all} angesehen, ${booked === 0 ? 'noch nichts' : booked === 1 ? 'einen' : booked} davon gebucht.`;
    live.note('local', results.length === 0 ? 'Es gibt keine ungeprüften Belege.' : `${seen}${results.length > looked ? ` ${count(results.length - looked, 'weiterer liegt', 'weitere liegen')} beiseite, wie du gesagt hast.` : ''}`);
    await this.#refresh();
  }

  async #fetchFromBank(): Promise<void> {
    const { live, logbook, practice } = this.#tools;
    if (practice) throw new Refused('practice', 'Das gibt es im Übungsbetrieb nicht, denn hier ist keine Bank angebunden.');
    const page = await this.#tools.page();
    await this.#checkAccount(page);
    live.mayContinue();
    const { outcome, detail, accounts } = await live.step('browser', 'Ich lasse Lexware neue Umsätze bei deiner Bank abrufen.', () => fetchFromBank(page, {
      logbook, trigger: { kind: 'user', device: 'desktop' }, mayContinue: () => live.mayContinue(),
      needsUser: (how) => { live.yourTurn(true); live.note('browser', how === 'confirm' ? 'Gib den Abruf bitte in der App deiner Bank frei. Drück danach in Lexware auf „Bestätigung erfolgt“, denn Lexware merkt die Freigabe nicht von selbst. Ich warte so lange.' : 'Deine Bank fragt nach deiner Freigabe. Bitte erledige das in Lexware, ich warte so lange.'); },
    })).finally(() => { live.yourTurn(false); });
    if (outcome !== 'done') throw new Error(detail);
    for (const account of accounts) if (account.count === undefined) live.note('local', describeFetched(account), 'failed');
    await this.#readTransactions();
    const count = accounts.reduce((sum, a) => sum + (a.count ?? 0), 0);
    const open = this.#openPayments().length;
    live.note('local', `${count === 0 ? 'Es gibt keine neuen Umsätze.' : count === 1 ? 'Ein neuer Umsatz ist da.' : `${count} neue Umsätze sind da.`} ${open === 0 ? 'Alle sind zugeordnet.' : `Insgesamt ${open === 1 ? 'ist einer' : `sind ${open}`} noch nicht zugeordnet.`}`);
  }

  #keepFacts(facts: CompanyFacts, organizationId: string): void {
    this.#facts = { organizationId, readOn: this.#tools.today(), facts };
    if (this.#tools.company) this.#tools.company.own = JSON.stringify(this.#facts);
  }

  /** Liest alles über den Betrieb sofort neu, weil der Nutzer es möchte. */
  async rereadCompany(): Promise<void> {
    const facts = await this.#inWindow('Ich lese in den Einstellungen von Lexware, was für ein Betrieb das ist.', (page) => readCompanyFacts(page));
    const profile = await this.#tools.api.get<{ organizationId: string } & TaxSettings>('/profile');
    this.#small = profile.smallBusiness === true;
    this.#taxFree = isTaxFree(profile);
    this.#keepFacts(facts, profile.organizationId);
  }

  /** Sieht in den Einstellungen nach, wenn das Fenster ohnehin offen ist. Klappt es nicht, geht die Arbeit weiter, und nach dem nächsten Start versucht er es wieder. */
  async #readFacts(page: Page): Promise<void> {
    const { live, company, today } = this.#tools, organizationId = this.#organizationId;
    if (!company || !organizationId || this.#factsTried || !isStale(this.#facts, today())) return;
    this.#factsTried = true;
    try {
      this.#keepFacts(await live.step('browser', 'Ich lese in den Einstellungen von Lexware, was für ein Betrieb das ist.', () => readCompanyFacts(page)), organizationId);
    } catch (error) { live.note('browser', `Die Einstellungen deines Betriebs konnte ich nicht lesen: ${explain(error)}`, 'failed'); }
  }

  /** Sieht nach, wenn das Fenster ohnehin offen ist. Klappt es nicht, geht die Arbeit weiter, und was zuletzt galt, gilt weiter. */
  async #lookAtTariff(page: Page): Promise<void> {
    if (!this.#tools.tariff || this.#tariffTried || !tariffIsStale(this.#tariff, this.#tools.today())) return;
    this.#tariffTried = true;
    try { await this.#readTariff(page); } catch (error) { this.#tools.live.note('browser', `Welche Version von Lexware Office du hast, konnte ich nicht lesen: ${explain(error)}`, 'failed'); }
  }

  async #readTariff(page: Page): Promise<void> {
    const { live, tariff: store, today } = this.#tools, organizationId = this.#organizationId;
    if (!store || !organizationId) return;
    this.#tariff = { organizationId, readOn: today(), tariff: await live.step('browser', 'Ich sehe nach, welche Version von Lexware Office du hast.', () => readTariff(page)) };
    store.own = JSON.stringify(this.#tariff);
  }

  async #checkSubscription(): Promise<void> {
    const { subscription, live } = this.#tools;
    if (!subscription) return;
    await live.step('local', 'Ich sehe nach, ob dein Abo bezahlt ist.', () => subscription.refresh());
    live.note('local', subscription.state?.kind === 'paid' ? 'Danke, dein Abo ist bezahlt.' : 'Eine Zahlung ist bei Stripe noch nicht angekommen. Das dauert manchmal eine Minute, klicke dann bitte noch einmal.');
  }

  /** Der Nutzer hat die Version gewechselt und will den Hinweis loswerden. */
  async #checkTariff(): Promise<void> {
    const page = await this.#tools.page();
    await this.#checkAccount(page);
    await this.#readTariff(page);
    this.#tools.live.note('local', this.tariffWarning ?? 'Deine Version von Lexware Office passt.');
  }

  async #readTransactions(given?: Page): Promise<Page> {
    const { live, api } = this.#tools;
    const page = given ?? await this.#tools.page();
    await this.#checkAccount(page);
    live.mayContinue();
    await this.#lookAtTariff(page);
    live.mayContinue();
    await this.#readFacts(page);
    live.mayContinue();
    const all = await live.step('browser', 'Ich lese die Umsätze in Lexware.', () => readTransactions(page));
    live.mayContinue();
    this.#entries = await catchUp(api, (await readEntries(api)).filter((e) => !this.#deleted.has(e.id)), (id) => this.#receipts.get(id)?.state === 'booked');
    await this.#matchTransactions(all);
    live.note('local', `${oneOrMany(all.length, 'Ein Umsatz', 'Umsätze')} gelesen, ${this.#openPayments().length} ohne Zuordnung.`);
    return page;
  }

  /** Gleicht neu ab, was schon gelesen ist. Ohne gelesene Umsätze sähe das Konto sonst erledigt aus, obwohl niemand nachgesehen hat. */
  async #rematch(): Promise<void> {
    if (this.#transactionsRead) await this.#matchTransactions(this.#transactions.map((r) => r.transaction));
  }

  async #matchTransactions(all: Transaction[]): Promise<void> {
    const { texts } = this.#tools;
    const released = this.#tools.logbook.released();
    // Zuerst die Umbuchungen: Sonst bekäme die Abbuchung für PayPal den Beleg, der zur Zahlung bei PayPal gehört.
    const transit = findTransit(all, this.#company), moved = (t: Transaction) => t.state !== 'assigned' && transit.get(t.id)?.sure;
    const open = all.filter((t) => t.state !== 'assigned' && !moved(t));
    // Bei einem Teil zählt nur, was noch offen ist.
    const lines = open.map((t) => ({ ...t, cents: restCents(t) }));
    const fees = new Map<string, number[]>();
    for (const e of this.#tools.logbook.list()) if ('invoiceId' in e && e.outcome === 'done' && e.feeCents) fees.set(e.invoiceId, [...(fees.get(e.invoiceId) ?? []), e.feeCents]);
    const entries = (await payables(this.#entries, texts, this.#company, this.#tools.rate ?? inEuro)).map((e) => (fees.has(e.id) ? { ...e, dunningFees: fees.get(e.id)! } : e));
    const left = this.#left();
    const remarks = this.#remarks.all(), assigned = assignAround((line) => remarks.get(line.id)?.settled === true, lines, entries, this.#entries.filter((e) => e.status === 'unchecked' && this.#receipts.get(e.id)?.state !== 'booked').map((e) => ({ ...e, aside: left.has(e.id) })));
    const found = markManual(assigned, entries);
    const ruled = this.noPrivate ? found : applyPrivateRules(lines, found, this.#tools.rules.list());
    this.#tools.note?.('match', { lines: lines.map((line, i) => ({ line, found: found[i], ruled: ruled[i] })), candidates: entries });
    // Hat der Nutzer einen Umsatz aufgeteilt, gilt eine Regel für den ganzen Umsatz nicht für den Rest.
    const loan = (line: Transaction): Payment['match'] => {
      const parts = loanParts(line);
      return parts && { kind: 'none', message: `Das ist eine Kreditrate, ${euro(parts.interestCents)} Zinsen und ${euro(parts.repaymentCents)} Tilgung. Einen Beleg brauchst du dafür nicht. Gehört der Kredit zum Betrieb, sag mir, dass ich sie so aufteilen soll.` };
    };
    const matches = found.map((match, i) => {
      const { id, state } = open[i]!;
      return careful(state === 'partial' ? forRest(match, lines[i]!.cents) : match.kind === 'none' ? transit.get(id) ?? loan(lines[i]!) ?? ruled[i]! : ruled[i]!, released.has(id));
    });
    this.#transactionsRead = true;
    // Das Neueste zuerst, über alle Konten hinweg.
    this.#transactions = [...all].sort((a, b) => b.date.localeCompare(a.date)).map((transaction) => {
      const match = moved(transaction) ? careful(transit.get(transaction.id)!, released.has(transaction.id)) : matches[open.indexOf(transaction)];
      return { transaction, ...(match ? { match } : {}) };
    });
    await this.#takeDebits(assigned.flatMap((a, i) => (a.kind === 'vouchers' && a.sure && a.euroCents !== undefined && a.ids.length === 1 ? [{ id: a.ids[0]!, cents: a.euroCents, date: lines[i]!.date }] : [])));
  }

  /** Belege in fremder Währung, deren Abbuchung nun bekannt ist: Damit steht der Betrag in Euro fest, und aus der offenen Rückfrage wird ein Vorschlag. Gebucht wird erst nach dem Ja. */
  async #takeDebits(debits: { id: string; cents: number; date: string }[]): Promise<void> {
    const { api, questions, texts } = this.#tools, ready: string[] = [];
    if (this.stage === 'read') return;
    for (const { id, cents, date } of debits) {
      const receipt = questions.open().find((q) => q.receipt.id === id)?.receipt;
      if (!receipt?.foreign || receipt.told || receipt.kind !== 'invoice' || (receipt.grossCents === cents && receipt.debitedOn === date)) continue;
      const { files } = await api.get<{ files: string[] }>(`/vouchers/${id}`);
      texts.keepOnly(id, files);
      texts.putReading(id, files, debitedReceipt({ ...receipt, foreign: receipt.foreign }, { cents, date }));
      ready.push(id);
    }
    if (ready.length > 0) await this.#receiptsJob(true, ready);
  }

  /** `seen`: Dazu hat der Nutzer Ja gesagt. Im Logbuch steht das dann auch so. */
  async #linkTransactions(given?: Page, seen: NewJob['seen'] = []): Promise<void> {
    const { live } = this.#tools;
    await this.#openToWrite(given);
    const page = await this.#readTransactions(given);
    let linked = 0, unclear = 0;
    for (const row of this.#openPayments()) {
      const { match } = row;
      if (!match || match.kind === 'none' || !match.sure) continue;
      live.mayContinue();
      try {
        const { outcome, detail } = await this.#link(page, row, !('rule' in match) && seen.some((s) => s.id === row.transaction.id && s.message === match.message) ? 'user' : 'job');
        if (outcome === 'done') linked++;
        live.note('local', outcome === 'done' ? `Erledigt und nachgesehen: ${match.message}` : `${row.transaction.name}, ${euro(row.transaction.cents)}: ${detail}`, outcome === 'done' ? 'done' : 'failed');
        live.send({ type: 'changed', what: ['transactions', 'overview', 'log'] });
        // Einmal kann Lexware langsam sein. Zweimal hintereinander hakt es dort.
        unclear = outcome === 'unclear' ? unclear + 1 : 0;
        if (unclear > 1) return live.note('local', 'Ich höre hier auf, denn Lexware zeigt meine Änderungen gerade nicht. Bitte sieh dort nach.', 'failed');
      } catch (error) {
        if (error instanceof Stopped) throw error;
        // Diese eine Zuordnung geht nicht. Die nächste kann trotzdem gehen, solange das Fenster offen ist.
        if (page.isClosed() || error instanceof NotSignedIn) throw error;
        live.note('local', `${row.transaction.name}, ${euro(row.transaction.cents)}: ${explain(error)}`, 'failed');
      }
    }
    const left = this.overview().open.transactions, rows = this.transactions().filter((t) => t.state !== 'assigned' && !t.settled);
    // Wenige nennt er beim Namen, sonst müsste der Nutzer erst nachsehen, worum es geht.
    const named = rows.length === left && left <= 4 ? `: ${rows.map((t) => `${t.name}, ${euro(Math.abs(t.openCents ?? t.cents))}`).join('; ')}` : '';
    live.note('local', `Fertig. ${linked === 0 ? 'Keine Zahlung war' : linked === 1 ? 'Eine Zahlung habe ich zugeordnet, sie war' : `${linked} Zahlungen habe ich zugeordnet, sie waren`} eindeutig.${left > 0 ? ` ${left === 1 ? 'Eine ist' : `${left} sind`} noch offen${named}.` : ''}`);
  }

  async #reload(): Promise<void> {
    await this.#refresh();
    await this.#rematch();
  }

  async #refresh(): Promise<void> { this.#entries = (await readEntries(this.#tools.api)).filter((e) => !this.#deleted.has(e.id)); }

  #waiting(): Entry[] {
    const left = this.#left();
    return this.#unchecked().filter((e) => this.#receipts.get(e.id)?.state !== 'booked' && !left.has(e.id));
  }

  /** So viele Belege sind noch nicht gebucht, Ausgaben wie Einnahmen, auch die mit offener Rückfrage und die, um die sich der Nutzer selbst kümmert. */
  get unbooked(): number { const left = this.#left(); return this.#entries.filter((e) => !left.get(e.id)?.finished && ['unchecked', 'blank'].includes(e.status) && (isExpense(e.type) || isIncome(e.type)) && this.#receipts.get(e.id)?.state !== 'booked').length; }

  #unchecked(): Entry[] {
    return this.#entries.filter((e) => isExpense(e.type) && e.status === 'unchecked');
  }

  /** Belege, um die sich der Nutzer selbst kümmert, auch aus einer früheren Sitzung. Hat Belegritter einen davon neu angesehen, gilt das Neue. */
  #left(): Map<string, ReceiptRow> {
    const stored = new Map(this.#tools.questions.left().map(({ receipt, doubts, finished }) => [receipt.id, leftRow(receipt, doubts, finished)]));
    return new Map(this.#unchecked().flatMap((e) => {
      // Ob ein weggelegter Beleg erledigt ist, steht nur bei der Antwort des Nutzers.
      const seen = this.#receipts.get(e.id), row = seen?.state === 'left' ? stored.get(e.id) ?? seen : seen ?? stored.get(e.id);
      return row?.state === 'left' ? [[e.id, row]] : [];
    }));
  }

  /** Worum sich der Nutzer noch selbst kümmern will, mit der Nummer der Rückfrage. */
  leftOpen(): (ReceiptRow & { question: number })[] {
    const rows = this.#left();
    return this.#tools.questions.left().flatMap(({ id, receipt }) => { const row = rows.get(receipt.id); return row && !row.finished ? [{ ...row, question: id }] : []; });
  }

  /** Belege, zu denen eine Rückfrage offen ist, auch aus einer früheren Sitzung. */
  #asked(): Map<string, ReceiptRow> {
    return new Map(this.#tools.questions.open().map(({ receipt, decision }) => [receipt.id, {
      id: receipt.id, ...facts(receipt), state: 'question', shares: shares(decision.shares, this.#taxFree), reason: decision.questions.map((q) => q.message).join(' '),
    }]));
  }

  #log() { return this.#tools.logbook.list(); }

  #mustMayWrite(): void {
    if (this.over) throw new Refused('subscription', this.over);
    if (this.stage === 'read') throw new Refused('readOnly', readOnlyText);
  }
}

/** Was dem Nutzer nach einem Halt zu sagen ist. Steht noch nichts in Lexware, gibt es nichts zu berichten. */
function halted(entries: AnyEntry[]): Error {
  const names = (outcome: string) => entries.filter((e) => (e.outcome ?? 'unclear') === outcome).map((e) => e.subject).join('; '), there = names('done'), unsure = names('unclear');
  if (!there && !unsure) return new Stopped();
  return new Refused('halted', ['Angehalten.', there && `In Lexware steht schon: ${there}.`, unsure && `Unklar ist, ob das noch ankam: ${unsure}. Ich sehe später von selbst nach.`].filter(Boolean).join(' '));
}
/** Eine unklare Kategorie am Beleg klärt sich beim nächsten Nachsehen von selbst. Wo eine Wiederholung etwas Zweites anlegte, muss der Nutzer nachsehen. */
const asksUser = (e: AnyEntry) => (e.outcome ?? 'unclear') === 'unclear' && !('voucherId' in e && !isPayment(e));

const broughtText = (b: Brought) => 'why' in b ? b.why : b.did === 'uploaded' ? 'ist in Lexware angekommen.' : `habe ich schon am ${german(b.since)} hochgeladen und deshalb nur einsortiert. Fehlt er in Lexware, lade ihn dort bitte selbst hoch.`;

/** Kategorie und Steuersatz je Position. Ändern sie sich nicht, war es keine Buchung, sondern etwa nur eine Zahlung. */
const kinds = (items: { category: string; taxPercent: number }[]) => JSON.stringify(items.map((i) => [i.category, i.taxPercent]));
const logRow = (e: AnyEntry): LogRow => ({
  id: e.id, at: e.at, subject: e.subject, change: showChange(e), ...(showChange(e, true) === showChange(e) ? {} : { told: showChange(e, true) }), reason: e.reason, outcome: e.outcome ?? 'unclear', ...('voucherId' in e ? { receipt: true as const } : {}), ...('sha256' in e ? { uploaded: true as const } : {}), ...(asksUser(e) ? { ask: true as const } : {}), by: e.trigger.kind,
  ...(e.trigger.kind === 'rule' ? { rules: e.trigger.rules.map((r) => r.text) } : {}), ...(e.detail ? { detail: e.detail } : {}),
});

const ruleRow = ({ id, rule }: StoredRule): RuleRow => ({ id, text: rule.text, meaning: describeRule(rule), ...(rule.type === 'book' ? { autonomous: rule.autonomous } : {}) });

const leftRow = (receipt: Receipt, doubts: string[], finished = false): ReceiptRow => ({ id: receipt.id, ...facts(receipt), state: 'left', ...(finished ? { finished } : {}), shares: [], reason: finished ? 'Erledigt. Diesen Beleg buche ich nicht.' : leftReason(doubts.join(' ')) });
/** Damit der Nutzer später noch weiß, was an dem Beleg war. */
const leftReason = (doubts: string) => `Das machst du selbst.${doubts ? ` Mir war aufgefallen: ${doubts}` : ''}`;

const shares = (list: { category: string; grossCents: number; taxPercent: number }[], small: boolean): Share[] => list.map(({ category, grossCents, taxPercent }) => ({ category, grossCents, taxPercent, ...(owesTax(category) ? { owed: true as const } : small && taxPercent > 0 ? { lost: true as const } : {}) }));

const facts = (r: { supplier?: string; number?: string; date?: string; grossCents?: number; foreign?: Foreign }) => ({
  supplier: r.supplier ?? 'Unbekannter Lieferant', ...(r.number ? { number: r.number } : {}), ...(r.date ? { date: r.date } : {}), ...(r.grossCents !== undefined ? { grossCents: r.grossCents } : {}),
  ...(r.foreign && r.grossCents === undefined ? { foreign: foreignAmount(r.foreign) } : {}),
});

function receiptRow(result: Result, small: boolean): ReceiptRow {
  const { receipt, decision } = result;
  const doubts = decision.questions.map((q) => q.message).join(' ');
  const [state, reason]: [ReceiptRow['state'], string] = result.did === 'booked'
    ? result.booking.outcome === 'done' ? ['booked', `Gebucht: ${proposal(decision)}`] : ['doubtful', result.booking.detail]
    : result.did === 'left' ? ['left', leftReason(doubts)]
    : decision.action === 'book' ? ['clear', `Eindeutig: ${proposal(decision)}`] : [result.did === 'nothing' ? 'doubtful' : 'question', doubts];
  return { id: receipt.id, ...facts(receipt), state, shares: shares(decision.shares, small), reason };
}
