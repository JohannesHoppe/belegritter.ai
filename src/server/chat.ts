import { AsyncLocalStorage } from 'node:async_hooks';
import { continuesPayout, feeTaxIn, longestSentence, meansPayout, providerIn, type FeeTax, type PayoutPlan } from '../core/payout.ts';
import type { Assistant, OpenWork, Shown } from '../agent/assistant.ts';
import type { Said } from '../agent/chooseCommand.ts';
import type { MindName } from '../agent/providers.ts';
import type { FollowUpStore } from '../storage/followUpStore.ts';
import { Aliases } from '../core/aliases.ts';
import type { SalesTexts, SalesWish } from '../core/salesDraft.ts';
import type { BankLine } from '../core/bankFile.ts';
import { describeLine } from '../core/returned.ts';
import { cashMove } from '../core/transit.ts';
import type { HiddenTransaction, Transaction } from '../lexware/transactions.ts';
import { carryIn, type Origin, type Target } from '../core/carryForward.ts';
import { openFirst, saleNames, type Source } from '../lexware/carryForward.ts';
import { contactFactsIn, hasFacts, type ContactFacts } from '../core/contactFacts.ts';
import type { ContactEdit } from '../lexware/editContact.ts';
import { doubledContacts, isCollective, planArchive, wantsContactBack, type ContactCard } from '../core/doubledContacts.ts';
import { saysDoubled, wantsBack } from '../core/doubled.ts';
import { agrees, amountsIn, asksForMore, binderKind, cancelReason, commands, dayIn, knownSentence, listedSentence, lookIn, noteOf, wantsDiscard, wantsResume, wantsStop, type CommandName, type Wish } from '../core/commands.ts';
import { nextSteps, topics } from '../core/nextSteps.ts';
import { documentLabel } from '../flow/viewDocument.ts';
import { fuelStations } from '../core/catalog.ts';
import { german, dayOf } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { daysIn, monthLabel, namesTime, periodIn, shiftDay, shiftMonth, type Period } from '../core/period.ts';
import { accountFor, isFee, togetherAs } from '../core/withoutReceipt.ts';
import { companyKey, fold, containsName, groupIban, plain } from '../core/rules.ts';
import { describeItems, type RebookPlan } from '../flow/rebook.ts';
import { bwaPeriod } from '../lexware/bwa.ts';
import { ownTaxNumber } from '../core/transferSentence.ts';
import type { TransferRow } from '../flow/transfers.ts';
import { isCredit, isIncome, unpaid, type Entry } from '../core/books.ts';
import type { Follow, InvoiceView } from '../lexware/correctInvoice.ts';
import { kindOf, mailNames, type MailOrder, type MailPreview, type SalesKind } from '../lexware/sendSales.ts';
import type { Template } from '../lexware/salesDraft.ts';
import { likeLastIn } from '../core/likeLast.ts';
import { siteIn } from '../core/imprint.ts';
import type { DraftChange } from '../lexware/changeDraft.ts';
import type { DraftView, Lack } from '../lexware/finishDraft.ts';
import type { ReminderPlan } from '../lexware/reminder.ts';
import { answersBalance, balanceIn, compareBalance } from '../core/balance.ts';
import { downPaymentIn } from '../core/downPayment.ts';
import type { ClosingPlan, DownPaymentPlan, Project } from '../lexware/downPayment.ts';
import type { Complaint } from '../lexware/complaint.ts';
import { seriesIn } from '../core/series.ts';
import { rhythm, type SeriesPlan } from '../lexware/series.ts';
import type { TripPlan } from '../lexware/trip.ts';
import { addFacts, answersTrip, askFor, missingIn, notThisTrip, tripCents, type Missing, type Trip, type TripFacts } from '../core/trip.ts';
import { cashIn, privateCash } from '../core/cash.ts';
import { reminderIn, type ReminderWish } from '../core/reminder.ts';
import type { TransferOrder } from '../lexware/prepareTransfer.ts';
import type { StandingPlan } from '../lexware/standingDraft.ts';
import { standingIn } from '../core/standing.ts';
import type { ChatStore } from '../storage/chatStore.ts';
import type { NoteStore } from '../storage/noteStore.ts';
import { Busy, Stopped, type Live } from './live.ts';
import type { Nudge } from '../core/nudges.ts';
import { LexwareError, troubleIn } from '../lexware/publicApi.ts';
import type { ChatMessage, ChatPage, InvoiceRow, LogRow, Meal, NewJob, NoteRow, QuestionRow, SalesPreview, Viewable } from './protocol.ts';
import { Refused, readOnlyText, type Outcome, type RuleFix, type Workbench } from './workbench.ts';
import { explain, oneOrMany } from '../core/words.ts';

type Message = Omit<ChatMessage, 'id' | 'at'>;
/** Was nach einem Ja geschieht. Der Satz bleibt dabei, denn Entwürfe überstehen keinen Neustart. */
export type ChatTask =
  | { kind: 'job'; order: NewJob }
  | { kind: 'remind'; plan: ReminderPlan }
  | { kind: 'split'; transaction: string; partCents: number; shownCents: number }
  | { kind: 'release'; transaction: string; was: string[] }
  | { kind: 'hide'; rows: { hide: Transaction; keep?: Transaction }[] }
  | { kind: 'contact'; edit: ContactEdit }
  | { kind: 'archive'; contacts: ContactCard[]; back: boolean }
  | { kind: 'showAgain'; transaction: HiddenTransaction }
  | { kind: 'together'; transactions: string[]; as: 'fees' | 'private' }
  | { kind: 'return'; order: Parameters<Workbench['bookReturn']>[0] }
  | { kind: 'complaint'; complaint: Complaint }
  | { kind: 'series'; plan: SeriesPlan; withoutEInvoice?: true }
  | { kind: 'projectInvoice'; plan: DownPaymentPlan | ClosingPlan }
  | { kind: 'cash'; label: string; entry: Parameters<Workbench['enterCash']>[0] }
  | { kind: 'paidPrivately'; voucher: { id: string; label: string; cents: number; date: string } }
  | { kind: 'trip'; plan: TripPlan }
  | { kind: 'payout'; plan: PayoutPlan<Transaction>; tax: FeeTax }
  | { kind: 'transit'; transfers: string[][]; enter: boolean }
  | { kind: 'question'; id: number; label: string; as: string; category?: string; meal?: Meal }
  | { kind: 'readAgain'; id: number }
  | { kind: 'rebook'; plan: RebookPlan; text: string }
  | { kind: 'standing'; plan: StandingPlan }
  | { kind: 'transfers'; transfers: TransferOrder[] }
  | { kind: 'taxNumber'; number: string }
  | { kind: 'carryForward'; source: Source; target: Target; grossCents: number; customer: string }
  | { kind: 'changeDraft'; change: DraftChange }
  | { kind: 'finish'; draft: DraftView; despite: Lack[] }
  | { kind: 'likeLast'; template: Template; contact: { id?: string; name: string; edit?: ContactEdit }; texts: SalesTexts }
  | { kind: 'mail'; mail: MailPreview }
  | { kind: 'cancel'; invoice: InvoiceView; reason: string }
  | { kind: 'followUp'; invoice: InvoiceView; follow: Follow }
  | { kind: 'fixRule'; fix: RuleFix }
  | { kind: 'rule'; text: string; draft: string; meaning: string }
  | { kind: 'note'; text: string }
  | { kind: 'sales'; text: string; preview: SalesPreview; /** Vom Assistenten zusammengestellt, sonst zählt der Satz. */ wish?: SalesWish };

export interface ChatTools {
  store: ChatStore<Message, ChatTask>;
  notes: NoteStore;
  workbench: Workbench;
  live: Live;
  choose: (text: string, before: Said) => Promise<Wish>;
  /** Der Assistent mit einem starken Modell. Ohne ihn ordnet das Modell auf diesem Rechner jeden Satz einem Kommando zu. */
  assistant?: Assistant | undefined;
  /** Womit der Assistent denkt, für die Anzeige der laufenden Aufgaben. */
  mind?: MindName | undefined;
  followUps: FollowUpStore;
  today: () => string;
}

/** Danach ist etwas beim Kunden oder festgeschrieben. */
const needsButton = (task: ChatTask): boolean => ['mail', 'cancel', 'finish', 'followUp', 'complaint'].includes(task.kind) || (task.kind === 'job' && task.order.job === 'exportMonth');

interface Watched { shown: Shown[]; running: Promise<unknown>[] }
/** Welcher Auftrag gerade etwas zeigt. Mehrere laufen nebeneinander, und jeder sammelt nur sein eigenes Ergebnis. */
const watching = new AsyncLocalStorage<Watched | undefined>();
const pageSize = 50;
const ideas = 4;
/** So viele Nachrichten sieht das Modell im Wortlaut. Mehr verwirrt kleine Modelle. */
const remembered = 6;
/** Ein starkes Modell braucht den Zusammenhang eines längeren Auftrags. Ältere Nachrichten sucht es sich selbst. */
const rememberedByAssistant = 40;
const shown = 10;
/** So viele Zahlungen passen in eine Frage, die der Nutzer noch ganz liest. */
const atOnce = 25;
const openLine = (e: Entry) => `${e.name}${e.number ? `, Nr. ${e.number}` : ''}${e.date ? `, ${german(e.date)}` : ''}, ${euro(e.openCents!)}`;
/** Je Gruppe gleicher Kontakte fragt er Lexware nach den Belegen, das dauert. */
const contactsAtOnce = 10;
const withPurpose = (l: BankLine) => `${describeLine(l)}${l.purpose ? ` (${l.purpose})` : ''}`;
const thisSale: Record<SalesKind, string> = { invoice: 'diese Rechnung', quotation: 'dieses Angebot', orderConfirmation: 'diese Auftragsbestätigung', deliveryNote: 'diesen Lieferschein', creditNote: 'diese Gutschrift', downPayment: 'diese Abschlagsrechnung' };
const theSale: Record<SalesKind, string> = { invoice: 'die Rechnung', quotation: 'das Angebot', orderConfirmation: 'die Auftragsbestätigung', deliveryNote: 'den Lieferschein', creditNote: 'die Gutschrift', downPayment: 'die Abschlagsrechnung' };
/** Was in der Belegliste kein Entwurf mehr ist. */
const finishedStates = ['open', 'overdue', 'paid', 'paidoff', 'accepted', 'rejected', 'voided'];
const lackWords: Record<Lack, string> = {
  details: 'Ich habe angehalten: Lexware meldet, dass für ein ordnungsgemäßes Geschäftsdokument noch Angaben zu deinem Betrieb fehlen, zum Beispiel deine Firmenanschrift. Du trägst sie in Lexware ein: Entwurf bearbeiten, Weiter zur Vorschau, Angaben ergänzen.',
  eInvoice: 'Ich habe angehalten: Der Kunde ist eine Firma, und für eine E-Rechnung fehlen noch Angaben. Lexware zeigt sie dir, wenn du den Entwurf bearbeitest und auf Weiter zur Vorschau gehst. Ohne sie entsteht eine gewöhnliche Rechnung als PDF.',
};
/** Welche Belege an Kunden der Satz meint. */
function salesIn(text: string): { types: string[]; what: string } {
  const has = (words: string) => new RegExp(words, 'i').test(text), quote = has('angebot'), bill = has('rechnung');
  if (has('lieferschein')) return { types: ['deliverynote'], what: 'keinen Lieferschein' };
  if (has('auftragsbestätigung')) return { types: ['orderconfirmation'], what: 'keine Auftragsbestätigung' };
  if (has('gutschrift|korrektur')) return { types: ['creditnote'], what: 'keine Gutschrift' };
  if (has('abschlag')) return { types: ['downpaymentinvoice'], what: 'keine Abschlagsrechnung' };
  return { types: quote === bill ? ['invoice', 'quotation'] : [quote ? 'quotation' : 'invoice'], what: quote && !bill ? 'kein Angebot' : 'keine Rechnung' };
}
const short = (title: string) => (title.length > 80 ? `${title.slice(0, 79).trimEnd()}…` : title);
const cut = (items: string[]) => (items.length > shown ? [...items.slice(0, shown), `und ${items.length - shown} weitere`] : items);
/** Das Modell hängt an den Namen manchmal die Kategorie an, etwa „Turmfunk Telekommunikation“. Steht der ganze Name nirgends, zählen die Einträge mit den meisten Wörtern daraus. */
function bestNamed(rows: LogRow[], name: string): LogRow[] {
  const whole = rows.filter((e) => plain(e.subject).includes(plain(name)));
  if (whole.length > 0) return whole;
  const words = name.split(/\s+/).filter((w) => w.length >= 3);
  const hits = rows.map((e) => words.filter((w) => containsName(e.subject, w)).length);
  const most = Math.max(0, ...hits);
  return most === 0 ? [] : rows.filter((_, i) => hits[i] === most);
}
/** Welche Umsätze der Nutzer meint: nach dem Namen und, wenn genannt, nach dem Tag. */
function meant(text: string, name?: string): (line: { name: string; purpose: string; date: string }) => boolean {
  const day = dayIn(text);
  // Am Umsatz steht meist die Marke und nicht „Tankstelle“.
  const names = name && /^tank/i.test(name) ? [name, ...fuelStations] : [];
  return (line) => (!day || line.date.endsWith(day)) && (!name || fold(`${line.name} ${line.purpose}`).includes(fold(name)) || names.some((n) => containsName(line.name, n)));
}
const unfinished: Record<LogRow['outcome'], string> = { done: '', failed: ' (nicht geklappt)', unclear: ' (Ergebnis unklar)' };

