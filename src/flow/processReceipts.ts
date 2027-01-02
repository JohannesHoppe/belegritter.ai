import { isTaxFree, type TaxSettings } from '../core/taxFree.ts';
import { isAsset } from '../core/assets.ts';
import { isDeepStrictEqual } from 'node:util';
import { chosenCategories, describeMeal, isBusinessMeal, mealMissing, mealOnReceipt, type Meal } from '../core/businessMeal.ts';
import { chargesDespite, crossCheck, decide, foreignAmount, owesTax, sharesAs, unfitForOwed, type Booked, type Decision, type Question, type Receipt, type Share } from '../core/decide.ts';
import { otherTax } from './rebook.ts';
import { collectiveContact, isExpense, settledStates, type Entry } from '../core/books.ts';
import { companyKey, isPrivate, similarCompany } from '../core/rules.ts';
import { readText } from '../core/readText.ts';
import { AlreadyBooked, bookVoucher, isPayment, NotBooked, readState, resolveOpen, stillUnclear, type Booked as Booking, paymentUnclear } from '../lexware/bookVoucher.ts';
import { isStop, LexwareError, type PublicApi } from '../lexware/publicApi.ts';
import { readEntries, readShares, settled, type Known } from '../lexware/readBooks.ts';
import type { Logbook, LogEntry, VoucherState } from '../storage/logbook.ts';
import type { Device, OpenQuestion, QuestionStore } from '../storage/questionStore.ts';
import type { RuleStore, StoredRule } from '../storage/ruleStore.ts';
import type { TextStore } from '../storage/textStore.ts';
import { explain } from '../core/words.ts';

export interface Flow {
  api: Pick<PublicApi, 'get' | 'put' | 'download'>;
  rules: RuleStore; questions: QuestionStore; logbook: Logbook; texts: TextStore; /** Ohne ihn liest er jeden Vergleichsbeleg neu. */ shares?: Known;
  /** Vom Beleg zum Text, auf diesem Rechner. */
  /** `of` ist der Lieferant, soweit Lexware ihn kennt. */ readFile: (file: Uint8Array, of?: string) => Promise<string>;
  today: string;
}
export type Result = { receipt: Receipt; decision: Decision } & (
  | { did: 'booked'; booking: Booking } | { did: 'asked' } | { did: 'left' }
  /** Trockenlauf: Das wäre geschehen. */
  | { did: 'nothing' });

const pending = ['unchecked'];

export interface Voucher { voucherStatus: string; /** In Lexware heißt das Feld „Beschreibung“. */ remark?: string; files: string[]; voucherItems: { categoryId: string }[] }

/**
 * Der Weg jedes ungeprüften Belegs: Text holen, Angaben lesen, mit Lexware vergleichen, nach den Regeln entscheiden, buchen oder fragen.
 * Ohne `write` bleibt alles, wie es ist: nichts in Lexware, keine Rückfrage. Nur gelesene Texte merkt er sich.
 */
export async function processReceipts(flow: Flow, { write, only, listed, onlyAsk, report = () => {}, mayContinue = () => {} }: { write: boolean; only?: Set<string>; /** Auch was eine Regel allein buchen dürfte, wird zur Rückfrage. */ onlyAsk?: true; /** Die Belegliste, wenn sie gerade eben gelesen wurde. */ listed?: Entry[]; report?: (r: Result) => void; /** Wirft, wenn der Nutzer angehalten hat. */ mayContinue?: () => void }): Promise<Result[]> {
  const { api, rules, questions, logbook, texts, today } = flow;
  const profile = await api.get<{ companyName: string } & TaxSettings>('/profile'), { companyName } = profile;
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const entries = (listed ?? await readEntries(api)).filter((e) => isExpense(e.type));
  const history = new History(flow, companyName, new Map(categories.map((c) => [c.id, c.name])), entries.filter((e) => settledStates.includes(e.status)));
  const unchecked = new Map(entries.filter((e) => pending.includes(e.status)).map((e) => [e.id, e]));
  // Die Belegliste hinkt einer Buchung bis zu einer Minute nach. Was Belegritter selbst gebucht hat, zählt trotzdem sofort als Vergleich.
  const bookedHere = new Set(logbook.list().flatMap((e) => ('voucherId' in e && e.outcome === 'done' ? [e.voucherId] : [])));
  for (const entry of [...unchecked.values()].filter((e) => bookedHere.has(e.id))) {
    if (!settledStates.includes((await api.get<Voucher>(`/vouchers/${entry.id}`)).voucherStatus)) continue;
    history.addEntry(entry);
    unchecked.delete(entry.id);
  }
  // Sonst würde die Kopie eines Belegs gebucht, zu dem noch eine Frage offen ist, und nach dem Ja stünde er zweimal in den Büchern.
  for (const receipt of questions.unsettled()) if (unchecked.has(receipt.id)) history.add({ ...receipt, ibans: [] }, []);
  const unclear = new Set(write ? logbook.unresolved().filter(isPayment).map((e) => e.voucherId) : []);
  const waiting = [...unchecked.values()].filter((e) => (!only || only.has(e.id)) && !unclear.has(e.id));
  // Was der Nutzer inzwischen selbst in Lexware erledigt hat, braucht keine Antwort mehr.
  if (write) for (const q of questions.open()) if (q.decision.corrects === undefined && !entries.some((e) => e.id === q.receipt.id && pending.includes(e.status))) questions.drop(q.receipt.id);

  const results: Result[] = [];
  for (const entry of waiting) {
    mayContinue();
    // Auch der Nutzer kann ihn gerade erst gebucht haben. Was gilt, sagt der Beleg selbst, nicht die Liste.
    const voucher = await api.get<Voucher>(`/vouchers/${entry.id}`).catch((error: unknown) => {
      // Eben in Lexware gelöscht, und die Liste nennt ihn noch. Die übrigen Belege sollen deshalb nicht liegen bleiben.
      if (only || !(error instanceof LexwareError && error.status === 404)) throw error;
      return undefined;
    });
    if (!voucher) continue;
    if (!pending.includes(voucher.voucherStatus)) {
      if (settledStates.includes(voucher.voucherStatus)) history.addEntry(entry);
      continue;
    }
    const read = await readReceipt(flow, entry, voucher.files, companyName), reading = texts.reading(entry.id);
    const receipt = withReading(read.receipt, reading), unreadable = reading ? [] : read.unreadable;
    const stored = rules.list();
    let decision = decide(receipt, { rules: stored.map((r) => r.rule), booked: await history.of(receipt.supplier), today, taxFree: isTaxFree(profile) });
    const doubts: Question[] = [...unreadable.map((why) => ({ reason: 'incomplete' as const, message: `Die Datei konnte ich nicht lesen: ${why}` })), ...crossCheck(receipt, recognized(entry))];
    if (doubts.length > 0) decision = { ...decision, action: 'ask', questions: [...doubts, ...decision.questions] };
    if (decision.shares.some((s) => isBusinessMeal(s.category)) && !voucher.remark?.trim() && !mealOnReceipt(texts.ofVoucher(entry.id) ?? '')) {
      decision = { ...decision, action: 'ask', questions: [...decision.questions, { reason: 'meal', message: mealMissing }] };
    }

    if (onlyAsk && decision.action === 'book') decision = { ...decision, action: 'ask', questions: [{ reason: 'notAutonomous', message: 'Das sagt deine Regel. Diesmal zeige ich es dir vorher.' }] };

    let result: Result | undefined;
    if (!write) result = { receipt, decision, did: 'nothing' };
    // Was der Nutzer selbst übernommen hat, bucht auch eine neue Regel nicht. Nennt er genau diesen Beleg, gilt das.
    else if (!only && questions.wasLeft(receipt)) result = { receipt, decision, did: 'left' };
    else if (decision.action === 'book') try {
      const booking = await bookVoucher(api, logbook, {
        voucherId: receipt.id, fresh: true, ...formOf(receipt, decision), ...(receipt.foreign ? { foreign: true as const } : {}), supplier: receipt.supplier!, ...(receipt.number ? { number: receipt.number } : {}), shares: decision.shares, ...(decision.contact ? { contact: decision.contact } : {}),
        trigger: { kind: 'rule', rules: usedRules(stored, decision.shares) }, reason: 'Alle Angaben gelesen, keine Auffälligkeit.',
      }, undefined, categories);
      if (booking.outcome === 'done') {
        questions.drop(receipt.id);
        history.add(receipt, decision.shares);
      }
      // Abgelehnt ist nicht gebucht. Der Beleg gehört dann zu den Rückfragen, sonst fiele er niemandem auf.
      if (booking.outcome === 'failed') decision = refusedBy(booking.detail);
      else result = { receipt, decision, did: 'booked', booking };
    } catch (error) {
      if (!(error instanceof NotBooked)) throw error;
      // Während des Lesens hat der Nutzer ihn selbst gebucht. Dann ist nichts zu tun und nichts zu fragen.
      if (error instanceof AlreadyBooked) {
        history.addEntry(entry);
        questions.drop(receipt.id);
        continue;
      }
      // Diesen Beleg nimmt Lexware so nicht an, die übrigen schon. Ein Ja würde daran nichts ändern, deshalb gibt es keinen Vorschlag.
      decision = { action: 'ask', shares: [], questions: [{ reason: 'refused', message: error.message }] };
    }
    if (!result) {
      questions.ask(receipt, decision);
      result = { receipt, decision, did: 'asked' };
    }
    // Kommt derselbe Beleg gleich noch einmal, soll das auffallen. Ohne Kategorie und IBAN zählt er nicht als Vergleich, denn richtig gebucht ist er noch nicht.
    if (decision.action === 'ask') history.add({ ...receipt, ibans: [] }, []);
    else if (!write) history.add(receipt, decision.shares);
    results.push(result);
    report(result);
    // Ob diese Buchung ankam, ist offen. Dann ist es kein guter Moment für die nächste.
    if (result.did === 'booked' && result.booking.outcome === 'unclear') break;
  }
  return results;
}