/** Das Gespräch: Ein Satz wird zu einem festen Kommando. Was in Lexware etwas ändert, wartet auf ein Ja. */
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
  /** Fragen, die der Assistent angestoßen hat. Nach dem Ja macht er weiter. Nach einem Neustart sagt ihm das der Nutzer. */
  readonly #continues = new Set<number>();
  /** Ein Halt hat den Assistenten beim Nachdenken unterbrochen. */
  #interrupted = false;
  /** Bis hierher hat der Assistent das Gespräch gelesen. */
  #read: number;

  /** Was der Nutzer zur laufenden Auszahlung gesagt hat. Leer heißt, es geht um etwas anderes. */
  #aboutPayout: string[] = [];
  /** Die Frage nach dem Kontostand, solange der Betrag vom Auszug noch kommen kann. */
  #aboutBalance = '';
  /** Was der Nutzer zur laufenden Fahrt gesagt hat, und wonach zuletzt gefragt war. */
  #aboutTrip: { facts: TripFacts; asked?: Missing } | undefined;

  constructor(tools: ChatTools) {
    this.#tools = tools;
    tools.store.interruptRunning();
    this.#read = tools.store.list({ limit: 1 }).at(-1)?.id ?? 0;
  }

  page({ before, search }: { before?: number | undefined; search?: string | undefined } = {}): ChatPage {
    const found = this.#tools.store.list({ limit: pageSize + 1, ...(before === undefined ? {} : { before }), ...(search ? { search } : {}) });
    return { waiting: this.#tools.store.waiting(), messages: found.slice(-pageSize), more: found.length > pageSize, thinking: this.#reading > 0, ideas: nextSteps(this.#tools.workbench.situation(), this.#last).slice(0, ideas).map((s) => commands[s.command].say) };
  }

  /** Nimmt den Satz an und kommt sofort zurück. Die Antwort steht danach im Gespräch. */
  say(said: string): void {
    // Eingefügtes vom Mac kann „ö“ als o mit zwei Punkten enthalten. Kein Vergleich mit einem Wort träfe dann.
    const text = said.normalize('NFC');
    const { store, live } = this.#tools;
    const before = store.list({ limit: remembered }).map(({ by, text: t }) => ({ by, text: t }));
    // Eine eingefügte Abrechnung nennt fremde Kunden. Im Gespräch bleibt davon nur der Anfang.
    store.add({ by: 'user', text: text.length > longestSentence ? `${text.slice(0, 200).trimEnd()} … (gekürzt)` : text });
    if (wantsStop(text)) {
      if (live.paused) return this.#say({ text: 'Ich habe schon angehalten.' });
      if (!live.busy && live.activity.works.length === 0) return this.#say({ text: 'Gerade läuft nichts, was ich anhalten könnte.' });
      return this.halt();
    }
    if (live.paused && wantsResume(text)) { this.resume(); return this.#say({ text: 'Es geht weiter.' }); }
    if (live.paused && wantsDiscard(text)) { live.stop(); return this.#say({ text: 'Verworfen. Was schon fertig war, bleibt.' }); }
    const meant = agrees(text) ? this.#lastAsked() : undefined;
    if (meant !== undefined) return void this.answer(meant, true).catch((error: unknown) => { this.#failed(error); });
    // Hängt der Assistent an einer Verbindung, die nicht antwortet, geht alles Bekannte an ihm vorbei.
    const { assistant: thinker } = this.#tools, aside = thinker && live.awaiting && this.#aboutPayout.length === 0 ? listedSentence(text) : undefined;
    if (aside) return void this.#follow(text, aside).catch((error: unknown) => { this.#failed(error); });
    this.#next(async () => {
        // Antwortet er auf eine Rückfrage zur Auszahlung, gehört das zu dem, was er vorher gesagt hat.
        const answers = this.#aboutPayout.length > 0 && continuesPayout(text);
        this.#aboutPayout = answers ? [...this.#aboutPayout, text] : meansPayout(text) ? [text] : [];
        if (text.length > longestSentence && this.#aboutPayout.length === 0) return this.#say({ text: 'Das ist mir zu lang, sag es mir bitte in einem kurzen Satz. Ist es die Abrechnung zu einer Auszahlung, schreib davor, von wem sie kommt, etwa: Auszahlung von Stripe.' });
        const onTrip = !answers && this.#aboutTrip !== undefined && answersTrip(text) && (this.#aboutTrip.asked !== undefined || /einlage/i.test(text)) && !knownSentence(text);
        if (!onTrip) this.#aboutTrip = undefined;
        const onBalance = !answers && !onTrip && this.#aboutBalance !== '' && answersBalance(text) && !knownSentence(text);
        if (!onBalance) this.#aboutBalance = '';
        const { assistant } = this.#tools;
        // Der Assistent versteht den Zusammenhang. An ihm vorbei geht nur, was Wort für Wort bekannt ist, und eine eingefügte Abrechnung: Darin stehen fremde Kunden.
        if (assistant && this.#aboutPayout.length === 0) {
          const listed = listedSentence(text);
          return listed ? this.#follow(text, listed) : this.#assist(assistant);
        }
        const known: Wish | undefined = (onBalance ? { command: 'checkBalance' as const } : answers ? { command: 'bookPayout' as const } : onTrip ? { command: 'bookTrip' as const } : undefined) ?? knownSentence(text) ?? (ownTaxNumber(text) && !/regel|zweck/i.test(text) ? { command: 'unclear' } : undefined);
        const wish = known ?? await live.step('local', 'Das Modell auf deinem Rechner liest deinen Satz.', () => this.#tools.choose(text, before));
        if (!this.#closed) await this.#follow(text, wish);
    });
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
  async #assist(assistant: Assistant, news?: string): Promise<void> {
    const { store, workbench, live, today } = this.#tools, rows = store.list({ limit: rememberedByAssistant }), fresh = rows.filter((m) => m.by === 'user' && m.id > this.#read);
    // Sagt der Nutzer etwas, während der Assistent noch denkt, kommt es erst nach dessen Antwort dran. Hat er es dabei schon gelesen, ist nichts mehr zu tun.
    if (!news && fresh.length === 0) return;
    this.#read = rows.at(-1)?.id ?? this.#read;
    const said = (list: Message[]): Said => list.map(({ by, text, items }) => ({ by, text: [text, ...items ?? []].join('\n') }));
    // Ohne die Kontakte gingen auch die Namen von Privatkunden hinaus. Dann lieber keine Antwort.
    this.#aliases.learn(await workbench.names());
    const { mind } = this.#tools;
    await live.agent('Denkt nach', mind?.model, async (signal) => {
      try {
        const answer = await live.step(mind?.local ? 'local' : 'cloud', mind ? `Ich denke nach, mit ${mind.model} ${mind.local ? 'auf diesem Rechner' : `bei ${mind.company}`}.` : 'Ich denke nach.', () => assistant({
          today: today(), aliases: this.#aliases, signal,
          before: [...said([...rows.filter((m) => !fresh.includes(m)), ...fresh]), ...(news ? [{ by: 'user' as const, text: news }] : [])],
          followUps: this.#tools.followUps,
          search: (words) => said(store.list({ search: words, limit: 20 })), works: { list: () => this.#open(), withdraw: (id) => this.#withdraw(id), goOn: (discard) => this.#goOn(discard) },
          questions: {
            list: () => workbench.questions(),
            send: (id) => this.#collect(async () => this.#askToSend(id), 'Beleg ablesen lassen'),
            book: (id, answer) => this.#collect(() => this.#askToBook(id, answer), 'Rückfrage beantworten'),
            leave: async (id) => { await workbench.answer(id, { answer: 'leave' }); this.#outdate(id); return workbench.questions().length; },
          },
          run: (sentence, wish) => this.#collect(() => this.#follow(sentence, wish), sentence),
          propose: (wish) => this.#collect(async () => { if (workbench.stage === 'read') return this.#say({ text: readOnlyText }); await this.#sales(store.list({ limit: rememberedByAssistant }).findLast((m) => m.by === 'user')?.text ?? '', wish); }, `${wish.kind === 'invoice' ? 'Rechnung' : 'Angebot'} für ${wish.customer}`),
        }));
        if (answer) this.#say({ text: answer });
    } catch (error) {
        if (!signal.aborted) throw error;
        this.#interrupted = live.paused;
      }
    });
  }

  /** Was ein Kommando dem Nutzer zeigt, für den Assistenten. */
  async #collect(work: () => Promise<void>, title: string): Promise<Shown[]> {
    const { shown, later } = await this.#watch(work, false, title);
    return later ? [...shown, { text: 'Das Ergebnis kommt von selbst, sobald es da ist.', waiting: false, later: true }] : shown;
  }

  /** Führt etwas aus und sammelt, was es zeigt. Beginnt es einen Auftrag oder muss es sich anstellen, kommt das sofort zurück, und das Ergebnis geht später an den Assistenten. `agreed`: Der Nutzer hat dazu Ja gesagt. */
  async #watch(work: () => Promise<void>, agreed: boolean, title: string): Promise<{ shown: Shown[]; later: boolean }> {
    const watched: Watched = { shown: [], running: [] };
    let ended = false, told: number | undefined, detach = () => {};
    const held = new Promise<void>((resolve) => { detach = resolve; });
    const all = watching.run(watched, async () => {
      try { await this.#inLine(work, title, detach); } catch (error) { if (!(error instanceof Stopped)) this.#failed(error); }
      if (watched.running.length > 0) detach();
      await Promise.all(watched.running);
      ended = true;
      if (told !== undefined) this.#report(watched.shown.slice(told), agreed);
    });
    await Promise.race([all, held]);
    if (ended) return { shown: watched.shown, later: false };
    told = watched.shown.length;
    return { shown: watched.shown.slice(), later: true };
  }

  /** Muss etwas warten, bis Lexware frei ist, steht das so lange im Gespräch. Nach einem Neustart sieht der Nutzer daran, was nicht mehr drankam. */
  async #inLine(work: () => Promise<void>, title: string, onWait = () => {}): Promise<void> {
    const { store, live } = this.#tools;
    let line: number | undefined;
    try {
      await live.patiently(work, (job) => {
        // Ein Auftrag kündigt sich selbst an.
        if (!this.#closed && line === undefined && (job === undefined || job === 'answer')) { line = store.add({ by: 'ritter', text: `${short(title)}: ${live.paused ? 'Das kommt dran, sobald du mich weitermachen lässt.' : 'Das kommt dran, sobald der laufende Auftrag fertig ist.'}`, state: 'running' }); this.#changed(); }
        onWait();
      }, short(title));
    } catch (error) {
      if (error instanceof Stopped && line !== undefined && !this.#closed) { store.replace(line, { by: 'ritter', text: `Zurückgenommen: ${short(title)}. Es ist nichts geschehen.` }); line = undefined; this.#changed(); }
      throw error;
    } finally { if (line !== undefined && !this.#closed) { store.remove(line); this.#changed(); } }
  }

  /** Bricht mittendrin ab und fragt nach dem Grund. Der steht im Gespräch, damit der Assistent sich danach richten kann. */
  halt(): void {
    const { live, assistant } = this.#tools, { works } = live.activity;
    if (live.paused || (!live.busy && works.length === 0)) return;
    const inLexware = works.some((w) => w.by === 'code' && w.state === 'running');
    live.pause();
    this.#say({ text: `Angehalten.${inLexware ? ' Ich habe mittendrin abgebrochen. Bevor ich weitermache, sehe ich nach, was davon in Lexware noch angekommen ist.' : ''} ${assistant ? 'Warum hast du angehalten? Soll ich weitermachen, etwas anders machen oder es lassen?' : 'Sag „Weiter“, wenn ich weitermachen soll, oder „Alles verwerfen“.'}` });
  }

  /** Lässt nach einem Halt weitermachen, auch den Assistenten, wenn er mitten im Denken war. */
  resume(): void {
    this.#tools.live.resume();
    const { assistant } = this.#tools;
    if (assistant && this.#interrupted) this.#next(() => this.#assist(assistant, '(Hinweis von Belegritter: Der Nutzer hatte dich angehalten und lässt dich jetzt weitermachen. Er kann inzwischen in Lexware selbst etwas geändert haben. Mach da weiter, wo du warst.)'));
    this.#interrupted = false;
  }

  /** Der Nutzer hat dem Assistenten gesagt, wie es nach dem Halt weitergeht. */
  #goOn(discard: boolean): string {
    const { live } = this.#tools;
    if (!live.paused) return 'Es ist nichts angehalten.';
    // Diesen Faden nimmt der Assistent gerade selbst wieder auf.
    this.#interrupted = false;
    if (discard) live.stop(); else live.resume();
    return discard ? 'Verworfen. Was schon fertig war, bleibt.' : 'Es geht weiter. Was schon freigegeben war, braucht kein neues Ja. Das Ergebnis kommt von selbst.';
  }

  /** Was auf den Nutzer wartet, läuft und ansteht. */
  #open(): OpenWork[] {
    const { store, live } = this.#tools;
    return [
      ...store.waiting().map((m) => ({ id: `F${m.id}`, text: [m.text, ...m.items ?? []].join('\n'), state: 'wartet auf das Ja des Nutzers' })),
      ...live.activity.works.filter((w) => w.by === 'code').map((w) => ({ id: `A${w.id}`, text: w.title ?? w.job ?? '', state: w.state === 'queued' ? 'steht an' : live.paused ? 'vom Nutzer angehalten' : 'läuft gerade' })),
    ];
  }

  /** Nimmt etwas zurück, das der Nutzer doch nicht will. Sagt dem Assistenten, was daraus wurde. */
  #withdraw(id: string): string {
    const { store, live } = this.#tools, found = this.#open().find((o) => o.id === id), number = Number(id.slice(1));
    if (!found) return 'Das gibt es nicht mehr. Vielleicht ist es schon erledigt, sieh im Logbuch nach.';
    if (id.startsWith('F')) {
      store.settle(number, false);
      this.#continues.delete(number);
      this.#changed();
      return 'Zurückgenommen. Es war noch nichts geschehen.';
    }
    live.stop(number);
    return found.state === 'steht an' ? 'Zurückgenommen. Es war noch nichts geschehen.' : 'Es lief schon und ist jetzt mittendrin abgebrochen. Was bis dahin geschah, bleibt. Sieh im Logbuch nach, ob der letzte Schritt noch ankam.';
  }

  /** Etwas im Hintergrund ist fertig. Der Assistent erfährt es und macht damit weiter. */
  #report(shown: Shown[], agreed: boolean): void {
    const { assistant } = this.#tools;
    // Fragt schon die Ausführung weiter, ist wieder der Nutzer dran. Leer ist es, wenn er angehalten hat.
    if (this.#closed || !assistant || shown.length === 0) return;
    // Was nach einem Ja scheitert, muss der Nutzer im Wortlaut lesen.
    if (agreed) watching.run(undefined, () => { for (const { text, failed } of shown) if (failed) this.#say({ text, state: 'failed' }); });
    if (shown.some((s) => s.waiting)) return;
    const result = shown.map(({ text, items = [], failed }) => [`${failed && !agreed ? 'Gescheitert, der Nutzer hat es nicht gesehen: ' : ''}${text}`, ...items].join('\n')).join('\n');
    this.#next(() => this.#assist(assistant, `(Hinweis von Belegritter: Im Hintergrund ist etwas fertig geworden. Das Ergebnis:\n${result}\nMach mit dem Auftrag weiter, falls noch etwas offen ist. Sonst sag dem Nutzer in einem kurzen Satz, was dabei herauskam.)`));
  }

  /** Die Frage, die ein geschriebenes Ja meint: die einzige offene, und sie steht ganz unten. Stellt der Assistent sie, darf noch sein Satz dazu folgen. Sonst bestätigte ein „ok“ zu etwas Neuem eine alte Frage. Was sich nicht zurückholen lässt, braucht den Knopf. */
  #lastAsked(): number | undefined {
    const { store } = this.#tools, [only, ...more] = store.waiting(), task = only && store.task(only.id);
    if (!task || more.length > 0 || needsButton(task)) return undefined;
    const since = store.list({ limit: remembered }).slice(0, -1).filter((m) => m.id >= only.id);
    return since[0]?.id === only.id && since.length <= (this.#continues.has(only.id) ? 2 : 1) && since.every((m) => m.by === 'ritter') ? only.id : undefined;
  }

  async answer(id: number, yes: boolean): Promise<void> {
    const { store } = this.#tools;
    const title = store.waiting().find((m) => m.id === id)?.yes ?? '', task = store.settle(id, yes);
    if (!task) throw new Refused('settled', 'Das ist schon erledigt.');
    this.#changed();
    if (!yes) return;
    const { assistant } = this.#tools;
    if (!assistant || !this.#continues.delete(id)) return this.#inLine(() => this.#carryOut(task), title).catch((error: unknown) => { if (!(error instanceof Stopped)) this.#failed(error); });
    const { shown, later } = await this.#watch(() => this.#carryOut(task), true, title);
    if (!later) this.#report(shown, true);
  }

  /** Wartet, bis alle Sätze gelesen sind. */
  async settled(): Promise<void> { await this.#queue; }

  notes(): NoteRow[] { return this.#tools.notes.list(); }
  removeNote(id: number): void {
    this.#tools.notes.remove(id);
    this.#tools.live.send({ type: 'changed', what: ['notes'] });
  }

  /** Eine Nachricht, um die der Nutzer nicht gebeten hat. */
  tell(message: Pick<Message, 'text' | 'items' | 'page' | 'state' | 'show'>): void { this.#say(message); }

  /** Kommt auf alles zurück, was bis heute auf Wiedervorlage liegt. Ohne Assistenten steht nur da, worum es geht. */
  followUp(): void {
    const { followUps, assistant, today } = this.#tools, due = followUps.list().filter((f) => f.day <= today());
    // Gestrichen wird, bevor der Assistent anfängt: Scheitert er, steht der Text trotzdem im Gespräch und kommt nicht jede Minute wieder.
    for (const { id, text } of due) {
      this.#say({ text: `Wiedervorlage: ${text}` });
      followUps.remove(id);
      if (assistant) this.#next(() => this.#assist(assistant, '(Hinweis von Belegritter: Die Wiedervorlage in der letzten Nachricht ist heute dran. Der Nutzer hat gerade nichts gesagt. Sieh nach dem Stand und sprich ihn an.)'));
    }
  }

  /** Fragt von sich aus nach dem ersten Vorgang, bei dem es etwas zu tun gibt. Wartet schon eine Frage auf den Nutzer, stellt er keine zweite. `done` erfährt, was damit erledigt ist. */
  suggest(nudges: Nudge[], done: (key: string, asked: boolean) => void): void {
    this.#next(async () => {
      const { store, followUps, workbench } = this.#tools;
      if (store.waiting().length > 0) return;
      // Solange er nachsieht, wartet der nächste Satz des Nutzers. Der Rest kommt in der nächsten Runde dran.
      const planned = followUps.list();
      let looked = 0;
      for (const nudge of nudges) {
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
      const invoice = workbench.reports().invoices.find((i) => i.id === nudge.id);
      if (!invoice) return false;
      await this.#offerReminder(invoice, { kind: 'reminder', feeCents: 0 }, `${invoice.number ? `Die Rechnung ${invoice.number}` : 'Eine Rechnung'} ist seit ${nudge.days} Tagen überfällig, und in Lexware ist sie noch nicht bezahlt. `);
      return true;
    }
    const quote = workbench.sources('invoice').find((q) => q.id === nudge.id);
    if (!quote) return false;
    const which = `${quote.number ? `Das Angebot ${quote.number}` : 'Ein Angebot'} an ${quote.name}`;
    await this.#offerCarry(quote, 'invoice', nudge.about === 'accepted' ? `${which} ist angenommen, und eine Rechnung dazu finde ich nicht. ` : `${which} ist ${nudge.days} Tage alt. Hat der Kunde zugesagt? `);
    return true;
  }

  /** Die Kurzmeldung des Tages. Der Assistent macht daraus ein Gespräch. */
  greet(message: Pick<Message, 'text' | 'items' | 'page'>): void {
    this.#say(message);
    const { assistant } = this.#tools;
    if (assistant) this.#next(() => this.#assist(assistant, '(Hinweis von Belegritter: Das ist die Kurzmeldung des Tages, der Nutzer sieht sie schon. Er hat gerade nichts gesagt. Sprich ihn in zwei bis vier Sätzen an, nenne das Dringendste und biete an, die offenen Fragen jetzt gemeinsam durchzugehen. Sieh vorher nach, worum es in den Rückfragen und bei überfälligen Rechnungen geht.)'));
  }

  /** Eine Antwort des Modells kann noch unterwegs sein. Sie kommt dann nirgends mehr an. */
  close(): void {
    this.#closed = true;
    this.#tools.store.close();
    this.#tools.notes.close();
    this.#tools.followUps.close();
  }

  #changed(): void { this.#tools.live.send({ type: 'changed', what: ['chat'] }); }
  #say(message: Omit<Message, 'by'>, task?: ChatTask): void {
    if (this.#closed) return;
    // Ein Fehlversuch geht nur an den Assistenten. Er versucht es anders oder erklärt selbst, woran es liegt.
    if (message.state === 'failed' && this.#watched) { this.#watched.shown.push({ text: message.text, waiting: false, failed: true }); return; }
    const id = this.#tools.store.add({ by: 'ritter', ...message }, task), waiting = message.state === 'waiting';
    const items = [...message.items ?? [], ...(message.sales ? [`Gesamt ${euro(message.sales.grossCents)}, davon ${euro(message.sales.taxCents)} Umsatzsteuer`] : [])];
    this.#watched?.shown.push({ text: message.text, ...(items.length > 0 ? { items } : {}), waiting });
    if (waiting && this.#watched) this.#continues.add(id);
    this.#changed();
  }
  #failed(error: unknown): void {
    // Nach einem Halt ist das eine Auskunft und kein Fehler.
    if (error instanceof Refused && error.code === 'halted') return this.#say({ text: error.message });
    this.#say({ text: explain(error), state: 'failed' });
  }
  #ask(message: Omit<Message, 'by' | 'state'> & { yes: string }, task: ChatTask): void { this.#say({ ...message, state: 'waiting' }, task); }

  async #follow(text: string, { command, name, category }: Wish): Promise<void> {
    const { workbench, today } = this.#tools;
    // In einer eingefügten Abrechnung stehen auch Steuernummern und Wörter wie „bezahlen“. Gemeint ist damit nichts.
    const taxNumber = ['bookPayout', 'bookTrip'].includes(command) ? undefined : ownTaxNumber(text);
    if (taxNumber && command !== 'newRule') return this.#ask({ text: `Ist ${taxNumber} die Steuernummer deines Betriebs? Ich setze sie in Überweisungen ans Finanzamt ein, wenn deine Regel das vorsieht. Sie bleibt auf diesem Rechner, bis du so eine Überweisung vorbereiten lässt.`, yes: 'Steuernummer merken' }, { kind: 'taxNumber', number: taxNumber });
    // Ein kleines Modell nimmt für „Lösch das“ das nächstbeste Kommando. Der Assistent wählt es bewusst, und jede Änderung fragt ohnehin.
    if (!this.#watched && !['bookPayout', 'bookTrip'].includes(command) && asksForMore(text, { command })) return this.#say({ text: 'Löschen, bezahlen und festschreiben kann ich nicht, und verschicken kann ich nur Rechnungen, Angebote, Auftragsbestätigungen, Lieferscheine, Gutschriften und Mahnungen an deine Kunden. Alles andere mach bitte selbst in Lexware.' });
    if (command === 'unclear') return this.#say({ text: `Das kann ich noch nicht, oder ich habe dich nicht verstanden. Frag mich „${commands.help.say}“, dann zeige ich dir alles, was geht.` });
    if (commands[command].effect === 'write' && workbench.stage === 'read') return this.#say({ text: readOnlyText });
    this.#last = command;
    const period = periodIn(text, today());
    // Ohne Zeitangabe ist der letzte Monat gemeint. Eine, die er nicht versteht, darf er nicht stillschweigend dafür halten.
    if (!period && ['readMonth', 'exportMonth', 'prepareVat', 'fetchBwa', 'checkBalance'].includes(command) && namesTime(text)) return this.#say({ text: 'Welchen Zeitraum meinst du genau? Sag es mir bitte noch einmal mit Monat und Jahr, etwa: November 2026.' });
    switch (command) {
      case 'help': return this.#help();
      case 'show': return this.#show(text, name, category, period);
      case 'openQuestions': return this.#openQuestions();
      case 'status': return this.#status();
      case 'openInvoices': return this.#openInvoices(name);
      case 'readMonth': {
        const month = period?.from ?? shiftMonth(today().slice(0, 7), -1);
        if (period && period.from !== period.to) return this.#say({ text: 'Ich zähle immer einen Monat zusammen. Welchen möchtest du sehen?' });
        return this.#begin({ job: 'readMonth', month }, `Ich zähle ${monthLabel(month)} zusammen.`);
      }
      case 'exportMonth': return this.#handOver(period);
      case 'prepareVat': return this.#vat(period);
      case 'fetchBwa': return this.#bwa(period);
      case 'collectBinder': {
        if (!period) return this.#say({ text: 'Aus welcher Zeit sollen die Belege sein? Sag es bitte noch einmal mit einem Monat, einem Quartal oder einem Jahr dazu.' });
        const kind = binderKind(text, { ...(name ? { name } : {}), ...(category ? { category } : {}) });
        const what = [category && `Kategorie „${category}“`, name && `${kind === 'income' ? 'Kunde' : 'Name'} „${name}“`].filter(Boolean).join(', ') || { expenses: 'alle gebuchten Ausgaben', income: 'alle Einnahmen', all: 'alle Einnahmen und Ausgaben' }[kind];
        return this.#begin({ job: 'collectBinder', binder: { ...period, kind, ...(category ? { category } : {}), ...(name ? { supplier: name } : {}) } }, `Ich stelle die Mappe zusammen: ${what}, ${span(period)}.`);
      }
      case 'fetchFromBank': return this.#ask({ text: 'Soll ich Lexware die neuesten Umsätze bei deiner Bank abrufen lassen? Will die Bank eine TAN oder deine Zugangsdaten, gibst du sie selbst im Lexware-Fenster ein.', yes: 'Umsätze abrufen' }, { kind: 'job', order: { job: 'fetchFromBank' } });
      case 'readTransactions': return this.#begin({ job: 'readTransactions' }, 'Ich hole die Umsätze und suche passende Belege.');
      case 'searchMail': return this.#begin({ job: 'searchMail' }, 'Ich suche in deinem Postfach.');
      case 'searchAmazon': return this.#begin({ job: 'searchAmazon' }, 'Ich suche in deinen Bestellungen bei Amazon.');
      case 'checkBooks': return this.#begin({ job: 'checkBooks' }, 'Ich prüfe deinen Bestand.');
      case 'previewReceipts': return this.#begin({ job: 'previewReceipts' }, 'Ich sehe mir die neuen Belege an.');
      case 'suggestRules': return this.#begin({ job: 'suggestRules' }, 'Ich sehe nach, wie du bisher gebucht hast.');
      case 'uploadReceipts': {
        const { folder, waiting } = await workbench.inbox();
        if (waiting.length === 0) return this.#say({ text: `In deinem Ordner liegt kein neuer Beleg. Leg ihn hier hinein: ${folder}` });
        return this.#ask({ text: `${oneOrMany(waiting.length, 'Ein Beleg liegt', 'Belege liegen')} in deinem Ordner. Soll ich ${waiting.length === 1 ? 'ihn' : 'sie'} zu Lexware hochladen? Danach ${waiting.length === 1 ? 'liegt die Datei' : 'liegen die Dateien'} im Unterordner „erledigt“, gelöscht wird nichts.`, items: cut(waiting), yes: 'Belege hochladen' }, { kind: 'job', order: { job: 'uploadReceipts' } });
      }
      case 'bookReceipts': return this.#ask({ text: 'Soll ich die neuen Belege buchen? Ich buche nur, was eindeutig ist. Bei Zweifeln frage ich dich.', yes: 'Belege buchen' }, { kind: 'job', order: { job: 'bookReceipts' } });
      case 'linkTransactions': return this.#ask({ text: 'Soll ich die Zahlungen zuordnen? Ich erledige nur, was eindeutig ist, und buche Privates nach deinen Regeln.', yes: 'Zahlungen zuordnen' }, { kind: 'job', order: { job: 'linkTransactions' } });
      case 'reviewBookings': return this.#ask({ text: 'Soll ich frühere Buchungen mit deinen heutigen Regeln vergleichen? Was nicht mehr passt, lege ich dir als Rückfrage vor.', yes: 'Buchungen vergleichen' }, { kind: 'job', order: { job: 'reviewBookings' } });
      case 'newRule': return this.#rule(text);
      case 'fixRule': return this.#fixRule(text, name, category);
      case 'remember': return this.#remember(noteOf(text));
      case 'notes': return this.#recall(name);
      case 'recallWork': return this.#recallWork(text);
      case 'explainBooking': return this.#explain(text, name);
      case 'draftSales': return this.#sales(text);
      case 'remind': return this.#remind(text, name);
      case 'splitPrivate': return this.#splitPrivate(text, name);
      case 'release': return this.#release(text, name);
      case 'addContact': return this.#addContact(text, name);
      case 'editContact': return this.#editContact(text, name);
      case 'archiveContact': return this.#archive(text, name);
      case 'hideTransaction': return wantsBack(text) ? this.#showAgain(text, name) : this.#hide(text, name);
      case 'rebook': return this.#rebook(text, name, category);
      case 'bookTogether': return this.#together(text, name);
      case 'bookTransit': return this.#transit(text);
      case 'settleReturn': return this.#settleReturn(text, name);
      case 'bookPayout': return this.#payout();
      case 'bookTrip': return this.#trip(text);
      case 'downPayment': case 'closingInvoice': return this.#projectInvoice(command, text, name);
      case 'complain': return this.#complain(text, name);
      case 'seriesInvoice': return this.#series(text, name);
      case 'paidPrivately': return this.#paidPrivately(text, name);
      case 'cashEntry': return this.#cash(text, name);
      case 'checkBalance': return this.#balance(text);
      case 'draftStanding': return this.#standing(text, name, category);
      case 'prepareTransfers': return this.#transfers(name);
      case 'draftLikeLast': return this.#likeLast(text, name);
      case 'invoiceFromQuote': return this.#carryForward(text, 'invoice', name);
      case 'changeDraft': return this.#changeDraft(text, name);
      case 'finishDraft': return this.#finishDraft(text, name);
      case 'furtherDocument': return this.#carryForward(text, carryIn(text).to === 'orderconfirmation' ? 'orderconfirmation' : 'deliverynote', name);
      case 'cancelInvoice': return this.#cancelInvoice(text, name);
      case 'creditInvoice': return this.#creditInvoice(text, name);
      case 'sendDocument': return this.#sendDocument(text, name);
      default: return command satisfies never;
    }
  }

  /** Erst, was gerade sinnvoll ist, dann alles, was geht. */
  #help(): void {
    const steps = nextSteps(this.#tools.workbench.situation()).slice(0, 3);
    this.#say({ text: 'Das würde ich als Nächstes machen. Sag einfach den Satz oder tippe unten darauf:', items: steps.map(({ command, why }) => `${why} „${commands[command].say}“`) });
    this.#say({ text: 'Und das kann ich alles. Sag es in deinen eigenen Worten:', items: Object.entries(topics).map(([topic, names]) => `${topic}: ${names.map((n) => `„${commands[n].say}“`).join(', ')}`) });
  }

  /** Eine Rückfrage, die der Nutzer im Gespräch beantwortet hat. Vor dem Buchen sieht er noch einmal genau, was geschieht. */
  async #askToBook(id: number, { category, meal }: { category?: string; meal?: Meal }): Promise<void> {
    const { row, shares, category: chosen, needsMeal } = await this.#tools.workbench.planAnswer(id, category);
    if (needsMeal && !meal) throw new Refused('meal', 'Zu einem Geschäftsessen gehören der Anlass und alle Teilnehmer.');
    const as = shares.map((s) => `${s.category}, ${euro(s.grossCents)} mit ${s.taxPercent} % Umsatzsteuer`), label = `${row.supplier}${row.number ? `, Nr. ${row.number}` : ''}`;
    this.#outdate(id);
    this.#ask({
      text: `Soll ich diesen Beleg von ${row.supplier} so buchen?`, show: questionsToShow([row]), yes: 'Beleg buchen',
      items: [`${label}${row.date ? `, ${german(row.date)}` : ''}`, ...as, ...(needsMeal && meal ? [`Anlass: ${meal.occasion}`, `Teilnehmer: ${meal.guests}`] : []), ...row.doubts.map((d) => `Bedenke: ${d}`)],
    }, { kind: 'question', id, label, as: [...new Set(shares.map((s) => s.category))].join(' und '), ...(chosen ? { category: chosen } : {}), ...(needsMeal && meal ? { meal } : {}) });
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
    }, { kind: 'readAgain', id });
  }

  /** Will der Nutzer den Beleg anders buchen oder selbst übernehmen, gilt die vorige Frage dazu nicht mehr. */
  #outdate(question: number): void {
    const { store } = this.#tools;
    for (const { id } of store.waiting()) {
      const task = store.task(id);
      if ((task?.kind !== 'question' && task?.kind !== 'readAgain') || task.id !== question) continue;
      store.settle(id, false);
      this.#continues.delete(id);
    }
    this.#changed();
  }

  #openQuestions(): void {
    const rows = this.#tools.workbench.questions();
    if (rows.length === 0) return this.#say({ text: 'Gerade ist keine Rückfrage offen.' });
    this.#say({ text: `${oneOrMany(rows.length, 'Eine Rückfrage wartet', 'Rückfragen warten')} auf dich. Tippe auf einen Beleg, um ihn anzusehen.`, items: cut(rows.map((q) => `${q.supplier}: ${q.doubts.join(' ')}`)), show: questionsToShow(rows), page: 'questions' });
  }

  /** Sucht heraus, was der Nutzer sehen will. Ist es eindeutig, geht es gleich auf. */
  async #show(text: string, said?: string, category?: string, period?: Period): Promise<void> {
    const { workbench, live } = this.#tools;
    const look = lookIn(text), amounts = amountsIn(text), day = dayIn(text);
    // „Beleg“ oder „Umsatz“ hält das Modell manchmal für einen Namen.
    const name = [said, category].find((n) => n && !/^(?:belege?|rechnung(?:en)?|umsatz|umsätze|zahlung(?:en)?|quittung(?:en)?|angebote?|abbuchung(?:en)?|entw[uü]rfe?)$/i.test(n));
    const inTime = (date?: string) => (!day || !!date?.endsWith(day)) && (!period || !!day || (!!date && date.slice(0, 7) >= period.from && date.slice(0, 7) <= period.to));
    let found: Viewable[];
    if (look.kind === 'transaction') {
      if (workbench.transactions().length === 0) {
        const { ok, stopped, text: why } = await workbench.begin({ job: 'readTransactions' });
        if (!ok || stopped) return this.#say({ text: why, ...(ok ? {} : { state: 'failed' as const }) });
      }
      const fits = meant(day ? text : '', name);
      found = workbench.transactionsLike((line) => fits(line) && inTime(line.date) && (amounts.length === 0 || amounts.includes(Math.abs(line.cents)))).map((t) => ({ kind: 'transaction', id: t.id, label: `${t.name || t.purpose}, ${german(t.date)}, ${euro(t.cents)}` }));
    } else {
      await workbench.freshen();
      const numbered = look.number ? workbench.documentsLike((e) => !!e.number && containsName(e.number, look.number!)) : [];
      const entries = look.number ? numbered : workbench.documentsLike((e, alsoCalled) => (!name || plain(`${e.name} ${alsoCalled}`).includes(plain(name))) && (!look.types || look.types.includes(e.type)) && (!look.drafts || e.status === 'draft') && inTime(e.date) && (amounts.length === 0 || amounts.includes(e.grossCents)));
      found = entries.map((e) => ({ kind: 'document', id: e.id, label: documentLabel(e) }));
    }
    const what = look.kind === 'transaction' ? 'Umsatz' : 'Beleg';
    if (found.length === 0) return this.#say({ text: `Dazu finde ich keinen ${what}${name ? ` von oder an „${name}“` : ''}. Nenn mir bitte einen Namen, eine Nummer, einen Tag oder einen Betrag.` });
    const [first] = found;
    if (first && (found.length === 1 || look.newest)) {
      this.#say({ text: found.length === 1 ? `Hier ist der ${what}:` : `Das ist der neueste von ${found.length}:`, show: [first] });
      return live.send({ type: 'show', what: first });
    }
    this.#say({ text: `Ich finde ${found.length} ${look.kind === 'transaction' ? 'Umsätze' : 'Belege'}${found.length > shown ? `, hier sind die ${shown} neuesten` : ''}. Welchen möchtest du sehen?`, show: found.slice(0, shown) });
  }

  #status(): void {
    const { open, missing } = this.#tools.workbench.overview();
    const items = [
      ...(open.questions > 0 ? [`${oneOrMany(open.questions, 'Eine Rückfrage wartet', 'Rückfragen warten')} auf deine Antwort.`] : []),
      ...(open.receipts > 0 ? [`${oneOrMany(open.receipts, 'Ein Beleg ist', 'Belege sind')} noch nicht gebucht.`] : []),
      ...(open.transactions > 0 ? [`${oneOrMany(open.transactions, 'Ein Umsatz hat', 'Umsätze haben')} noch keinen Beleg.`] : []),
      ...missing.map((m) => m.message),
    ];
    const read = this.#tools.workbench.transactions().length > 0;
    this.#say({
      text: items.length > 0 ? 'Das ist offen:' : read ? 'Alles erledigt. Gerade ist nichts offen.' : 'Bei den Belegen ist nichts offen. Die Umsätze habe ich noch nicht geholt.',
      ...(items.length > 0 ? { items } : {}), ...(open.questions > 0 ? { page: 'questions' as const } : items.length > 0 ? { page: 'overview' as const } : {}),
    });
  }

  async #openInvoices(name?: string): Promise<void> {
    await this.#tools.workbench.freshen();
    const all = this.#tools.workbench.reports().invoices;
    const rows = name ? all.filter((i) => sameCustomer(i, name)) : all;
    if (rows.length === 0) return this.#say({ text: name ? `Von „${name}“ ist keine Rechnung offen.` : 'Niemand schuldet dir gerade Geld. Alle Rechnungen sind bezahlt.' });
    const sum = rows.reduce((total, i) => total + i.openCents, 0);
    this.#say({ text: `${oneOrMany(rows.length, 'Eine Rechnung ist', 'Rechnungen sind')} offen, zusammen ${euro(sum)}.`, items: cut(rows.map(invoiceLine)), page: 'reports' });
  }

  async #handOver(period?: Period): Promise<void> {
    const { workbench, today } = this.#tools;
    const month = period?.from ?? shiftMonth(today().slice(0, 7), -1);
    if (period && period.from !== period.to) return this.#say({ text: 'Ich exportiere immer einen Monat. Welchen möchtest du haben?' });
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

  async #remind(text: string, name?: string): Promise<void> {
    const { workbench, today } = this.#tools, wish = reminderIn(text, today());
    if ('unclear' in wish) return this.#say({ text: wish.unclear });
    // Eine Mahnung darf auf ein früheres Schreiben folgen, eine Erinnerung nicht.
    const only = await this.#overdue(text, name, (i) => i.reminder === 'possible' || (wish.kind === 'dunning' && i.reminder === 'done'), wish.kind === 'dunning' ? 'Welche Rechnung soll ich anmahnen?' : 'An welche Rechnung soll ich erinnern?');
    if (only) await this.#offerReminder(only, wish);
  }

  async #offerReminder(only: InvoiceRow, wish: ReminderWish, lead = ''): Promise<void> {
    const plan = await this.#tools.workbench.planReminder(only.id, wish), { title, earlier, totalCents, introduction } = plan;
    this.#ask({
      text: `${lead}Soll ich ${only.customer} diese ${title} über ${euro(totalCents)} schreiben? Ich lege sie in Lexware als Entwurf an. Verschicken ist ein eigener Schritt.`,
      items: [invoiceLine(only), ...(earlier.length > 0 ? [`Bisher geschrieben: ${earlier.map((l) => `${l.title} vom ${german(l.date)}`).join(', ')}`] : []), `Text: ${introduction}`],
      yes: wish.kind === 'dunning' ? 'Mahnung entwerfen' : 'Erinnerung entwerfen',
    }, { kind: 'remind', plan });
  }

  /** Die eine überfällige Rechnung, die der Satz meint. Sonst fragt er nach. */
  async #overdue(text: string, name: string | undefined, fits: (i: InvoiceRow) => boolean, which: string): Promise<InvoiceRow | undefined> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const late = workbench.reports().invoices.filter((i) => i.daysOverdue > 0 && fits(i));
    const numbered = late.filter((i) => i.number && plain(text).includes(plain(i.number)));
    const found = numbered.length > 0 ? numbered : name ? late.filter((i) => sameCustomer(i, name)) : late;
    if (found.length === 1) return found[0];
    this.#say(found.length > 1 ? { text: `${which} Nenn mir bitte die Nummer.`, items: cut(found.map(invoiceLine)) }
      : { text: name ? `Zu „${name}“ finde ich keine überfällige Rechnung, an die ich erinnern könnte.` : 'Gerade ist keine Rechnung überfällig, an die ich erinnern könnte.', page: 'reports' });
    return undefined;
  }

  async #sendLetter(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools;
    const only = await this.#overdue(text, name, (i) => i.reminder !== undefined, 'Zu welcher Rechnung gehört das Schreiben?');
    if (!only) return;
    const last = (await workbench.letters(only.id)).at(-1);
    if (!last) return this.#say({ text: `An ${only.customer} ist zu ${only.number ?? 'dieser Rechnung'} noch nichts geschrieben. Soll ich mahnen, sag es mir so: Mahn ${only.customer}.` });
    await this.#offerMail({ id: last.id, kind: 'dunning' }, `das Schreiben „${last.title}“ vom ${german(last.date)}`);
  }

  async #splitPrivate(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools;
    const amounts = amountsIn(text);
    if (amounts.length === 0) return this.#say({ text: 'Wie viel davon war privat? Sag es mir bitte mit dem Betrag, etwa: Von der Tankstelle sind 15 € privat.' });
    if (workbench.transactions().length === 0) {
      const { ok, stopped, text: why } = await workbench.begin({ job: 'readTransactions' });
      if (!ok || stopped) return this.#say({ text: why, ...(ok ? {} : { state: 'failed' as const }) });
    }
    const found = workbench.splittable(amounts, meant(text, name));
    const [only] = found;
    if (!only) return this.#say({ text: `Ich finde keine offene Abbuchung${name ? ` von „${name}“` : ''}, von der dieser Betrag ein Teil sein kann.`, page: 'transactions' });
    if (found.length > 1) return this.#say({ text: 'Welche Zahlung meinst du? Sag es mir bitte noch einmal mit dem Tag, etwa: am 14.12.', items: cut(found.map(({ line, wholeCents }) => `${line.name}, ${german(line.date)}: ${euro(wholeCents)}`)) });
    const { id, partCents, wholeCents, line, no } = only;
    if (no) return this.#say({ text: no, page: 'transactions' });
    const rest = wholeCents - partCents;
    this.#ask({ text: `Soll ich von der Zahlung an ${line.name} vom ${german(line.date)} ${euro(partCents)} als privat buchen? ${rest > 0 ? `${euro(rest)} bleiben offen, dafür brauchst du einen Beleg.` : 'Damit ist sie ganz zugeordnet.'}`, yes: 'Als privat buchen' }, { kind: 'split', transaction: id, shownCents: wholeCents, partCents });
  }

  async #release(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools;
    const amounts = amountsIn(text), fits = meant(text, name);
    const find = () => workbench.assignedTo((line) => fits(line) && (amounts.length === 0 || amounts.includes(Math.abs(line.cents))));
    // Seit dem letzten Lesen kann der Nutzer selbst etwas zugeordnet haben.
    if (find().length === 0) {
      const { ok, stopped, text: why } = await workbench.begin({ job: 'readTransactions' });
      if (!ok || stopped) return this.#say({ text: why, ...(ok ? {} : { state: 'failed' as const }) });
    }
    const found = find();
    const [only] = found;
    if (!only) return this.#say({ text: `Ich finde keine zugeordnete Zahlung${name ? ` von oder an „${name}“` : ''}, die dazu passt.`, page: 'transactions' });
    if (found.length > 1) return this.#say({ text: 'Welche Zahlung meinst du? Sag es mir bitte noch einmal mit Name, Tag und Betrag.', items: cut(found.map((l) => `${l.name}, ${german(l.date)}: ${euro(l.cents)}`)) });
    const was = await workbench.viewAssigned(only.id);
    this.#ask({ text: `Soll ich bei der Zahlung ${only.name} vom ${german(only.date)} über ${euro(only.cents)} ${was.length === 1 ? 'diese Zuordnung' : `alle ${was.length} Zuordnungen`} lösen? Danach ist sie wieder offen. Der Beleg selbst bleibt, wie er ist.`, items: was, yes: 'Zuordnung lösen' }, { kind: 'release', transaction: only.id, was });
  }

  /** Ob zwei gleiche Zeilen eine Zahlung sind oder zwei, weiß nur der Nutzer. Deshalb sieht er beide und entscheidet. */
  async #hide(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools;
    if (/(?<!\p{L})privat/iu.test(text)) return this.#say({ text: 'Private Zahlungen blende ich nicht aus, sonst stimmt dein Kontostand in den Büchern nicht mehr. Ich buche sie als privat. Sag mir dazu den Namen, etwa: Buch alle Zahlungen an das Kino als privat.' });
    const { ok, stopped, text: why } = await workbench.begin({ job: 'readTransactions' });
    if (!ok || stopped) return this.#say({ text: why, ...(ok ? {} : { state: 'failed' as const }) });
    const amounts = amountsIn(text), named = meant(text, name), specific = name !== undefined || amounts.length > 0;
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
        items: now.map((d) => withPurpose(d.hide)), yes: `Alle ${now.length} ausblenden`,
      }, { kind: 'hide', rows: now });
    }
    if (stuck.length > 0) return this.#say({ text: 'Diese Umsätze stehen doppelt da, sind aber beide schon zugeordnet. Lös erst bei einem die Zuordnung, dann blende ich ihn aus.', items: cut(stuck.map(withPurpose)), page: 'transactions' });
    if (saysDoubled(text)) return this.#say({ text: `Ich finde ${specific ? 'dazu ' : ''}keinen Umsatz, der auf einem Konto zweimal mit gleichem Tag, Betrag und Namen steht.`, page: 'transactions' });
    if (!specific) return this.#say({ text: 'Welchen Umsatz soll ich ausblenden? Nenn mir bitte den Namen oder den Betrag.' });
    const found = workbench.unassigned(fits), [single] = found;
    if (!single) return this.#say({ text: 'Ich finde keinen offenen Umsatz, der dazu passt. Hängt schon etwas daran, muss die Zuordnung erst gelöst werden.', page: 'transactions' });
    if (found.length > 1) return this.#say({ text: 'Welchen Umsatz meinst du? Sag es mir bitte noch einmal mit Name, Tag und Betrag.', items: cut(found.map(withPurpose)) });
    this.#ask({ text: `Diesen Umsatz gibt es nur einmal. Ist das Geld wirklich geflossen, sollte er stehen bleiben. Soll ich ihn trotzdem ausblenden? ${counts}${rejects([{ hide: single }])}`, items: [withPurpose(single)], yes: 'Ausblenden' }, { kind: 'hide', rows: [{ hide: single }] });
  }

  async #addContact(text: string, name?: string): Promise<void> {
    const has = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})`, 'iu').test(text);
    if (!name) return this.#say({ text: 'Wie heißt der neue Kontakt? Sag es mir bitte so: Leg die Mühle Grünwald als neuen Kunden an. Anschrift und E-Mail-Adresse kannst du gleich dazusagen.' });
    const customer = has('kund'), vendor = has('lieferant');
    if (customer === vendor) return this.#say({ text: `Ist ${name} ein Kunde oder ein Lieferant? Sag es mir bitte so: Leg ${name} als neuen Kunden an.` });
    const salutation = /(?<!\p{L})(Herr|Frau)n?\s/u.exec(text)?.[1], bare = name.replace(/^(?:Herrn?|Frau)\s+/, '');
    const { facts, name: full, hints } = await this.#factsIn(text, bare);
    const plan = await this.#tools.workbench.planNewContact({ name: full, role: customer ? 'customer' : 'vendor', ...(salutation || has('privatperson|privatkund|person') ? { person: salutation ? { salutation } : {} } : {}) }, facts);
    if ('exists' in plan) return this.#say({ text: `${plan.exists.name} gibt es schon, Nr. ${plan.exists.number}${plan.exists.archived ? `. Der Kontakt liegt im Archiv. Sag: Hol den Kontakt ${plan.exists.number} aus dem Archiv` : ''}.` });
    this.#ask({ text: `Soll ich diesen Kontakt anlegen?${plan.changes.some((c) => c.startsWith('Rechnungsadresse')) ? '' : ' Die Anschrift fehlt noch, ohne sie geht keine Rechnung. Du kannst sie mir auch später sagen.'}`, items: [...plan.changes, ...hints], yes: 'Kontakt anlegen' }, { kind: 'contact', edit: plan });
  }

  /** Was der Satz über einen Kontakt sagt. Fehlt die Anschrift und nennt er eine Webseite, kommt sie aus deren Impressum. */
  async #factsIn(text: string, name: string): Promise<{ facts: ContactFacts; name: string; hints: string[] }> {
    const facts = contactFactsIn(text), site = siteIn(text);
    if (facts.address || !site) return { facts, name, hints: [] };
    const { address, owner, above, others, host } = await this.#tools.workbench.imprint(site, name);
    return {
      facts: { ...facts, address }, name: owner ?? name,
      hints: [`Die Anschrift steht so im Impressum von ${host}.`, ...(above ? [`Dort steht über der Anschrift „${above}“, nicht „${name}“.`] : []), ...(others.length > 0 ? [`Dort steht noch eine andere Anschrift: ${others.slice(0, 3).map((a) => `${a.street}, ${a.zip} ${a.city}`).join('; ')}`] : [])],
    };
  }

  /** Der letzte Beleg an diesen Kunden dient als Vorlage, sonst der letzte überhaupt. */
  async #likeLast(text: string, said?: string): Promise<void> {
    const { workbench } = this.#tools, { kind, customer: heard, isNew, like, changes } = likeLastIn(text), customer = heard ?? (said !== like ? said : undefined), what = kind === 'invoice' ? 'die Rechnung' : 'das Angebot';
    if (!customer) return this.#say({ text: `Für wen soll ${what} sein? Sag zum Beispiel: Mach ${kind === 'invoice' ? 'eine Rechnung' : 'ein Angebot'} wie letztes Mal für die Mühle Grünwald.` });
    await workbench.freshen();
    const cards = (await workbench.contactCards()).filter((c) => !isCollective(c)), exact = cards.filter((c) => companyKey(c.name) === companyKey(customer));
    const all = exact.length > 0 ? exact : cards.filter((c) => containsName(c.name, customer)), known = all.filter((c) => !c.archived && c.roles.includes('customer')), [card] = known;
    if (known.length > 1) return this.#say({ text: `Welchen Kunden meinst du? Sag mir bitte den ganzen Namen.`, items: cut(known.map((c) => `${c.name}${c.city ? `, ${c.city}` : ''}`)) });
    if (!card && all.length > 0) return this.#say({ text: `${all[0]!.name} gibt es schon, ${all[0]!.archived ? `aber im Archiv. Sag zuerst: Hol den Kontakt ${all[0]!.number} aus dem Archiv.` : 'aber nur als Lieferant. Mach den Kontakt in Lexware bitte zuerst auch zum Kunden.'}` });
    if (!card && !isNew) return this.#say({ text: `Den Kunden „${customer}“ finde ich in Lexware nicht. Ist er neu, sag das bitte dazu, mit seiner Anschrift oder Webseite.` });

    const listed = workbench.documentsLike((e) => e.type === kind && e.status !== 'voided');
    const past = [...listed].sort((a, b) => (b.date ?? b.created).localeCompare(a.date ?? a.created) || b.created.localeCompare(a.created) || (b.number ?? '').localeCompare(a.number ?? '', 'de', { numeric: true }));
    const own = past.filter((e) => sameCustomer({ customer: e.name }, like ?? card?.name ?? customer)), last = own[0] ?? (like ? undefined : past[0]);
    if (!last) return this.#say({ text: like ? `Für „${like}“ finde ich ${kind === 'invoice' ? 'keine Rechnung' : 'kein Angebot'}, das ich als Vorlage nehmen kann.`.replace('Rechnung, das', 'Rechnung, die') : `Du hast noch ${kind === 'invoice' ? 'keine Rechnung' : 'kein Angebot'} geschrieben. Nenn mir für das erste Mal bitte die Positionen mit Mengen und Preisen.` });
    const template = await workbench.viewTemplate({ id: last.id, kind }, changes);

    let contact: { id?: string; name: string; city?: string; edit?: ContactEdit } | undefined = card && { id: card.id, name: card.name, ...(card.city ? { city: card.city } : {}) }, about: string[] = [];
    if (!contact) {
      const { facts, name, hints } = await this.#factsIn(text, customer);
      if (!facts.address) return this.#say({ text: `Für einen neuen Kunden brauche ich die Anschrift. Sag sie dazu, etwa „Am Wall 3, 12345 Musterstadt“ oder „Anschrift wie im Impressum auf www.beispiel.example“.` });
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
      items: [...about, ...(template.changes ? [`Anders als in der Vorlage: ${template.changes.said.join('; ')}`] : []), ...cut(lines), ...wording],
      show: [{ kind: 'document', id: last.id, label: documentLabel(last) }], yes: contact.edit ? 'Kunde und Entwurf anlegen' : 'Entwurf anlegen',
    }, { kind: 'likeLast', template, contact, texts });
  }

  /** Die Angaben liest der Code aus dem Satz, das Modell nur den Namen. */
  async #editContact(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools;
    const cards = (await workbench.contactCards()).filter((c) => !c.archived && !isCollective(c));
    const numbered = cards.filter((c) => c.number.length >= 3 && containsName(text, c.number)), exact = cards.filter((c) => name && plain(c.name) === plain(name));
    if (numbered.length === 0 && !name) return this.#say({ text: 'Um wen geht es? Nenn mir bitte den Namen dazu, wie er in deinen Kontakten steht.' });
    const found = numbered.length > 0 ? numbered : exact.length > 0 ? exact : cards.filter((c) => plain(c.name).includes(plain(name!))), [only] = found;
    if (!only) return this.#say({ text: `Den Kontakt „${name}“ finde ich nicht. Ist er neu, sag: Leg ${name} als neuen Kunden an.` });
    if (found.length > 1) return this.#say({ text: 'Welchen Kontakt meinst du? Sag es mir bitte noch einmal mit der Nummer.', items: cut(found.map((c) => `${c.name}, Nr. ${c.number}${c.city ? `, ${c.city}` : ''}`)) });
    const { facts, hints } = await this.#factsIn(text, only.name);
    if (!hasFacts(facts)) return this.#say({ text: `Was ist neu bei ${only.name}? Sag mir die E-Mail-Adresse, die Telefonnummer oder die ganze Anschrift, etwa: Die neue Anschrift von ${only.name} ist Am Wall 3, 12345 Musterstadt.` });
    const plan = await workbench.planContactEdit(only.id, facts);
    if (plan.changes.length === 0) return this.#say({ text: `Bei ${plan.name} steht das schon genau so.` });
    this.#ask({ text: `Soll ich das bei ${plan.name} ändern? Fertige Belege bleiben, wie sie sind.`, items: [...plan.changes, ...hints, ...plan.hints], yes: 'Ändern' }, { kind: 'contact', edit: plan });
  }

  /** Welcher von gleichen Kontakten bleibt, entscheiden die Belege. Bestätigt wird jede Gruppe mit Nummern, denn die Namen sind ja gleich. */
  async #archive(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools, back = wantsContactBack(text), all = (await workbench.contactCards()).filter((c) => !isCollective(c));
    const numbered = all.filter((c) => c.number.length >= 3 && containsName(text, c.number));
    const fits = (c: ContactCard) => (numbered.length > 0 ? numbered.includes(c) : !name || plain(c.name).includes(plain(name)));
    const show = (c: ContactCard) => `${c.name}, Nr. ${c.number}${c.city ? `, ${c.city}` : ''}`;
    const found = all.filter((c) => c.archived === back && fits(c)), [only] = found, specific = numbered.length > 0 || name !== undefined;
    if (back) {
      if (!only) return this.#say({ text: specific ? 'Im Archiv finde ich keinen Kontakt, der dazu passt.' : 'In deinem Archiv liegt kein Kontakt.' });
      if (found.length > 1) return this.#say({ text: 'Welchen Kontakt soll ich zurückholen? Nenn mir bitte die Nummer.', items: cut(found.map(show)) });
      return this.#ask({ text: 'Soll ich diesen Kontakt aus dem Archiv zurückholen?', items: [show(only)], yes: 'Zurückholen' }, { kind: 'archive', contacts: [only], back });
    }
    const groups = numbered.length > 0 ? [] : doubledContacts(all).filter((g) => g.some(fits)), now = groups.slice(0, contactsAtOnce), left = groups.length - now.length;
    const documents = await workbench.countDocuments(now.flat().map((c) => c.id));
    const plans = now.map((g) => planArchive(g, documents)), contacts = plans.flatMap((p) => p.archive);
    const after = 'Die Belege bleiben, wie sie sind. Für neue Belege nimmst du dann nur noch den anderen Kontakt. Zurückholen kann ich ihn jederzeit.';
    const withCount = (c: ContactCard, counts = documents) => `Nr. ${c.number}${c.city ? `, ${c.city}` : ''} (${oneOrMany(counts.get(c.id) ?? 0, 'ein Beleg', 'Belege')})`;
    if (contacts.length > 0) return this.#ask({
      text: `${contacts.length === 1 ? 'Dieser Kontakt ist doppelt. Soll ich ihn' : `Diese ${contacts.length} Kontakte sind doppelt. Soll ich sie`} ins Archiv legen? ${after}${left > 0 ? ` ${oneOrMany(left, 'Eine weitere Gruppe kommt', 'weitere Gruppen kommen')} danach dran.` : ''}`,
      items: plans.flatMap((p) => p.archive.map((c) => `${c.name}: ${withCount(c)} ins Archiv, ${p.keep.name === c.name ? '' : `„${p.keep.name}“ `}${withCount(p.keep)} bleibt`)), yes: contacts.length === 1 ? 'Archivieren' : `Alle ${contacts.length} archivieren`,
    }, { kind: 'archive', contacts, back });
    if (plans.length > 0) return this.#say({ text: 'Diese Kontakte gibt es einmal als Kunde und einmal als Lieferant. Das ist in Ordnung, beide werden gebraucht.', items: cut(plans.map((p) => p.keep.name)) });
    if (!specific || /doppelt/iu.test(text)) return this.#say({ text: specific ? 'Diesen Kontakt gibt es nicht doppelt.' : 'Ich finde keine doppelten Kontakte. Soll ein bestimmter ins Archiv, sag mir seinen Namen.' });
    if (!only) return this.#say({ text: 'Ich finde keinen Kontakt, der dazu passt.' });
    if (found.length > 1) return this.#say({ text: 'Welchen Kontakt soll ich archivieren? Nenn mir bitte die Nummer.', items: cut(found.map(show)) });
    this.#ask({ text: 'Soll ich diesen Kontakt ins Archiv legen? Er verschwindet damit aus deiner Kontaktliste. Seine Belege bleiben, wie sie sind, und zurückholen kann ich ihn jederzeit.', items: [`${only.name}: ${withCount(only, await workbench.countDocuments([only.id]))}`], yes: 'Archivieren' }, { kind: 'archive', contacts: [only], back });
  }

  async #showAgain(text: string, name?: string): Promise<void> {
    const amounts = amountsIn(text), named = meant(text, name), all = await this.#tools.workbench.hiddenTransactions();
    const found = all.filter((l) => named(l) && (amounts.length === 0 || amounts.includes(Math.abs(l.cents)))), [only] = found;
    if (!only) return this.#say({ text: all.length === 0 ? 'In Lexware ist kein Umsatz ausgeblendet.' : 'Ich finde keinen ausgeblendeten Umsatz, der dazu passt.', ...(all.length > 0 ? { items: cut(all.map(withPurpose)) } : {}) });
    if (found.length > 1) return this.#say({ text: 'Welchen Umsatz soll ich wieder einblenden? Sag es mir bitte noch einmal mit Name, Tag und Betrag.', items: cut(found.map(withPurpose)) });
    this.#ask({ text: 'Soll ich diesen Umsatz wieder einblenden? Danach steht er wieder offen bei den Umsätzen.', items: [withPurpose(only)], yes: 'Einblenden' }, { kind: 'showAgain', transaction: only });
  }

  async #rebook(text: string, name?: string, category?: string): Promise<void> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const amounts = amountsIn(text), day = dayIn(text);
    const numbered = workbench.receiptsLike((e) => (e.number ?? '').length >= 3 && /\d/.test(e.number!) && containsName(text, e.number!));
    if (numbered.length === 0 && !name) return this.#say({ text: 'Welchen Beleg meinst du? Nenn mir bitte den Lieferanten oder die Belegnummer.' });
    const found = numbered.length > 0 ? numbered : workbench.receiptsLike((e, alsoCalled) => plain(`${e.name} ${alsoCalled}`).includes(plain(name!)) && (amounts.length === 0 || amounts.includes(e.grossCents)) && (!day || (e.date ?? '').endsWith(day)));
    const [only] = found;
    if (!only) return this.#say({ text: `Ich finde keinen gebuchten Beleg${name ? ` von „${name}“` : ''}, der dazu passt.` });
    if (found.length > 1) return this.#say({ text: 'Welchen Beleg meinst du? Sag es mir bitte noch einmal mit der Belegnummer.', items: cut(found.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).map((e) => `${e.name}, ${e.number ? `Nr. ${e.number}` : 'ohne Nummer'}${e.date ? `, ${german(e.date)}` : ''}: ${euro(e.grossCents)}`)) });
    const plan = await workbench.planRebook(only, text, category);
    this.#ask({
      text: `Soll ich diesen Beleg von ${plan.from} auf ${plan.to} umbuchen? Beträge und Umsatzsteuer bleiben gleich.`,
      items: [`${plan.supplier}${plan.number ? `, Nr. ${plan.number}` : ''}${only.date ? `, ${german(only.date)}` : ''}`, describeItems(plan.items)], yes: 'Umbuchen',
    }, { kind: 'rebook', plan, text });
  }

  async #bwa(period?: Period): Promise<void> {
    const { workbench, today } = this.#tools;
    const last = shiftMonth(today().slice(0, 7), -1);
    const wanted = bwaPeriod(period ?? { from: last, to: last });
    if (!wanted) return this.#say({ text: 'Die BWA gibt es in Lexware für einen Monat oder ein Quartal. Daneben steht immer das Jahr bis dahin. Welchen Zeitraum möchtest du?' });
    await workbench.freshen();
    const { label, file, sums } = await workbench.fetchBwa(wanted);
    const receipts = workbench.unbooked;
    this.#say({ text: `Hier ist die BWA für ${label}: ${file}`, items: [...(sums.length > 0 ? sums : ['In der Datei stehen keine Summen.']), ...(receipts > 0 ? [`${oneOrMany(receipts, 'Ein Beleg ist', 'Belege sind')} noch nicht gebucht. Was davon in diese Zeit gehört, fehlt in der BWA.`] : [])] });
  }

  async #vat(period?: Period): Promise<void> {
    const { workbench, today } = this.#tools;
    const now = today().slice(0, 7), last = shiftMonth(now, -1);
    const { from, to } = period ?? { from: last, to: last };
    const quarter = Number(to.slice(5)) % 3 === 0 && shiftMonth(to, -2) === from;
    if (from !== to && !quarter) return this.#say({ text: 'Die Voranmeldung gilt für einen Monat oder ein Quartal. Welchen Zeitraum möchtest du?' });
    const label = quarter ? `${Number(to.slice(5)) / 3}. Quartal ${to.slice(0, 4)}` : monthLabel(from);
    if (to >= now) return this.#say({ text: `${label} ist noch nicht vorbei. Frag mich bitte danach noch einmal.` });
    const vat = await workbench.vat(quarter ? [from, shiftMonth(from, 1), to] : [from]);
    if (vat.count === 0) return this.#say({ text: `Für ${label} gibt es keine gebuchten Belege.`, ...(vat.todos.length > 0 ? { items: cut(vat.todos) } : {}) });
    this.#say({
      text: vat.todos.length === 0 ? `Für die Umsatzsteuer, ${label}, habe ich nichts Offenes gefunden. Abgeben kann ich sie nicht, das machst du in Lexware.` : `Bevor du die Umsatzsteuer für ${label} in Lexware abgibst, ist noch etwas offen:`,
      items: [
        ...cut(vat.todos), `Umsatzsteuer aus Einnahmen: ${euro(vat.incomeTaxCents)}`, `Umsatzsteuer aus Ausgaben: ${euro(vat.expenseTaxCents)}`,
        vat.vatCents >= 0 ? `Ans Finanzamt: ${euro(vat.vatCents)}, geschätzt` : `Zurück vom Finanzamt: ${euro(-vat.vatCents)}, geschätzt`,
        'Ich schätze nach Belegdatum. Zählt bei dir der Tag der Zahlung oder hast du Belege aus dem Ausland, kommt Lexware auf andere Zahlen.',
        'Mit dem Abgeben schreibt Lexware alle Buchungen dieser Zeit fest.',
      ],
    });
  }

  async #standing(text: string, name?: string, category?: string): Promise<void> {
    const wish = standingIn(text, this.#tools.today(), name, category);
    if (typeof wish === 'string') return this.#say({ text: wish });
    const plan = await this.#tools.workbench.planStanding(wish);
    this.#ask({
      text: 'Soll ich diesen Dauerbeleg als Entwurf anlegen? Lexware bucht ihn erst regelmäßig, wenn du ihn dort selbst aktivierst.',
      items: [`${plan.label}: ${euro(plan.cents)} an ${plan.supplier}`, `Kategorie: ${plan.account}`, `Umsatzsteuer: ${plan.tax === 'Keine' ? 'keine' : plan.tax.replace('%', ' %')}${wish.tax ? '' : ', so gibt Lexware es vor'}`, `Rhythmus: ${/Tage/.test(plan.interval) ? `alle ${plan.interval}` : plan.interval}, zuerst am ${german(plan.first)}`],
      yes: 'Entwurf anlegen',
    }, { kind: 'standing', plan });
  }

  async #transfers(name?: string): Promise<void> {
    const { workbench } = this.#tools;
    const { rows, left } = await workbench.planTransfers(name);
    if (rows.length === 0) return this.#say({ text: name ? `Von „${name}“ ist kein Beleg offen.` : 'Es gibt nichts zu überweisen. Kein gebuchter Beleg ist noch offen.' });
    const ready = rows.flatMap(({ voucherId, supplier, number, plan }) => (plan.action === 'prepare' ? [{ voucherId, supplier, ...(number ? { number } : {}), transfer: plan.transfer }] : []));
    const unsure = rows.filter((r) => r.plan.action === 'ask'), none = rows.filter((r) => r.plan.action === 'none');
    const line = (r: TransferRow) => `${r.supplier}${r.number ? `, ${r.number}` : ''}, ${euro(r.grossCents)}: ${r.plan.action === 'ask' ? r.plan.why.join(' ') : r.plan.why}`;
    const rest = [
      ...(unsure.length > 0 ? ['Hier bin ich unsicher:', ...unsure.map(line)] : []), ...(none.length > 0 ? ['Das musst du nicht überweisen:', ...none.map(line)] : []),
      ...(left > 0 ? [`${oneOrMany(left, 'Ein weiterer offener Beleg kommt', 'weitere offene Belege kommen')} danach dran.`] : []),
    ];
    if (ready.length > 0) {
      return this.#ask({
        text: `Soll ich ${ready.length === 1 ? 'diese Überweisung' : `diese ${ready.length} Überweisungen über zusammen ${euro(ready.reduce((sum, r) => sum + r.transfer.cents, 0))}`} in Lexware vorbereiten? An die Bank geht nichts. Übermitteln musst du sie dort selbst.`,
        items: [...ready.map(orderLine), ...rest], yes: ready.length === 1 ? 'Überweisung vorbereiten' : `Alle ${ready.length} vorbereiten`,
      }, { kind: 'transfers', transfers: ready });
    }
    // Einzeln gefragt, reicht das Ja des Nutzers, sofern keine Angabe fehlt.
    const [only] = unsure;
    if (only && unsure.length === 1 && only.plan.action === 'ask' && only.plan.transfer) {
      const order = { voucherId: only.voucherId, supplier: only.supplier, ...(only.number ? { number: only.number } : {}), transfer: only.plan.transfer };
      return this.#ask({ text: `${only.plan.why.join(' ')} Soll ich die Überweisung trotzdem vorbereiten? An die Bank geht nichts.`, items: [orderLine(order)], yes: 'Überweisung vorbereiten' }, { kind: 'transfers', transfers: [order] });
    }
    this.#say({ text: unsure.length > 0 ? 'Eindeutig ist keine Überweisung. Nenn mir einen Lieferanten, dann gehen wir ihn einzeln durch.' : 'Es gibt nichts zu überweisen.', items: rest });
  }

  async #together(text: string, name?: string): Promise<void> {
    const { workbench, today } = this.#tools;
    const as = togetherAs(text);
    if (!as) return this.#say({ text: 'Ohne Beleg buche ich auf einmal nur Kontogebühren und Privates. Für alles andere brauchst du einen Beleg.' });
    if (as === 'private' && !name) return this.#say({ text: 'Welche Zahlungen waren privat? Sag es mir bitte mit dem Namen, etwa: Buch alle Zahlungen an das Kino als privat.' });
    // Für „alle“ zählt der heutige Stand.
    const { ok, stopped, text: why } = await workbench.begin({ job: 'readTransactions' });
    if (!ok || stopped) return this.#say({ text: why, ...(ok ? {} : { state: 'failed' as const }) });
    const days = daysIn(text, today()), named = meant('', name);
    const found = workbench.withoutReceipt((line) => (as === 'fees' ? isFee(line) : named(line)) && (!days || (line.date >= days.from && line.date <= days.to)));
    const what = as === 'fees' ? 'Kontogebühren' : 'privat';
    if (found.length === 0) return this.#say({ text: `Ich finde keine offene Abbuchung ohne Beleg, ${as === 'fees' ? 'die nach Kontogebühren aussieht' : `die zu „${name}“ passt`}. Wo Lexware selbst etwas vorschlägt, entscheidest du dort.`, page: 'transactions' });
    // Der Nutzer bestätigt nur, was er ganz gesehen hat.
    const now = found.slice(0, atOnce), left = found.length - now.length;
    const sum = euro(now.reduce((s, l) => s + Math.abs(l.cents), 0));
    this.#ask({
      text: `Soll ich ${now.length === 1 ? `diese Abbuchung über ${sum}` : `diese ${now.length} Abbuchungen über zusammen ${sum}`} als ${what} buchen, ohne Beleg und ohne Umsatzsteuer?${left > 0 ? ` ${oneOrMany(left, 'Eine weitere kommt', 'weitere kommen')} danach dran.` : ''}`,
      items: now.map(withPurpose), yes: now.length === 1 ? 'Buchen' : `Alle ${now.length} buchen`,
    }, { kind: 'together', transactions: now.map((l) => l.id), as });
  }

  async #transit(text: string): Promise<void> {
    const { workbench } = this.#tools;
    const amounts = amountsIn(text), { cash, withdrawn, direction } = cashMove(text);
    if (/(?<!\p{L})privat/iu.test(text)) return this.#say({ text: 'Geld zwischen deinem geschäftlichen und deinem privaten Konto ist keine Umbuchung, sondern privat. Sag mir dazu den Namen, der am Umsatz steht, etwa: Buch alle Zahlungen an das Kino als privat.' });
    if (withdrawn && !cash) return this.#say({ text: 'Hast du das Geld in deine Kasse gelegt? Dann sag es mir bitte mit dem Betrag, etwa: Ich habe 200 € abgehoben und in die Kasse gelegt. Hast du es für dich behalten, ist es privat.' });
    if (cash && amounts.length !== 1) return this.#say({ text: 'Um welchen Betrag geht es? Sag es mir bitte so: Ich habe 200 € abgehoben und in die Kasse gelegt.' });
    const { ok, stopped, text: why } = await workbench.begin({ job: 'readTransactions' });
    if (!ok || stopped) return this.#say({ text: why, ...(ok ? {} : { state: 'failed' as const }) });
    const found = workbench.transits(amounts, meant(text), cash ? { ...(direction ? { direction } : {}) } : undefined);
    const line = (l: BankLine & { account: string }) => `${german(l.date)}, ${l.account}: ${euro(l.cents)}, ${l.name}`;
    const [only] = found;
    if (!only) return this.#say({ text: amounts.length > 0 ? `Ich finde keinen offenen Umsatz über ${euro(amounts[0]!)}. Fehlt er noch in Lexware, hol erst die neuesten Umsätze von der Bank.` : 'Ich finde keine offene Umbuchung zwischen deinen Konten. Weißt du von einer, sag mir bitte den Betrag.', page: 'transactions' });
    if (amounts.length > 0 && found.length > 1) return this.#say({ text: 'Welchen Umsatz meinst du? Sag es mir bitte noch einmal mit dem Tag, etwa: am 14.12.', items: cut(found.map((f) => line(f.lines[0]!))) });
    if (only.no) return this.#say({ text: only.no, page: 'transactions' });
    const now = found.slice(0, atOnce), transfers = now.map((f) => f.ids), [from, to] = only.lines as [Transaction, Transaction?];
    if (now.length > 1) {
      return this.#ask({
        text: `Soll ich diese ${now.length} Umbuchungen buchen? Beide Seiten bekommen die Kategorie Geldtransit. Einnahmen oder Ausgaben sind das nicht.${found.length > now.length ? ' Weitere kommen danach.' : ''}`,
        items: now.map(({ lines: [a, b] }) => `${german(a!.date)}: ${euro(Math.abs(a!.cents))} von „${a!.account}“ auf „${b?.account ?? ''}“`), yes: `Alle ${now.length} buchen`,
      }, { kind: 'transit', transfers, enter: false });
    }
    const sum = euro(Math.abs(from.cents));
    if (cash) {
      const there = await workbench.cashSide(from.id), out = from.cents < 0;
      return this.#ask({
        text: `Soll ich ${sum} als Umbuchung ${out ? 'von der Bank in die Kasse' : 'aus der Kasse auf die Bank'} buchen? ${there ? `In der Kasse steht sie am ${german(there)} schon, also buche ich nur die Bank.` : `Ich trage sie am ${german(from.date)} auch ins Kassenbuch ein.`}`,
        items: [line(from)], yes: 'Umbuchung buchen',
      }, { kind: 'transit', transfers, enter: !there });
    }
    this.#ask({
      text: to ? `Soll ich die Umbuchung über ${sum} von „${from.account}“ auf „${to.account}“ buchen? ${only.ids.length === 2 ? 'Beide Seiten bekommen' : 'Eine Seite ist schon zugeordnet, die andere bekommt'} die Kategorie Geldtransit. Einnahme oder Ausgabe ist das nicht.`
        : `Soll ich ${sum} als Umbuchung buchen? Die andere Seite finde ich auf keinem deiner Konten in Lexware. Leg das zweite Konto dort am besten auch an, sonst bleibt der Betrag auf dem Konto Geldtransit stehen. War es dein privates Konto, sag Nein, denn dann ist es privat.`,
      items: only.lines.map(line), yes: 'Umbuchung buchen',
    }, { kind: 'transit', transfers, enter: false });
  }

  /** Vergleicht je Konto, was in den Büchern steht, mit dem Auszug. Den Stand auf dem Auszug kennt nur der Nutzer. */
  async #balance(text: string): Promise<void> {
    const { workbench, today } = this.#tools, now = today().slice(0, 7);
    const asked = `${this.#aboutBalance} ${text}`.trim(), actual = balanceIn(text);
    this.#aboutBalance = '';
    // Beträge wie „3.412,50“ sind kein Tag.
    const month = periodIn(asked.replace(/[\d.]+,\d\d/g, ' '), today())?.to ?? (/(?<!\p{L})(?:heute|jetzt|gerade|aktuell\p{L}*|momentan)(?!\p{L})/iu.test(asked) ? now : shiftMonth(now, -1));
    if (month > now) return this.#say({ text: 'Dieser Monat kommt erst noch. Welchen meinst du?' });
    const day = month === now ? today() : shiftDay(`${shiftMonth(month, 1)}-01`, -1);
    const all = await workbench.balances(month);
    const meantIn = (words: string) => {
      const banks = all.filter(({ balance: b }) => !b.cash), named = banks.filter(({ balance: b }) => plain(words).includes(plain(b.account)));
      return [...(named.length > 0 ? named : /(?<!\p{L})(?:konto|konten|bank)/iu.test(words) ? banks : []), ...(/kasse/i.test(words) ? all.filter(({ balance: b }) => b.cash) : [])];
    };
    // Was er zuletzt sagt, geht vor: „Kasse 21 €“ nach der Frage nach beidem meint nur die Kasse.
    const chosen = [meantIn(text), meantIn(asked), all].find((found) => found.length > 0) ?? [];
    if (chosen.length === 0) return this.#say({ text: 'In Lexware finde ich weder ein Bankkonto mit Umsätzen noch eine Kasse.' });
    if (actual !== undefined && chosen.length > 1) {
      this.#aboutBalance = asked.replace(/[-−–]?\s?[\d.]+(?:,\d\d)?\s*(?:€|euro)|[-−–]?\s?[\d.]+,\d\d/giu, ' ');
      return this.#say({ text: 'Zu welchem Konto gehört der Betrag? Nenn mir bitte beides zusammen.', items: chosen.map(({ balance }) => balance.account) });
    }
    const results = chosen.map(({ balance, lines }) => ({ balance, ...compareBalance(balance, lines, day, actual) }));
    const [only] = results;
    if (actual !== undefined && only) {
      const where = only.balance.cash ? 'in der Kasse' : `auf ${only.balance.account}`, open = only.openCount > 0 ? ` ${oneOrMany(only.openCount, 'Ein Umsatz ist', 'Umsätze sind')} nur noch nicht zugeordnet.` : '';
      if (only.gapCents === 0) return this.#say({ text: `Stimmt genau: Am ${german(day)} müssen ${euro(actual)} ${where} sein.${open}`, page: 'transactions' });
      return this.#say({ text: `Das passt nicht: Nach Lexware müssten am ${german(day)} ${euro(only.expectedCents)} ${where} sein, du nennst ${euro(actual)}. Das sind ${euro(Math.abs(only.gapCents!))} ${only.gapCents! > 0 ? 'mehr' : 'weniger'}.`, items: only.clues, page: 'transactions' });
    }
    this.#aboutBalance = asked;
    this.#say({
      text: `Das müsste am ${german(day)} da sein. Vergleich es bitte mit ${results.every((r) => r.balance.cash) ? 'dem Geld in deiner Kasse' : 'deinem Kontoauszug'} und sag mir den Betrag, wenn er abweicht. Dann suche ich den Grund.`,
      items: results.map((r) => `${r.balance.account}: ${euro(r.expectedCents)}${r.openCount > 0 ? `. Davon stehen ${euro(r.balance.bookedCents)} in den Büchern, ${oneOrMany(r.openCount, 'ein Umsatz', 'Umsätze')} über zusammen ${euro(r.openCents)} ${r.openCount === 1 ? 'ist' : 'sind'} noch nicht zugeordnet` : ''}`),
      page: 'transactions',
    });
  }

  /** Abschlag oder Schlussrechnung. Beides hängt möglichst am Angebot, denn nur dann zieht Lexware am Ende alles richtig ab. */
  async #projectInvoice(command: 'downPayment' | 'closingInvoice', text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools, closing = command === 'closingInvoice', wish = downPaymentIn(text);
    if (!closing && wish.cents === undefined && wish.percent === undefined) return this.#say({ text: 'Wie hoch soll der Abschlag sein? Sag es mir bitte noch einmal mit dem Kunden und einem Betrag in Euro, oder mit einem Prozentsatz vom Angebot.' });
    await workbench.freshen();
    const all = !closing && wish.free ? [] : await workbench.projects(command, (customer) => !name || sameCustomer({ customer }, name));
    const numbered = all.filter((p) => p.number && plain(text).includes(plain(p.number))), found = numbered.length > 0 ? numbered : all;
    const line = (p: Project) => `${p.customer}: ${p.type === 'quotation' ? 'Angebot' : 'Auftrag'} ${p.number} über ${euro(p.grossCents)}`;
    if (found.length > 1) return this.#say({ text: `Um welches Angebot oder welchen Auftrag geht es? Nenn mir bitte die Nummer${closing ? '' : ' und noch einmal den Betrag'}.`, items: cut(found.map(line)) });
    const [project] = found;
    if (closing) {
      if (!project) return this.#say({ text: `Ich finde kein Angebot${name ? ` für „${name}“` : ''}, zu dem es schon einen Abschlag gibt. Ohne Abschlag brauchst du nur eine gewöhnliche Rechnung.` });
      const plan = await workbench.planClosing(project);
      return this.#ask({
        text: `Soll ich die Schlussrechnung zum ${line(project).replace(/^.*?: /, '')} an ${project.customer} entwerfen? Nach Abzug bleiben ${euro(plan.claimCents)} zu zahlen.`,
        items: cut([...plan.lines, ...plan.deducted.map((d) => `Abzug, Abschlagsrechnung ${d.number}: ${euro(-d.grossCents)}`)]), yes: 'Schlussrechnung entwerfen',
      }, { kind: 'projectInvoice', plan });
    }
    if (!project && !name) return this.#say({ text: 'An wen soll der Abschlag gehen? Sag es mir bitte noch einmal mit dem Kunden und dem Betrag.' });
    if (!project && wish.cents === undefined) return this.#say({ text: `Zu „${name}“ finde ich kein offenes Angebot, von dem ich ${String(wish.percent).replace('.', ',')} % nehmen könnte. Nenn mir bitte einen Betrag in Euro.` });
    const plan = await workbench.planDownPayment(wish, project ? { project } : { customer: name! }), { totals, tax, contact, earlierCents } = plan;
    this.#ask({
      text: `Soll ich ${contact.name} eine Abschlagsrechnung über ${euro(totals.grossCents)} entwerfen? ${project ? `Sie hängt am ${line(project).replace(/^.*?: /, '')}${project.type === 'quotation' ? ', das danach als angenommen gilt' : ''}.` : 'Ein offenes Angebot dazu habe ich nicht verwendet.'}`,
      items: [...(tax.type === 'vatfree' ? ['Ohne Umsatzsteuer'] : [`Netto ${euro(totals.netCents)}, dazu ${tax.percent} % Umsatzsteuer: ${euro(totals.taxCents)}`]), ...(earlierCents > 0 ? [`Bisherige Abschläge dazu: ${euro(earlierCents)}`] : [])], yes: 'Abschlag entwerfen',
    }, { kind: 'projectInvoice', plan });
  }

  /** Ob eine E-Rechnung fehlerhaft ist, entscheidet die Prüfung in Lexware, nicht Belegritter. */
  async #complain(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const amounts = amountsIn(text), all = workbench.receiptsLike((e) => ['purchaseinvoice', 'purchasecreditnote'].includes(e.type) && e.status !== 'voided');
    const numbered = all.filter((e) => (e.number ?? '').length >= 3 && /\d/.test(e.number!) && containsName(text, e.number!));
    if (numbered.length === 0 && !name && amounts.length === 0) return this.#say({ text: 'Welche Rechnung soll ich reklamieren? Nenn mir bitte den Lieferanten, die Belegnummer oder den Betrag.' });
    const ids = new Set(workbench.receiptsLike((e, alsoCalled) => !name || plain(`${e.name} ${alsoCalled}`).includes(plain(name))).map((e) => e.id));
    const found = numbered.length > 0 ? numbered : all.filter((e) => ids.has(e.id) && (amounts.length === 0 || amounts.includes(e.grossCents)));
    const [only] = found, show = (e: Entry) => ({ show: [{ kind: 'document' as const, id: e.id, label: documentLabel(e) }] });
    if (!only) return this.#say({ text: `Ich finde keinen Beleg${name ? ` von „${name}“` : ''}, der dazu passt.`, page: 'receipts' });
    if (found.length > 1) return this.#say({ text: 'Welche Rechnung meinst du? Sag es mir bitte noch einmal mit der Belegnummer.', items: cut(found.map((e) => documentLabel(e))) });
    const seen = await workbench.previewComplaint({ voucherId: only.id, supplier: only.name, number: only.number ?? 'ohne Nummer' });
    if (!seen) return this.#say({ text: 'An diesem Beleg meldet Lexware keine fehlerhafte E-Rechnung, deshalb gibt es dort nichts zu reklamieren. Stimmen Preise oder Leistungen nicht, schreib dem Lieferanten bitte selbst.', ...show(only) });
    const { complaint, before } = seen, mail = [`Betreff: ${complaint.subject}`, `Text: ${complaint.text}`, `Anhang: ${complaint.attachments.join(', ')}`];
    if (complaint.to.length === 0) return this.#say({ text: `Die E-Rechnung ist fehlerhaft, aber bei ${only.name} steht in Lexware keine E-Mail-Adresse. Sag sie mir, etwa so: Die E-Mail-Adresse von ${only.name} ist name@example.com. Danach reklamiere ich noch einmal. Oder schick sie selbst, das hier ist der Text von Lexware:`, items: mail.slice(0, 2), ...show(only) });
    this.#ask({
      text: `Lexware hält diese E-Rechnung für fehlerhaft. Soll ich ${only.name} jetzt per E-Mail um eine korrigierte bitten?${before ? ` ${before}` : ''}`,
      items: [`An: ${complaint.to.join(', ')}`, ...mail], ...show(only), yes: 'Reklamation verschicken',
    }, { kind: 'complaint', complaint });
  }

  /** Eine Serie entsteht aus einer Rechnung, die es schon gibt. So stehen Kunde, Text und Steuer fest. */
  async #series(text: string, name?: string): Promise<void> {
    const wish = seriesIn(text, this.#tools.today());
    if (typeof wish === 'string') return this.#say({ text: wish });
    const only = await this.#findSales(text, name, { types: ['invoice'], what: 'keine fertige Rechnung, die ich wiederholen könnte,', skip: ['voided', 'draft'], which: 'Welche Rechnung soll sich wiederholen?' });
    if (!only) return;
    const plan = await this.#tools.workbench.planSeries(only.id, wish), { interval, first, last, customer, grossCents, number, lines, service } = plan;
    this.#ask({
      text: `Soll ich ${customer} diese Rechnung künftig ${rhythm(interval)} stellen, jedes Mal über ${euro(grossCents)}, zuerst am ${german(first)}${last ? ` und bis zum ${german(last)}` : ''}? Lexware legt dann jedes Mal einen Entwurf an, verschickt wird keiner von allein.`,
      items: cut([...lines, `Vorlage ist die Rechnung ${number}.`, ...(service ? [service === 'period' ? 'Der Leistungszeitraum beginnt jedes Mal am Tag der Rechnung.' : 'Als Leistungsdatum gilt jedes Mal der Tag der Rechnung.'] : [])]), show: [{ kind: 'document', id: only.id, label: documentLabel(only) }], yes: 'Serie anlegen',
    }, { kind: 'series', plan });
  }

  /** Privates Geld in der Kasse braucht nur einen Betrag. Alles andere braucht einen Beleg, denn an ihm hängen Kategorie und Steuer. */
  async #cash(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools, today = this.#tools.today(), wish = cashIn(text) ?? 'paid', amounts = amountsIn(text), when = daysIn(text, today);
    const day = when && when.from === when.to ? when.from : undefined;
    if (day && day > today) return this.#say({ text: 'Der Tag liegt in der Zukunft. Sag es mir bitte noch einmal, wenn das Geld geflossen ist.' });
    let found: Entry | undefined;
    if (wish === 'paid') {
      await workbench.freshen();
      const open = workbench.receiptsLike((e) => ['purchaseinvoice', 'invoice', 'salesinvoice'].includes(e.type) && unpaid.includes(e.status) && (e.openCents ?? 0) > 0);
      const numbered = open.filter((e) => (e.number ?? '').length >= 3 && /\d/.test(e.number!) && containsName(text, e.number!));
      if (numbered.length === 0 && !name && amounts.length === 0) return this.#say({ text: 'Welcher Beleg wurde bar bezahlt? Nenn mir bitte den Namen, die Belegnummer oder den Betrag.' });
      const ids = new Set(workbench.receiptsLike((e, alsoCalled) => !name || plain(`${e.name} ${alsoCalled}`).includes(plain(name))).map((e) => e.id));
      const fits = numbered.length > 0 ? numbered : open.filter((e) => ids.has(e.id) && (amounts.length === 0 || amounts.includes(e.openCents!)));
      [found] = fits;
      if (!found) return this.#say({ text: `Ich finde keinen gebuchten und noch offenen Beleg${name ? ` von „${name}“` : ''}, der dazu passt. Ist er noch neu, buch ihn zuerst. Ging es um dein eigenes Geld, sag etwa: Ich habe 50 € privat in die Kasse gelegt.`, page: 'receipts' });
      if (fits.length > 1) return this.#say({ text: 'Welchen Beleg meinst du? Sag es mir bitte noch einmal mit der Belegnummer oder dem Betrag.', items: cut(fits.map(openLine)) });
      if (amounts.length > 0 && !amounts.includes(found.openCents!)) return this.#say({ text: `Bei diesem Beleg sind ${euro(found.openCents!)} offen, du nennst ${euro(amounts[0]!)}. Einen Teil trägst du bitte selbst in Lexware ein.`, items: [openLine(found)] });
    } else if (amounts.length !== 1 || amounts[0] === 0) return this.#say({ text: `Um welchen Betrag geht es? Sag es mir bitte so: ${wish === 'in' ? 'Ich habe 50 € privat in die Kasse gelegt.' : 'Ich habe 50 € privat aus der Kasse genommen.'}` });
    const out = found ? found.type === 'purchaseinvoice' : wish === 'out', cents = (found?.openCents ?? amounts[0]!) * (out ? -1 : 1);
    // Ohne Angabe zahlt man einen Einkauf an dem Tag, der auf dem Beleg steht.
    const date = day ?? (found && out && found.date && found.date <= today ? found.date : today);
    const { balance, entries } = await workbench.cashBook();
    if (balance + cents < 0) return this.#say({ text: `In der Kasse sind laut Lexware nur ${euro(balance)}, das reicht nicht. Fehlt dort noch Geld, das du hineingelegt hast, sag mir zuerst das.` });
    const twins = entries.filter((e) => e.date === date && e.cents === cents), bank = found ? workbench.paymentsFor(found.id) : [];
    const label = found ? openLine(found) : `${euro(Math.abs(cents))} privat ${out ? 'aus der Kasse genommen' : 'in die Kasse gelegt'}`;
    this.#ask({
      text: `Soll ich das am ${german(date)} ins Kassenbuch eintragen? In der Kasse sind danach ${euro(balance + cents)}.${found ? ' Der Beleg gilt damit als bezahlt.' : ''}`,
      items: [label, ...twins.map((e) => `Achtung, an dem Tag stehen schon ${euro(e.cents)} im Kassenbuch: ${[e.name, e.purpose].filter(Boolean).join(', ')}`), ...bank.map((t) => `Achtung, dazu passt ein Umsatz auf dem Geschäftskonto: ${describeLine(t)}`)],
      ...(found ? { show: [{ kind: 'document' as const, id: found.id, label: documentLabel(found) }] } : {}), yes: 'Ins Kassenbuch eintragen',
    }, { kind: 'cash', label, entry: { date, cents, for: found ? { voucherId: found.id } : { category: out ? privateCash.out : privateCash.in, note: out ? 'Privat entnommen' : 'Privat eingelegt' } } });
  }

  async #paidPrivately(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const amounts = amountsIn(text);
    const open = workbench.receiptsLike((e) => e.type === 'purchaseinvoice' && unpaid.includes(e.status) && (e.openCents ?? 0) > 0);
    const numbered = open.filter((e) => (e.number ?? '').length >= 3 && /\d/.test(e.number!) && containsName(text, e.number!));
    if (numbered.length === 0 && !name && amounts.length === 0) return this.#say({ text: 'Welchen Beleg hast du privat bezahlt? Nenn mir bitte den Lieferanten, die Belegnummer oder den Betrag.' });
    const ids = new Set(workbench.receiptsLike((e, alsoCalled) => !name || plain(`${e.name} ${alsoCalled}`).includes(plain(name))).map((e) => e.id));
    const found = numbered.length > 0 ? numbered : open.filter((e) => ids.has(e.id) && (amounts.length === 0 || amounts.includes(e.grossCents)));
    const line = openLine, [only] = found;
    if (!only) return this.#say({ text: `Ich finde keinen gebuchten und noch offenen Beleg${name ? ` von „${name}“` : ''}, der dazu passt. Ist er noch neu, buch ihn zuerst.`, page: 'receipts' });
    if (found.length > 1) return this.#say({ text: 'Welchen Beleg meinst du? Sag es mir bitte noch einmal mit der Belegnummer oder dem Betrag.', items: cut(found.map(line)) });
    const date = only.date ?? this.#tools.today(), bank = workbench.paymentsFor(only.id);
    this.#ask({
      text: `Soll ich diesen Beleg als privat bezahlt erfassen, am ${german(date)}? Er gilt danach als bezahlt, und auf dem Geschäftskonto suche ich keine Zahlung mehr dazu.`,
      items: [line(only), ...bank.map((t) => `Achtung, dazu passt ein Umsatz auf dem Geschäftskonto: ${describeLine(t)}`)], show: [{ kind: 'document', id: only.id, label: documentLabel(only) }], yes: 'Als privat bezahlt erfassen',
    }, { kind: 'paidPrivately', voucher: { id: only.id, label: line(only), cents: only.openCents!, date } });
  }

  /** Fragt nach, bis der Eigenbeleg vollständig ist. */
  async #trip(text: string): Promise<void> {
    const no = notThisTrip(text), before = this.#aboutTrip;
    this.#aboutTrip = undefined;
    if (no) return this.#say({ text: no });
    const facts = addFacts(before?.facts ?? {}, text, this.#tools.today(), before?.asked), asked = missingIn(facts);
    this.#aboutTrip = { facts, ...(asked ? { asked } : {}) };
    if (asked) return this.#say({ text: askFor[asked] });
    // Kapitalgesellschaften machen immer eine Bilanz. Dort bucht Lexware die Einlage selbst.
    const balance = /(?<!\p{L})(?:gmbh|ug|ag|se|eg)(?!\p{L})/iu.test(this.#tools.workbench.companyName);
    await this.#offerTrip({ km: facts.km!, date: facts.date!, route: facts.route!, hours: facts.hours!, why: facts.why!, deposit: facts.deposit ?? !balance });
  }

  async #offerTrip(trip: Trip): Promise<void> {
    const plan = await this.#tools.workbench.planTrip(trip), cents = euro(tripCents(trip));
    this.#ask({
      text: plan.begun ? `Von dieser Fahrt steht schon ein Teil in Lexware. Soll ich den Rest nachholen?` : `Soll ich diese Fahrt mit ${cents} buchen? Ich schreibe den Eigenbeleg und trage alles als privat bezahlt ein.`,
      items: [
        `${german(trip.date)}${trip.hours ? `, ${trip.hours}` : ''}: ${trip.route}`, `Anlass: ${trip.why}`, `${trip.km} km zu je 0,30 €, macht ${cents}`,
        ...(trip.deposit ? ['Dazu buche ich denselben Betrag als Privateinlage, das erwartet das Finanzamt bei der Einnahmenüberschussrechnung. Machst du eine Bilanz, sag „ohne Einlage“.'] : []),
        ...plan.others.map((o) => `An dem Tag schon gebucht: ${o}`),
      ],
      yes: plan.begun ? 'Rest nachholen' : 'Fahrt buchen',
    }, { kind: 'trip', plan });
  }

  async #payout(): Promise<void> {
    const { workbench } = this.#tools, said = this.#aboutPayout;
    const short = said.filter((s) => s.length <= longestSentence).join(' '), provider = providerIn(said.join(' ')), from = provider ? ` von ${provider}` : '';
    const { ok, stopped, text: why } = await workbench.begin({ job: 'readTransactions' });
    if (!ok || stopped) return this.#say({ text: why, ...(ok ? {} : { state: 'failed' as const }) });
    // Der Tag kann auch zu einer Rechnung gehören. Dann passt er zu keiner Auszahlung.
    const onDay = workbench.planPayout(said, meant(short)), found = 'no' in onDay && dayIn(short) ? workbench.planPayout(said, () => true) : onDay;
    if ('no' in found) return this.#say({ text: found.no, page: 'transactions' });
    if ('choose' in found) return this.#say({ text: 'Welche Auszahlung meinst du? Nenn mir bitte den Betrag oder den Tag, etwa: am 14.12.', items: cut(found.choose.map(describeLine)) });
    const voucher = (e: Entry) => `${e.number ?? 'ohne Nummer'}, ${e.name}: ${isIncome(e.type) === isCredit(e.type) ? '-' : ''}${euro(e.openCents!)}`;
    if ('open' in found) return this.#say({ text: `Welche Rechnungen in der Auszahlung${from} über ${euro(found.payout.cents)} stecken, steht nicht auf dem Konto. Öffne bei ${provider ?? 'deinem Anbieter'} die Abrechnung dazu, kopier sie und füg sie hier ein. Oder nenn mir die Rechnungsnummern. Diese Rechnungen sind offen:`, items: cut(found.open.map(voucher)) });
    const { plan } = found, { payout, entries, feeCents } = plan, tax = feeTaxIn(said);
    const items = [describeLine(payout), ...entries.map(voucher)];
    if (feeCents > 0 && !tax) return this.#say({
      text: `Zwischen den Belegen und der Auszahlung fehlen ${euro(feeCents)}, das ist wohl die Gebühr${from}. Sieh bitte auf die Gebührenrechnung. Steht darauf deutsche Umsatzsteuer und bekommst du Vorsteuer zurück, antworte „mit Steuer“, sonst „ohne Steuer“. Steht dort „Reverse Charge“ oder „Steuerschuldnerschaft des Leistungsempfängers“, erfass die Gebührenrechnung zuerst als Beleg und nenn mir dann ihre Nummer.`, items,
    });
    this.#ask({
      text: `Soll ich die Auszahlung${from} über ${euro(payout.cents)} ${entries.length === 1 ? 'diesem Beleg' : `diesen ${entries.length} Belegen`} zuordnen? ${entries.length === 1 ? 'Er gilt' : 'Sie gelten'} danach als bezahlt.${feeCents > 0 ? ` Der Rest von ${euro(feeCents)} wird als Gebühr ${tax === 'with' ? 'mit' : 'ohne'} Steuer gebucht.` : ''}`,
      items, yes: 'Auszahlung zuordnen',
    }, { kind: 'payout', plan, tax: tax ?? 'without' });
  }

  async #settleReturn(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools;
    const { ok, stopped, text: why } = await workbench.begin({ job: 'readTransactions' });
    if (!ok || stopped) return this.#say({ text: why, ...(ok ? {} : { state: 'failed' as const }) });
    const found = await workbench.planReturn(text, amountsIn(text), meant(text, name));
    if ('no' in found) return this.#say({ text: found.no, page: 'transactions' });
    if ('choose' in found) return this.#say({ text: 'Das passt auf mehrere Zahlungen. Nenn mir bitte den Betrag oder den Tag, etwa: am 14.12.', items: cut(found.choose.map(describeLine)) });
    const { plan: { first, back, voucher, feeCents, twice }, was, onlyBack } = found;
    const over = voucher ? Math.abs(first.cents) - voucher.openCents! : 0;
    const passing = 'Durchlaufende Posten. Dort heben sie sich auf und zählen weder als Einnahme noch als Ausgabe.';
    const steps = [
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

  /** Führt ein Angebot, einen Auftrag oder eine Rechnung weiter. Was daraus wird, liest der Code aus dem Satz. */
  async #carryForward(text: string, target: Target, name?: string): Promise<void> {
    const { workbench } = this.#tools, { from } = carryIn(text);
    // Am Lieferschein stehen keine Preise. Sie stehen an dem Beleg, aus dem er entstand.
    if (from === 'deliverynote') return this.#say({ text: 'Auf einem Lieferschein stehen keine Preise. Sag mir bitte, aus welchem Angebot oder Auftrag die Rechnung werden soll.' });
    await workbench.freshen();
    const all = workbench.sources(target), numbered = all.filter((q) => q.number && containsName(text, q.number)), fits = from ? all.filter((q) => q.type === from) : all;
    const found = openFirst(numbered.length > 0 ? numbered : name ? fits.filter((q) => sameCustomer({ customer: q.name }, name)) : fits), [only] = found;
    if (!only) {
      const where = { invoice: 'kein offenes Angebot und keinen offenen Auftrag', orderconfirmation: 'kein offenes Angebot', deliverynote: 'weder ein Angebot noch einen Auftrag oder eine Rechnung' }[target];
      return this.#say({ text: `${name ? `Zu „${name}“ finde` : 'Ich finde'} ${name ? 'ich ' : ''}${where}. Ein Entwurf zählt noch nicht. Den stelle ich dir fertig, sag zum Beispiel: Stell das Angebot${name ? ` an ${name}` : ''} fertig.` });
    }
    if (found.length > 1) return this.#say({ text: `${found.every((q) => q.type === 'quotation') ? 'Welches Angebot' : 'Welchen Beleg'} meinst du? Nenn mir bitte die Nummer.`, items: cut(found.map((q) => `${q.name}: ${saleNames[q.type as Origin].the.replace(/^\S+ /, '')}${q.number ? ` ${q.number}` : ''}, ${euro(q.grossCents)}`)) });
    await this.#offerCarry(only, target);
  }

  async #offerCarry(only: Entry, target: Target, lead = ''): Promise<void> {
    const source = { id: only.id, type: only.type as Origin }, { number, customer, grossCents, lines } = await this.#tools.workbench.viewSource(source, target), begin = lead ? `${lead}Soll ich daraus` : `Soll ich ${saleNames[source.type].from} ${number} an ${customer}`, accepts = source.type === 'quotation' ? ' Das Angebot gilt danach in Lexware als angenommen.' : '';
    const ask = {
      invoice: { text: `${begin} eine Rechnung über ${euro(grossCents)} machen? Sie ist danach erst ein Entwurf.${accepts}`, yes: 'Rechnung entwerfen' },
      orderconfirmation: { text: `${begin} eine Auftragsbestätigung über ${euro(grossCents)} machen? Sie ist danach gleich fertig, verschickt wird sie noch nicht.${accepts}`, yes: 'Auftrag bestätigen' },
      deliverynote: { text: `${begin} einen Lieferschein machen? Er ist danach gleich fertig, verschickt wird er noch nicht. Als Lieferdatum steht der heutige Tag darin.${accepts}`, yes: 'Lieferschein schreiben' },
    }[target];
    this.#ask({ ...ask, items: cut(lines), show: [{ kind: 'document', id: only.id, label: documentLabel(only) }] }, { kind: 'carryForward', source, target, grossCents, customer });
  }

  /** Sucht unter den eigenen Belegen den einen, den der Nutzer meint. Ist es keiner oder sind es mehrere, sagt er das und gibt nichts zurück. */
  async #findSales(text: string, name: string | undefined, { types, what, skip, which, draftsFirst = false }: { types: string[]; what: string; skip: string[]; which: string; draftsFirst?: boolean }): Promise<Entry | undefined> {
    const { workbench } = this.#tools;
    await workbench.freshen();
    const { number, newest } = lookIn(text);
    const all = workbench.documentsLike((e) => types.includes(e.type) && !skip.includes(e.status));
    const fits = number ? all.filter((e) => !!e.number && containsName(e.number, number)) : name ? all.filter((e) => sameCustomer({ customer: e.name }, name)) : all;
    const drafts = fits.filter((e) => e.status === 'draft');
    const found = draftsFirst && drafts.length > 0 && !number ? drafts : fits;
    if (found.length === 1 || (found.length > 1 && newest)) return found[0];
    this.#say(found.length === 0 ? { text: `Dazu finde ich ${what}${number ? ` mit der Nummer ${number}` : name ? ` an „${name}“` : ''}. Nenn mir bitte den Kunden oder die Nummer.` } : { text: `${which} Nenn mir bitte die Nummer.`, items: cut(found.map((e) => documentLabel(e))) });
    return undefined;
  }

  async #cancelInvoice(text: string, name?: string): Promise<void> {
    const only = await this.#findSales(text, name, { types: ['invoice'], what: 'keine Rechnung', skip: ['voided'], which: 'Welche Rechnung soll ich stornieren?' });
    if (!only) return;
    const { invoice, no } = await this.#tools.workbench.viewInvoice(only.id), show: Viewable[] = [{ kind: 'document', id: only.id, label: documentLabel(only) }];
    if (no) return this.#say({ text: `Die Rechnung ${invoice.number} an ${invoice.customer} kann ich nicht stornieren. ${no}`, show });
    const reason = cancelReason(text);
    this.#ask({
      text: `Soll ich die Rechnung ${invoice.number} an ${invoice.customer} über ${euro(invoice.grossCents)} stornieren? Das lässt sich nicht zurücknehmen: Die Nummer bleibt vergeben, und Lexware schreibt die Buchungen fest. Danach kann ich sie dir als Entwurf neu anlegen.`,
      items: [...cut(invoice.lines), reason ? `Grund: ${reason}` : 'Grund: keiner angegeben. Soll einer in Lexware stehen, sag es noch einmal mit „weil …“.'], show, yes: 'Endgültig stornieren',
    }, { kind: 'cancel', invoice, reason });
  }

  async #creditInvoice(text: string, name?: string): Promise<void> {
    const amounts = amountsIn(text);
    if (amounts.length > 1) return this.#say({ text: 'Du nennst mehrere Beträge. Wie viel soll ich gutschreiben?' });
    const only = await this.#findSales(text, name, { types: ['invoice'], what: 'keine Rechnung', skip: ['voided', 'draft'], which: 'Zu welcher Rechnung gehört die Gutschrift?' });
    if (!only) return;
    const { invoice, no } = await this.#tools.workbench.viewInvoice(only.id, amounts[0] ?? 'whole'), show: Viewable[] = [{ kind: 'document', id: only.id, label: documentLabel(only) }];
    if (no) return this.#say({ text: `Zur Rechnung ${invoice.number} an ${invoice.customer} lege ich das nicht an. ${no}`, show });
    const grossCents = amounts[0] ?? invoice.grossCents;
    this.#ask({
      text: `Soll ich ${invoice.customer} ${euro(grossCents)} von der Rechnung ${invoice.number} gutschreiben${grossCents === invoice.grossCents ? ', also den ganzen Betrag' : ''}? Ich lege die Gutschrift als Entwurf an.${invoice.openCents === 0 ? ' Die Rechnung ist schon bezahlt, das Geld musst du dem Kunden also zurückzahlen.' : ''}`,
      show, yes: 'Gutschrift entwerfen',
    }, { kind: 'followUp', invoice, follow: { kind: 'credit', grossCents } });
  }

  async #sendDocument(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools;
    if (/(?<!\p{L})(?:mahnung|\p{L}*erinnerung)/iu.test(text)) return this.#sendLetter(text, name);
    const only = await this.#findSales(text, name, {
      ...salesIn(text),
      // Wer etwas verschicken will, meint meist das, was noch nicht draußen ist.
      skip: ['voided', 'rejected'], which: 'Was davon soll ich verschicken?', draftsFirst: true,
    });
    if (!only) return;
    const kind = kindOf[only.type]!;
    await this.#offerMail({ id: only.id, kind }, thisSale[kind], { kind: 'document', id: only.id, label: documentLabel(only) });
  }

  async #changeDraft(text: string, name?: string): Promise<void> {
    const quote = /angebot/i.test(text), invoice = /rechnung/i.test(text), types = quote && !invoice ? ['quotation'] : invoice && !quote ? ['invoice'] : ['invoice', 'quotation'];
    const only = await this.#findSales(text, name, { types, what: 'keinen Entwurf', skip: finishedStates, which: 'Welchen Entwurf soll ich ändern?' });
    if (!only) return;
    // Ziffern in Name und Belegnummer sind keine Mengen.
    const wish = [name, only.name, only.number, lookIn(text).number].reduce<string>((t, word) => (word ? t.replaceAll(word, ' ') : t), text);
    const kind = only.type === 'quotation' ? 'quotation' as const : 'invoice' as const, change = await this.#tools.workbench.planDraftChange({ id: only.id, kind, wish }), { customer, said, lines, beforeCents, grossCents } = change;
    this.#ask({
      text: `Soll ich den Entwurf ${kind === 'invoice' ? 'der Rechnung' : 'des Angebots'} an ${customer} so ändern? ${beforeCents === grossCents ? `Es bleibt bei ${euro(grossCents)}.` : `Aus ${euro(beforeCents)} werden ${euro(grossCents)}.`} Es bleibt ein Entwurf, verschickt wird nichts.`,
      items: [`Das ändert sich: ${said.join('; ')}`, ...cut(lines)], show: [{ kind: 'document', id: only.id, label: documentLabel(only) }], yes: 'Entwurf ändern',
    }, { kind: 'changeDraft', change });
  }

  async #finishDraft(text: string, name?: string): Promise<void> {
    const { workbench } = this.#tools, { types } = salesIn(text);
    // „Stell den Entwurf fertig“ nennt keine Art, dann kommen alle in Frage.
    const only = await this.#findSales(text, name, { types: /rechnung|angebot|lieferschein|auftragsbestätigung|gutschrift/i.test(text) ? types : Object.keys(kindOf), what: 'keinen Entwurf', skip: finishedStates, which: 'Welchen Entwurf soll ich fertigstellen?' });
    if (only) this.#offerFinish(await workbench.viewDraft({ id: only.id, kind: kindOf[only.type]! }), []);
  }

  #offerFinish(draft: DraftView, despite: Lack[]): void {
    const { id, kind, customer, grossCents, lines } = draft;
    this.#ask({
      text: despite.length > 0 ? `${despite.map((l) => lackWords[l]).join(' ')} Soll ich ${thisSale[kind]} an ${customer} trotzdem fertigstellen?`
        : `Soll ich ${thisSale[kind]} an ${customer}${grossCents > 0 ? ` über ${euro(grossCents)}` : ''} fertigstellen? Danach ist es kein Entwurf mehr und lässt sich nicht mehr einfach ändern. Verschickt wird dabei nichts.`,
      items: cut(lines), show: [{ kind: 'document', id, label: `Entwurf für ${customer}` }], yes: despite.length > 0 ? 'Trotzdem fertigstellen' : 'Fertigstellen',
    }, { kind: 'finish', draft, despite });
  }

  /** Zeigt die E-Mail, wie Lexware sie verschicken würde, und fragt. */
  async #offerMail(order: MailOrder, what: string, view?: Viewable): Promise<void> {
    const { mail, before } = await this.#tools.workbench.previewMail(order), show = view ? { show: [view] } : {};
    if (mail.to.length === 0) return this.#say({ text: `Bei ${mail.customer} steht in Lexware keine E-Mail-Adresse. Sag sie mir, etwa so: Die E-Mail-Adresse von ${mail.customer} ist name@example.com. Danach sag noch einmal, dass ich ${what} verschicken soll.`, ...show });
    this.#ask({
      text: [`Soll ich ${what} an ${mail.customer}${mail.grossCents > 0 ? ` über ${euro(mail.grossCents)}` : ''} jetzt per E-Mail verschicken?`, mail.draft && 'Das ist noch ein Entwurf. Lexware schließt ihn mit dem Verschicken ab, danach lässt er sich nicht mehr einfach ändern.', before].filter(Boolean).join(' '),
      items: [`An: ${mail.to.join(', ')}`, `Betreff: ${mail.subject}`, `Text: ${mail.text}`, `Anhang: ${mail.attachments.join(', ')}`, ...(mail.customerLink ? ['Dazu ein Link, unter dem der Kunde den Beleg online sieht.'] : [])], ...show, yes: 'Jetzt verschicken',
    }, { kind: 'mail', mail });
  }

  async #rule(text: string): Promise<void> {
    const { draft, text: sentence, meaning, sameAs } = await this.#tools.workbench.draftRule(text);
    if (sameAs !== undefined) return this.#say({ text: `Diese Regel gibt es schon: ${meaning}`, page: 'rules' });
    this.#ask({ text: `So verstehe ich deine Regel: ${meaning}`, yes: 'Regel speichern' }, { kind: 'rule', text: sentence, draft, meaning });
  }

  async #fixRule(text: string, name?: string, category?: string): Promise<void> {
    const { workbench } = this.#tools;
    const found = workbench.bookRules(name, this.#explained);
    const [only] = found;
    if (!only) return this.#say({ text: name ? `Zu „${name}“ finde ich keine Regel, die etwas bucht.` : 'Welche Regel meinst du? Nenn mir bitte den Lieferanten.', page: 'rules' });
    if (found.length > 1) return this.#say({ text: 'Dazu gibt es mehrere Regeln. Ändere die richtige bitte bei den Regeln.', items: cut(found.map((r) => r.text)), page: 'rules' });
    const fix = await workbench.planRuleFix(only.id, text, name, category);
    const booked = fix.booked.length === 0 ? ['Gebucht habe ich danach noch nichts.'] : [`Danach gebucht: ${oneOrMany(fix.booked.length, 'eine Buchung', 'Buchungen')}`, ...cut(fix.booked)];
    if (!fix.fixed) return this.#say({ text: `Was ist an der Regel „${fix.text}“ falsch? Sag es mir bitte mit der richtigen Kategorie, etwa: Die Regel für ${name ?? 'Turmfunk'} war falsch, richtig ist Porto.`, items: booked, page: 'rules' });
    this.#ask({ text: `Soll ich die Regel „${fix.text}“ ändern in „${fix.fixed.text}“?${fix.booked.length > 0 ? ' Danach lege ich dir jede Buchung, die nicht mehr passt, als Rückfrage vor.' : ''}`, items: [fix.meaning!, ...booked], yes: 'Regel ändern' }, { kind: 'fixRule', fix });
  }

  #remember(note: string): void {
    if (!note) return this.#say({ text: 'Was soll ich mir merken? Sag es bitte in einem Satz.' });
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
  #recallWork(text: string): void {
    const { workbench, today } = this.#tools;
    const { from, to } = daysIn(text, today()) ?? { from: shiftDay(today(), -6), to: today() };
    const alone = /(?<!\p{L})(allein\p{L}*|selbst\p{L}*|eigenmächtig|automatisch|ohne (mich|zu fragen))(?!\p{L})/iu.test(text);
    const rows = workbench.log().filter((e) => { const day = dayOf(e.at); return day >= from && day <= to && (!alone || e.by !== 'user'); });
    const when = from === to ? `Am ${german(from)}` : `Vom ${german(from)} bis ${german(to)}`;
    const how = alone ? 'allein ' : '';
    if (rows.length === 0) return this.#say({ text: `${when} habe ich ${alone ? 'allein ' : ''}nichts geändert.`, page: 'log' });
    this.#say({ text: `${when} habe ich ${how}${oneOrMany(rows.length, 'eine Sache', 'Sachen')} gemacht:`, items: rows.map((e) => `${german(dayOf(e.at))}, ${e.subject}: ${e.change}${unfinished[e.outcome]}`), page: 'log' });
  }

  #explain(text: string, name?: string): void {
    const all = this.#tools.workbench.bookings();
    const numbered = all.filter((e) => { const number = / Nr\. ([^,]+)/.exec(e.subject)?.[1] ?? ''; return number.length >= 3 && /\d/.test(number) && containsName(text, number); });
    if (numbered.length === 0 && !name) return this.#say({ text: 'Welchen Beleg meinst du? Nenn mir bitte den Lieferanten oder die Belegnummer.', page: 'log' });
    const found = numbered.length > 0 ? numbered : bestNamed(all, name!);
    const [latest] = found;
    if (!latest) return this.#say({ text: `Zu „${name}“ steht keine Buchung in meinem Logbuch. Dann war es nicht ich, sondern du oder Lexware selbst.`, page: 'log' });
    this.#explained = latest.rules ?? [];
    const others = new Set(found.map((e) => e.subject)).size - 1;
    this.#say({
      text: { rule: 'Das habe ich nach deiner Regel gebucht:', match: 'Das habe ich allein zugeordnet, weil alles eindeutig passte:', user: 'Das hast du mir bestätigt:' }[latest.by],
      items: [
        `${latest.subject}: ${latest.change}, am ${german(dayOf(latest.at))}`,
        ...(latest.rules ?? []).map((rule) => `Deine Regel, wie sie damals galt: „${rule}“`), latest.reason,
        ...(others > 0 ? [`Das ist die neueste Buchung dazu. ${oneOrMany(others, 'Eine weitere steht', 'weitere stehen')} im Logbuch, nenn mir dafür die Belegnummer.`] : []),
      ], page: 'log',
    });
  }

  async #sales(text: string, wish?: SalesWish): Promise<void> {
    const { workbench } = this.#tools, preview = await (wish ? workbench.proposeSales(wish, text) : workbench.draftSales(text));
    this.#ask({ text: `Soll ich ${preview.kind === 'invoice' ? 'diese Rechnung' : 'dieses Angebot'} an ${preview.customer} entwerfen? Prüfen und ändern kannst du den Entwurf in Lexware, verschicken kann ich ihn danach für dich.`, sales: preview, yes: 'Entwurf anlegen' }, { kind: 'sales', text, preview, ...(wish ? { wish } : {}) });
  }

  async #carryOut(task: ChatTask): Promise<void> {
    const { workbench } = this.#tools;
    switch (task.kind) {
      case 'job': return this.#begin(task.order, `${announce[task.order.job as keyof typeof announce] ?? 'Ich fange an.'}`);
      case 'remind':
        await workbench.remind(task.plan.invoiceId, task.plan);
        return this.#say({ text: `${task.plan.title} an ${task.plan.customer}: liegt als Entwurf in Lexware. Soll ich das Schreiben verschicken, sag: Verschick die Mahnung zu ${task.plan.number}.`, page: 'log' });
      case 'split':
        await workbench.splitPrivate(task.transaction, task.partCents, task.shownCents);
        return this.#say({ text: `${euro(task.partCents)} sind als privat gebucht. Was vom Umsatz noch offen ist, siehst du bei den Umsätzen.`, page: 'transactions' });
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
      case 'together': {
        const { done, problem } = await workbench.bookTogether(task.transactions, accountFor[task.as]);
        const all = task.transactions.length;
        if (problem) return this.#say({ text: done === 0 ? problem : `Ich habe ${done} von ${all} gebucht und dann aufgehört. ${problem}`, state: 'failed', page: 'transactions' });
        return this.#say({ text: `${oneOrMany(all, 'Die Abbuchung ist', 'Abbuchungen sind')} als ${task.as === 'fees' ? 'Kontogebühren' : 'privat'} gebucht.`, page: 'transactions' });
      }
      case 'return':
        await workbench.bookReturn(task.order);
        return this.#say({ text: task.order.plan.back ? 'Zahlung und Rückzahlung sind gebucht.' : 'Die Zahlung ist gebucht. Sag mir Bescheid, wenn die Rückzahlung auf dem Konto steht.', page: 'transactions' });
      case 'complaint':
        await workbench.sendComplaint(task.complaint);
        return this.#say({ text: `Die Reklamation an ${task.complaint.supplier} ist verschickt. Kommt die neue Rechnung, lade sie bitte in Lexware selbst hoch. Dort ersetzt sie die alte.`, page: 'log' });
      case 'series': {
        const { plan, withoutEInvoice = false } = task, missing = await workbench.createSeries(plan, withoutEInvoice);
        if (missing) return this.#ask({ text: 'Lexware fehlen noch Angaben für eine E-Rechnung. Gespeichert ist noch nichts. Du kannst sie in Lexware ergänzen und es mir dann noch einmal sagen, oder ich lege die Serie jetzt ohne E-Rechnung an. Soll ich das?', items: missing, yes: 'Ohne E-Rechnung anlegen' }, { kind: 'series', plan, withoutEInvoice: true });
        return this.#say({ text: `Die Serie läuft. Am ${german(plan.first)} legt Lexware die erste Rechnung als Entwurf an. Verschickt wird keine von allein, sag dann: Verschick die Rechnung an ${plan.customer}. Beenden kannst du die Serie in Lexware bei den Belegen unter „Serienvorlagen“.`, page: 'log' });
      }
      case 'projectInvoice': {
        const { plan } = task;
        await workbench.createProjectInvoice(plan);
        return this.#say({ text: 'claimCents' in plan ? `Die Schlussrechnung liegt als Entwurf in Lexware. Schau dort noch auf das Lieferdatum, ich habe das heutige stehen lassen. Zum Verschicken sag: Verschick die Rechnung an ${plan.project.customer}.` : `Die Abschlagsrechnung liegt als Entwurf in Lexware. Zum Verschicken sag: Verschick die Abschlagsrechnung an ${plan.contact.name}.`, page: 'log' });
      }
      case 'cash': {
        await workbench.enterCash(task.entry);
        return this.#say({ text: `${task.label}: steht im Kassenbuch.`, page: 'log' });
      }
      case 'paidPrivately': {
        const { id, label, cents, date } = task.voucher;
        await workbench.payPrivately(id, cents, date);
        return this.#say({ text: `${label}: als privat bezahlt erfasst.`, page: 'log' });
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
        return this.#say({ text: `${oneOrMany(all, 'Die Umbuchung ist', 'Umbuchungen sind')} gebucht${task.enter ? ' und steht auch in der Kasse' : ''}.`, page: 'transactions' });
      }
      case 'question': {
        await workbench.answer(task.id, { answer: 'book', meal: task.meal }, task.category);
        const left = workbench.questions().length;
        return this.#say({ text: `Gebucht: ${task.label}, als ${task.as}. ${left === 0 ? 'Das war die letzte Rückfrage.' : left === 1 ? 'Eine Rückfrage ist noch offen.' : `${left} Rückfragen sind noch offen.`}`, page: 'log' });
      }
      case 'readAgain': {
        const { question } = await workbench.readAgain(task.id), row = workbench.questions().find((q) => q.id === question);
        if (!row) return this.#say({ text: 'Dieser Beleg ist inzwischen erledigt.' });
        if (row.proposal && !row.needsMeal) return this.#askToBook(row.id, {});
        return this.#say({ text: `Der Beleg von ${row.supplier} ist abgelesen. ${row.needsMeal ? 'Mir fehlen noch Anlass und Teilnehmer.' : 'Einen Vorschlag habe ich trotzdem nicht.'}`, items: [[row.number && `Nr. ${row.number}`, row.date && german(row.date), row.grossCents !== undefined && euro(row.grossCents)].filter(Boolean).join(', '), ...row.doubts].filter(Boolean), show: questionsToShow([row]), page: 'questions' });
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
        const { invoice } = await workbench.viewInvoice(task.invoice.id);
        return this.#ask({ text: `Die Rechnung ${invoice.number} ist storniert. Sag ${invoice.customer} bitte schriftlich Bescheid. Soll ich sie als Entwurf neu anlegen? Darin steht dann, welche Rechnung sie ersetzt, und du kannst in Lexware ändern, was falsch war.`, yes: 'Neu anlegen', page: 'log' }, { kind: 'followUp', invoice, follow: { kind: 'copy' } });
      }
      case 'followUp':
        await workbench.draftFollowUp(task.invoice, task.follow);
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
      case 'likeLast': {
        const { template, contact: { edit, name } } = task, invoice = template.kind === 'invoice';
        const contactId = edit ? await workbench.saveContact(edit) : task.contact.id!;
        // Der Kunde steht jetzt da. Scheitert der Entwurf, muss der Nutzer das wissen.
        const { id } = await workbench.draftLikeLast(template, { id: contactId, name }, task.texts).catch((error: unknown) => { throw edit ? new Error(`${name} ist als Kunde angelegt, der Entwurf nicht. ${explain(error)}`) : error; });
        return this.#say({ text: `${edit ? `${name} ist als Kunde angelegt, und ${invoice ? 'die Rechnung' : 'das Angebot'}` : invoice ? 'Die Rechnung' : 'Das Angebot'} liegt als Entwurf in Lexware. Passt alles, sag: Stell ${invoice ? 'die Rechnung' : 'das Angebot'} an ${name} fertig.`, ...(id ? { show: [{ kind: 'document' as const, id, label: `Entwurf für ${name}` }] } : {}), page: 'log' });
      }
      case 'mail':
        await workbench.sendMail(task.mail);
        return this.#say({ text: `${task.mail.number} an ${task.mail.customer} ist verschickt.`, page: 'log' });
      case 'carryForward': {
        const { id, number = '' } = await workbench.carryForward(task.source, task.target, task.grossCents);
        const name = task.target === 'deliverynote' ? 'Lieferschein' : 'Auftragsbestätigung', show: Viewable[] = id ? [{ kind: 'document', id, label: `${name} ${number}`.trim() }] : [];
        if (task.target === 'invoice') return this.#say({ text: 'Die Rechnung liegt als Entwurf in Lexware, verknüpft mit dem Beleg davor. Trag dort noch ein, wann du geliefert oder geleistet hast.', page: 'log' });
        const [the, it] = task.target === 'deliverynote' ? ['Der', 'er'] : ['Die', 'sie'];
        return this.#say({ text: `${the} ${name} ${number} ist fertig. Soll ${it} per E-Mail hinaus, sag: Schick ${task.target === 'deliverynote' ? 'den' : 'die'} ${name} ${number} an ${task.customer}.`, show, page: 'log' });
      }
      case 'rule': {
        const saved = await forgotten(async () => workbench.saveRule({ draft: task.draft }));
        // Nach einem Neustart ist der Entwurf weg. Gilt der Satz noch genauso, braucht es kein zweites Ja.
        if (!saved) {
          const again = await workbench.draftRule(task.text);
          if (again.sameAs === undefined) {
            if (again.meaning !== task.meaning) return this.#ask({ text: `Ich verstehe deine Regel inzwischen anders: ${again.meaning}`, yes: 'Regel speichern' }, { ...task, draft: again.draft, meaning: again.meaning });
            workbench.saveRule({ draft: again.draft });
          }
        }
        return this.#say({ text: 'Die Regel gilt ab jetzt.', page: 'rules' });
      }
      case 'fixRule':
        workbench.fixRule(task.fix);
        if (task.fix.booked.length === 0) return this.#say({ text: 'Die Regel ist geändert und gilt ab jetzt.', page: 'rules' });
        if (workbench.stage === 'read') return this.#say({ text: `Die Regel ist geändert und gilt ab jetzt. Die früheren Buchungen bleiben, wie sie sind: ${readOnlyText}`, page: 'rules' });
        return this.#begin({ job: 'reviewBookings' }, 'Die Regel ist geändert. Ich vergleiche jetzt die früheren Buchungen damit.');
      case 'note':
        this.#tools.notes.add(task.text);
        this.#tools.live.send({ type: 'changed', what: ['notes'] });
        return this.#say({ text: 'Das habe ich mir gemerkt.', page: 'notes' });
      case 'sales': {
        const created = await forgotten(() => workbench.createSales(task.preview.draft));
        if (!created) {
          const again = await (task.wish ? workbench.proposeSales(task.wish, task.text) : workbench.draftSales(task.text));
          if (JSON.stringify({ ...again, draft: '' }) !== JSON.stringify({ ...task.preview, draft: '' })) return this.#ask({ text: 'Inzwischen sieht der Entwurf etwas anders aus. Passt er so?', sales: again, yes: 'Entwurf anlegen' }, { ...task, preview: again });
          await workbench.createSales(again.draft);
        }
        return this.#say({ text: `${task.preview.kind === 'invoice' ? 'Die Rechnung' : 'Das Angebot'} liegt als Entwurf in Lexware.`, page: 'log' });
      }
    }
  }

  /** Kündigt an, was jetzt läuft, und ersetzt das am Ende durch das Ergebnis. */
  #begin(order: NewJob, text: string): void {
    const { store, workbench } = this.#tools;
    const done = workbench.begin(order);
    const id = store.add({ by: 'ritter', text, state: 'running' });
    this.#changed();
    const watched = this.#watched, ended = done.then((outcome) => {
      let result: Omit<Message, 'by'>;
      try {
        result = outcome.ok ? this.#result(order, outcome) : { text: outcome.text, state: 'failed' };
      } catch (error) {
        result = { text: explain(error), state: 'failed' };
      }
      const problems = outcome.problems.filter((p) => p !== result.text);
      const items = [...result.items ?? [], ...problems];
      store.replace(id, { by: 'ritter', ...result, ...(items.length > 0 ? { items } : {}) });
      if (!outcome.stopped) watched?.shown.push({ text: result.text, ...(items.length > 0 ? { items } : {}), waiting: false });
      this.#changed();
    });
    if (watched) watched.running.push(ended); else void ended;
  }

  #result({ job, month }: NewJob, { text, stopped }: Outcome): Omit<Message, 'by'> {
    if (stopped) return { text };
    const { workbench } = this.#tools;
    const { month: sums, findings, binder, export: exported } = workbench.reports();
    if (job === 'readMonth' && sums && sums.month === month) {
      const vat = sums.vatCents >= 0 ? `Umsatzsteuer ans Finanzamt: ${euro(sums.vatCents)}, geschätzt` : `Umsatzsteuer zurück vom Finanzamt: ${euro(-sums.vatCents)}, geschätzt`;
      return {
        text: `${monthLabel(sums.month)}: ${sums.profitCents >= 0 ? `${euro(sums.profitCents)} Gewinn` : `${euro(-sums.profitCents)} Verlust`} vor Einkommensteuer, geschätzt nach Belegdatum.`,
        items: [`Einnahmen: ${euro(sums.income.grossCents)}`, `Ausgaben: ${euro(sums.expenses.grossCents)}`, vat, ...sums.todos.map((t) => t.message)], page: 'reports',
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
      const without = workbench.transactions().filter((t) => t.missing);
      return { text: without.length === 0 ? `${text} Zu keiner Ausgabe fehlt ein Beleg.` : `Zu ${oneOrMany(without.length, 'einer Ausgabe', 'Ausgaben')} fehlt ein Beleg:`, items: cut(without.map((t) => `${german(t.date)}, ${t.name || t.purpose}, ${euro(-t.cents)}`)), page: 'transactions' };
    }
    if (job === 'previewReceipts' || job === 'bookReceipts') {
      const open = workbench.questions().length;
      return { text, items: [...cut((job === 'previewReceipts' ? workbench.receipts().filter((r) => r.state !== 'booked') : workbench.justBooked()).map((r) => `${r.supplier}${r.grossCents === undefined ? '' : `, ${euro(r.grossCents)}`}: ${r.reason}`)), ...(open > 0 ? [`${oneOrMany(open, 'Eine Rückfrage wartet', 'Rückfragen warten')} auf dich.`] : [])], page: open > 0 ? 'questions' : 'receipts' };
    }
    return { text, page: ({ suggestRules: 'rules', reviewBookings: 'questions', fetchFromBank: 'transactions', linkTransactions: 'transactions', uploadReceipts: 'receipts' } as const)[job as 'suggestRules'] ?? 'overview' };
  }
}