const formOf = ({ date }: Receipt, { due }: Decision): { form?: { date: string; due: string } } => (date && due ? { form: { date, due } } : {});

/** Bucht den Vorschlag einer Rückfrage, nachdem der Nutzer zugestimmt hat. `undefined` heißt: Jemand war schneller, oder die Frage ist überholt. */
export async function acceptProposal({ api, questions, logbook }: Pick<Flow, 'api' | 'questions' | 'logbook'>, { id, receipt, decision }: OpenQuestion, device: Device, meal?: Meal, /** Woher die Kategorie kam, als ganzer Satz fürs Logbuch. */ origin?: string): Promise<Booking | undefined> {
  if (decision.shares.length === 0 || !receipt.supplier) throw new Error('Zu diesem Beleg gibt es keinen Vorschlag.');
  if (needsMeal(decision) && !meal) throw new Error('Nenn bitte noch Anlass und Teilnehmer.');
  if (decision.corrects !== undefined) {
    const booking = logbook.list().find((e) => e.id === decision.corrects);
    if (!booking || !('voucherId' in booking) || !stillBooked((await readState(api, receipt.id)).state, booking)) {
      questions.drop(receipt.id);
      throw new Error('Dieser Beleg ist in Lexware inzwischen anders gebucht. Ich lasse ihn, wie er ist.');
    }
  }
  if (logbook.unresolved().length > 0) await resolveOpen(api, logbook);
  const unclear = paymentUnclear(logbook, receipt.id);
  if (unclear) throw new Error(stillUnclear(unclear));
  // Was der Nutzer inzwischen selbst gebucht hat, überschreibt ein alter Vorschlag nicht.
  if (decision.corrects === undefined && questions.open().some((q) => q.id === id) && !pending.includes((await readState(api, receipt.id)).state.status)) {
    questions.drop(receipt.id);
    throw new Error('Dieser Beleg ist in Lexware inzwischen schon gebucht. Ich lasse ihn, wie er ist.');
  }
  // Erst antworten, dann buchen: So bucht auch eine zweite Antwort zur selben Zeit nicht doppelt.
  if (!questions.answer(id, { kind: 'book', shares: decision.shares, device })) return undefined;
  const before = logbook.list().length;
  const booking: Parameters<typeof bookVoucher>[2] = {
    voucherId: receipt.id, ...(decision.corrects === undefined ? { fresh: true as const } : {}), ...formOf(receipt, decision), ...(receipt.foreign ? { foreign: true as const } : {}), supplier: receipt.supplier, ...(receipt.number ? { number: receipt.number } : {}), shares: decision.shares, ...(decision.contact ? { contact: decision.contact } : {}), ...(needsMeal(decision) && meal ? { remark: describeMeal(meal) } : {}),
    trigger: { kind: 'user', device }, ...(decision.corrects !== undefined ? { corrects: decision.corrects } : {}), reason: [origin, `Gefragt wegen: ${decision.questions.map((q) => q.message).join(' ')}`].filter(Boolean).join(' '),
  };
  try {
    const booked = await bookVoucher(api, logbook, booking);
    // Abgelehnt ist nicht gebucht. Ohne neue Rückfrage fiele der Beleg niemandem mehr auf.
    if (booked.outcome === 'failed' && decision.corrects === undefined) questions.ask(receipt, refusedBy(booked.detail));
    return booked;
  } catch (error) {
    if (error instanceof AlreadyBooked) throw error;
    // Nichts wurde geschrieben, etwa weil Lexware nicht erreichbar war. Dann bleibt die Frage offen.
    if (logbook.list().length === before) questions.ask(receipt, decision);
    throw error;
  }
}