const announce = { fetchFromBank: 'Ich rufe die Umsätze ab. Bleib bitte in der Nähe, falls deine Bank eine TAN will.', exportMonth: 'Ich hole den Export aus Lexware. Das kann ein paar Minuten dauern.', uploadReceipts: 'Ich lade deine Belege hoch.', bookReceipts: 'Ich buche die Belege.', linkTransactions: 'Ich ordne die Zahlungen zu.', reviewBookings: 'Ich vergleiche deine Buchungen.' };
const orderLine = ({ supplier, number, transfer }: TransferOrder) => `${supplier}${number ? `, ${number}` : ''}: ${euro(transfer.cents)} an ${groupIban(transfer.iban)}, Zweck „${transfer.purpose}“`;
/** Belege, über die der Nutzer entscheiden soll, zum Ansehen. */
export const questionsToShow = (rows: QuestionRow[]): Viewable[] => rows.slice(0, shown).map((q) => ({ kind: 'document', id: q.receipt, label: [q.supplier, q.date && german(q.date), q.grossCents !== undefined && euro(q.grossCents)].filter(Boolean).join(', ') }));
const span = ({ from, to }: { from: string; to: string }) => (from === to ? monthLabel(from) : `${monthLabel(from)} bis ${monthLabel(to)}`);
const invoiceLine = (i: InvoiceRow) => `${i.customer}${i.number ? `, ${i.number}` : ''}: ${euro(i.openCents)}${i.daysOverdue > 0 ? `, seit ${oneOrMany(i.daysOverdue, 'einem Tag', 'Tagen')} überfällig` : i.due ? `, fällig am ${german(i.due)}` : ''}`;
/** Ein Beleg ohne Kundennamen gehört zu niemandem, den der Nutzer nennt. */
const sameCustomer = (i: Pick<InvoiceRow, 'customer'>, name: string) => plain(i.customer) !== '' && (plain(i.customer).includes(plain(name)) || plain(name).includes(plain(i.customer)));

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