/** Wohin der Beleg nach den Worten des Nutzers gehört. `category` gilt für alles, was `parts` nicht nennt. `position` zählt ab 1. */
export interface Named { category?: string | undefined; parts?: { position: number; category: string }[] | undefined; /** Das Modell, das diese Kategorie vorgeschlagen hat. Fehlt, wenn der Nutzer sie selbst genannt hat. */ model?: string | undefined }

/** Worüber der Nutzer mit seiner Kategorie schon entschieden hat. */
const settledBy = ['noRule', 'conflict', 'private', 'notAutonomous', 'fewComparisons', 'askRule'];
export const doubtsLeft = ({ questions }: Decision): string[] => questions.filter((q) => !settledBy.includes(q.reason)).map((q) => q.message);

/** Dieselbe Rückfrage, nur mit den Kategorien, die der Nutzer nennt. */
export function answeredAs(question: OpenQuestion, { category, parts = [] }: Named, taxFree = false): OpenQuestion {
  const { positions } = question.receipt, proposed = [...new Set(question.decision.shares.map((s) => s.category))];
  // Genau so war es schon vorgeschlagen.
  if (parts.length === 0 && proposed.length === 1 && proposed[0] === category) return question;
  const named = new Map(parts.map((p) => [p.position, p.category]));
  if (named.size < parts.length || parts.some((p) => !positions[p.position - 1])) throw new Error('Diese Posten passen nicht zum Beleg.');
  const rest = category ?? (proposed.length === 1 ? proposed[0] : undefined), open = positions.filter((_, i) => !named.has(i + 1));
  if (rest === undefined && open.length > 0) throw new Error(`Worauf gehört der Rest: ${open.map((p) => `„${p.text}“`).join(', ')}?`);
  const chosen = positions.length === 0 ? [rest ?? ''] : positions.map((_, i) => named.get(i + 1) ?? rest ?? ''), categories = [...new Set(chosen)];
  const taxed = categories.find((c) => otherTax.test(c) && !isPrivate(c) && !owesTax(c));
  if (taxed !== undefined) throw new Error(`Bei ${taxed} ändert sich auch die Umsatzsteuer. Buch diesen Beleg bitte selbst in Lexware.`);
  const unfit = unfitForOwed(positions, chosen, taxFree);
  if (unfit) throw new Error(unfit);
  // Neben einer anderen Kategorie teilt Lexware ein Geschäftsessen nicht in 70 und 30 Prozent auf.
  const meal = categories.find(isBusinessMeal);
  if (meal !== undefined && categories.length > 1) throw new Error('Ein Geschäftsessen teilt Lexware nur richtig auf, wenn sonst nichts auf dem Beleg steht. Buch diesen Beleg bitte selbst in Lexware.');
  if (chargesDespite(question.receipt)) throw new Error('Dieser Beleg berechnet Umsatzsteuer, obwohl du sie selbst schuldest. So buche ich ihn nicht. Lass dir eine berichtigte Rechnung schicken.');
  const { receipt, decision } = question, shares = receipt.supplier ? sharesAs(receipt, (i) => chosen[i]!) : undefined;
  // Gelesen ist der Beleg dann sehr wohl, es fehlt nur der Betrag in Euro.
  if (!shares && receipt.foreign && receipt.grossCents === undefined) throw new Error(`Der Beleg lautet auf ${foreignAmount(receipt.foreign)}. Für die Buchung brauche ich den Betrag in Euro, und den kenne ich erst aus der Abbuchung. Hol die Umsätze oder nenn mir den abgebuchten Betrag.`);
  if (!shares) throw new Error('Auf diesem Beleg konnte ich Lieferant, Betrag oder Umsatzsteuer nicht sicher lesen. Buch ihn bitte selbst in Lexware.');
  // Auch zweimal dieselbe Anlagekategorie, etwa mit zwei Steuersätzen, lehnt Lexware ab.
  if (shares.length > 1 && shares.some((s) => isAsset(s.category))) throw new Error('Neben einer Anschaffung lässt Lexware auf demselben Beleg nichts anderes zu. Lade ihn ein zweites Mal hoch und erfasse beide Teile in Lexware einzeln.');
  // Mit § 13b hat der Nutzer auch entschieden, wer die Umsatzsteuer schuldet.
  const others = decision.questions.filter((q) => q.reason !== 'meal' && !(q.reason === 'noTax' && categories.some(owesTax)));
  // Bei einer Bewirtung fragt er immer nach Anlass und Teilnehmern: Ob sie auf dem Beleg stehen, hat für diese Kategorie noch niemand geprüft.
  return { ...question, decision: { ...decision, shares, questions: meal !== undefined ? [...others, { reason: 'meal', message: 'Zu einem Geschäftsessen gehören Anlass und Teilnehmer.' }] : others } };
}

/** Ohne Anlass und Teilnehmer bucht er dieses Essen nicht. */
export const needsMeal = ({ questions }: Pick<Decision, 'questions'>): boolean => questions.some((q) => q.reason === 'meal');

const refusedBy = (detail: string): Decision => ({ action: 'ask', shares: [], questions: [{ reason: 'refused', message: `Lexware hat die Buchung nicht angenommen. ${detail}`.trim() }] });

/** Ob der Beleg noch so gebucht ist wie im Logbuch. Sonst überschriebe eine Berichtigung, was der Nutzer inzwischen selbst geändert hat. */
const stillBooked = (now: VoucherState, booking: LogEntry) => isDeepStrictEqual(now.items, booking.after.items);

const usedRules = (stored: StoredRule[], shares: Share[]) => stored
  .filter(({ rule }) => rule.type === 'book' && shares.some((s) => (s.rule === rule.name || s.also?.includes(rule.name)) && s.category === rule.category))
  .map(({ id, version, rule }) => ({ id, version, text: rule.text }));

const recognized = (e: Entry) => ({
  kind: e.type === 'purchasecreditnote' ? 'creditNote' as const : 'invoice' as const,
  ...(e.name && !collectiveContact.test(e.name) ? { supplier: e.name } : {}), ...(e.date ? { date: e.date } : {}), ...(e.grossCents > 0 ? { grossCents: e.grossCents } : {}),
});

export async function readReceipt({ api, texts, readFile }: Pick<Flow, 'api' | 'texts' | 'readFile'>, entry: Entry, files: string[], ownName: string): Promise<{ receipt: Receipt; /** Warum Dateien nicht lesbar waren. */ unreadable: string[] }> {
  const pages: string[] = [], unreadable: string[] = [];
  texts.keepOnly(entry.id, files);
  for (const file of files) {
    let text = texts.get(entry.id, file);
    if (text === undefined) {
      let bytes: Uint8Array;
      try { bytes = await api.download(file); } catch (error) {
        // Gibt Lexware genau diese Datei nicht heraus, hielte sie sonst jede Runde auf. Ist Lexware oder der Zugang gestört, trifft es alle, dann bricht er ab.
        if (!(error instanceof LexwareError) || error.status >= 500 || [401, 403, 429].includes(error.status)) throw error;
        unreadable.push('Lexware gibt mir die Datei zu diesem Beleg nicht heraus.');
        pages.push('');
        continue;
      }
      try {
        text = await readFile(bytes, recognized(entry).supplier);
        texts.put(entry.id, file, text);
      } catch (error) {
        // Hat der Nutzer angehalten, sagt das nichts über den Beleg.
        if (isStop(error)) throw error;
        // Ein unlesbarer Beleg hält die anderen nicht auf. Er wird zur Rückfrage, und der Grund steht darin.
        unreadable.push(explain(error));
        text = '';
      }
    }
    pages.push(text);
  }
  return { receipt: receiptFrom(entry, pages.join('\n'), ownName), unreadable };
}

/** Hat ihn ein Modell abgelesen, gelten seine Angaben. Bankverbindungen zählen aus beiden, damit eine fremde auffällt. */
export const withReading = (receipt: Receipt, reading: Omit<Receipt, 'id'> | undefined): Receipt => (reading ? { ...reading, id: receipt.id, ibans: [...new Set([...reading.ibans, ...receipt.ibans])] } : receipt);

export function receiptFrom(entry: Entry, text: string, ownName: string): Receipt {
  const values = readText(text, ownName);
  // Lexware erkennt den Namen auch dort, wo er nur im Logo steht.
  const supplier = values.supplier ?? recognized(entry).supplier;
  return { id: entry.id, ...values, ...(supplier ? { supplier } : {}) };
}

/** Was bei einem Lieferanten bisher gebucht wurde. Die Kategorien kosten je Beleg eine Anfrage, deshalb nur auf Bedarf. */
class History {
  readonly #flow: Flow;
  readonly #ownName: string;
  readonly #categories: Map<string, string>;
  readonly #entries: Entry[];
  readonly #loaded = new Map<string, Booked>();
  readonly #added: Booked[] = [];

  constructor(flow: Flow, ownName: string, categories: Map<string, string>, entries: Entry[]) {
    this.#flow = flow;
    this.#ownName = ownName;
    this.#categories = categories;
    this.#entries = entries;
  }

  addEntry(entry: Entry): void { this.#entries.push(entry); }
  add(receipt: Receipt, shares: Share[]): void { this.#added.push({ ...receipt, categories: shares.map((s) => s.category) }); }

  async of(supplier: string | undefined): Promise<Booked[]> {
    if (!supplier) return [];
    const found: Booked[] = this.#added.filter((b) => b.supplier && similarCompany(b.supplier, supplier));
    for (const entry of this.#entries) {
      const text = this.#flow.texts.ofVoucher(entry.id);
      const read = text === undefined ? undefined : readText(text, this.#ownName);
      // Unter einem Sammelkontakt wie „Tanken“ steht der echte Name nur noch auf dem Beleg.
      const name = [entry.name, read?.supplier].filter((n) => n !== undefined && similarCompany(n, supplier)).sort((a, b) => Number(companyKey(b!) === companyKey(supplier)) - Number(companyKey(a!) === companyKey(supplier)))[0];
      if (!name) continue;
      let booked = this.#loaded.get(entry.id);
      if (!booked) {
        const { api, texts, shares } = this.#flow;
        let items: { categoryId: string }[];
        if (text === undefined) items = await readShares(api, entry, settled(entry) ? shares : undefined);
        else {
          // Hat der Nutzer die Datei getauscht, gilt die Bankverbindung der alten nicht mehr. Das zeigt nur der Beleg selbst.
          const { voucherItems, files } = await api.get<Voucher>(`/vouchers/${entry.id}`);
          texts.keepOnly(entry.id, files);
          items = voucherItems;
        }
        const now = this.#flow.texts.ofVoucher(entry.id);
        const kind = recognized(entry).kind;
        booked = {
          id: entry.id, kind, supplier: name, ibans: now === undefined ? [] : readText(now, this.#ownName).ibans, positions: [], grossCents: kind === 'creditNote' ? -entry.grossCents : entry.grossCents,
          ...(entry.number ? { number: entry.number } : {}), ...(entry.date ? { date: entry.date } : {}),
          categories: chosenCategories(items.map((i) => this.#categories.get(i.categoryId) ?? i.categoryId)),
        };
        this.#loaded.set(entry.id, booked);
      }
      // Unter einem Kontakt können mehrere Verkäufer stehen. Es zählt der Name, nach dem gerade gefragt ist.
      found.push({ ...booked, supplier: name });
    }
    return found;
  }
}
