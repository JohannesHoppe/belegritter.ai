import type { BankLine } from './bankFile.ts';
import { isCredit, isIncome, unpaid, type Entry } from './books.ts';
import { euro } from './decide.ts';
import { containsName, fold } from './rules.ts';

type Line = BankLine & { id: string; account: string; state: string; openCents?: number };

/** Ob in der Gebühr Umsatzsteuer steckt, die als Vorsteuer zählt. Das weiß nur, wer die Gebührenrechnung kennt. */
export type FeeTax = 'with' | 'without';

/** Eine Auszahlung, in der mehrere Verkäufe stecken, vermindert um Erstattungen und Gebühren. */
export interface PayoutPlan<T extends Line = Line> {
  payout: T;
  /** Rechnungen, Gutschriften und Belege über Gebühren. Vorn steht immer eine Rechnung, denn die markiert man in Lexware zuerst. */
  entries: Entry[];
  /** Was der Anbieter einbehalten hat, ohne dass es dafür einen Beleg gibt. */
  feeCents: number;
}
export type PayoutFound<T extends Line> =
  | { plan: PayoutPlan<T> }
  | { no: string }
  | { choose: T[] }
  /** Die Auszahlung steht fest, aber nicht, welche Rechnungen darin stecken. */
  | { payout: T; open: Entry[] };

const providers = ['Stripe', 'eBay', 'Etsy', 'Mollie', 'Amazon', 'PayPal', 'Klarna', 'SumUp', 'Zettle', 'Shopify', 'Adyen', 'Kaufland', 'Otto', 'Digistore24', 'CopeCart', 'Elopage'];
/** Der Anbieter, den der Satz nennt. */
export const providerIn = (text: string): string | undefined => providers.find((p) => containsName(text.replaceAll('-', ' '), p));

/** Geht es um eine Auszahlung, in der Rechnungen stecken? Was der Nutzer will, steht in der ersten Zeile, darunter kann eine eingefügte Abrechnung folgen. */
export function meansPayout(text: string): boolean {
  const start = text.slice(0, 200);
  return /auszahlung|sammelzahlung|payout/iu.test(start)
    && (providerIn(start) !== undefined || /rechnung|steck|abrechnung|gebühr/iu.test(start))
    && !/(?<!\p{L})(regel|merk|notier|zeig|warum|wieso|lös|immer|privat|umbuchung|darlehen|kredit(?!karte))/iu.test(start.split('\n')[0]!);
}

/** So lang ist ein Satz höchstens. Was länger ist, ist eingefügt. */
export const longestSentence = 500;

const taxWord = /(?<!\p{L})(mit|ohne)(?= (?:deutsche[rn]? |\d+ ?% )?(?:umsatz|mehrwert|vor)?steuer|[\s.!]*$)/iu;
/** Das letzte Wort des Nutzers zur Gebühr. In einer eingefügten Abrechnung steht „ohne Steuer“ auch, aber zu etwas anderem. */
export function feeTaxIn(said: string[]): FeeTax | undefined {
  const word = said.filter((s) => s.length <= longestSentence).map((s) => taxWord.exec(s)?.[1]?.toLowerCase()).filter(Boolean).at(-1);
  return word === undefined ? undefined : word === 'mit' ? 'with' : 'without';
}

/** Antwortet der Nutzer auf eine Rückfrage zur Auszahlung? Dann stehen darin nur Nummern, Tage, Beträge, das Wort zur Steuer oder die Abrechnung selbst. */
export function continuesPayout(text: string): boolean {
  if (meansPayout(text)) return false;
  if (text.length > longestSentence) return true;
  const rest = text.replace(/\S*\d\S*/g, ' ').replace(/(?<!\p{L})(die|das|der|den|dem|ist|sind|es|war|waren|am|vom|von|über|und|sowie|nr|nummern?|rechnung(?:en|snummern?)?|belegnummern?|belege?|gutschrift(?:en)?|erstattung(?:en)?|gebühr(?:en)?(?:rechnung|beleg)?|mit|ohne|deutsche[rn]?|(?:umsatz|mehrwert|vor)?steuer|euro?|ja|bitte)(?!\p{L})/giu, ' ');
  return !/\p{L}/u.test(rest) && (/\d/.test(text) || taxWord.test(text));
}

/** Steht der Beleg im Text? Eine Nummer nur aus Ziffern darf kein Teil eines Betrags oder einer längeren Nummer sein. */
function names(text: string, folded: string, { number = '', name, openCents }: Entry): 'number' | 'amount' | undefined {
  if (number.length >= 3 && /\d/.test(number)) {
    const exact = fold(number).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?<![\\p{L}\\d]|\\d[.,/-])${exact}(?![\\p{L}\\d]|[.,/-]\\d)`, 'u').test(folded)) return 'number';
  }
  // Manche Abrechnung nennt statt der Nummer nur den Kunden und den Betrag.
  return containsName(text, name) && amountsOf(text).includes(openCents ?? NaN) ? 'amount' : undefined;
}

/** Alle Beträge mit zwei Nachkommastellen, deutsch oder englisch geschrieben. In einer Abrechnung steht das Eurozeichen oft nur in der Überschrift. */
const amountsOf = (text: string): number[] => [...text.matchAll(/(?<![\d.,])(\d{1,3}(?:[.,' \u00a0\u202f]\d{3})+|\d+)[.,](\d{2})(?![\d.,]*\d)/g)].map((m) => Number(m[1]!.replace(/\D/g, '')) * 100 + Number(m[2]));

/** Anbieter behalten einige Prozent. Fehlt mehr, fehlt eher eine Erstattung, oder eine Rechnung gehört nicht dazu. */
export const highestFee = 0.3;

const signed = (e: Entry) => (e.openCents ?? 0) * (isIncome(e.type) === isCredit(e.type) ? -1 : 1);
const known = (e: Entry) => ['invoice', 'salesinvoice', 'creditnote', 'salescreditnote', 'purchaseinvoice'].includes(e.type);

/** Sucht die Auszahlung und die Belege, die der Nutzer dazu nennt. Er rät nie, welche Rechnung darin steckt. */
export function planPayout<T extends Line>({ all, entries, said, fits }: { all: T[]; entries: Entry[]; said: string[]; fits: (line: BankLine) => boolean }): PayoutFound<T> {
  const text = said.join('\n'), folded = fold(text), provider = providerIn(text);
  const free = all.filter((l) => l.cents > 0 && ['open', 'suggested'].includes(l.state) && fits(l) && (!provider || containsName(`${l.name} ${l.purpose}`.replaceAll('-', ' '), provider)));
  const from = provider ? ` von ${provider}` : '';
  // Auf so einem Konto stehen die Verkäufe schon einzeln, samt Gebühren.
  if (provider && all.some((l) => containsName(l.account, provider))) return { no: `${provider} hat in Lexware ein eigenes Konto, die Verkäufe stehen also schon dort. Die Auszahlung auf dein Bankkonto ist dann eine Umbuchung. Sag mir dazu den Betrag, etwa: Die 500 € sind eine Umbuchung.` };
  if (free.length === 0) return { no: `Ich finde keine offene Auszahlung${from}. Fehlt sie noch in Lexware, hol erst die neuesten Umsätze von der Bank.` };

  const waiting = entries.filter((e) => known(e) && unpaid.includes(e.status) && (e.openCents ?? 0) > 0);
  const how = new Map(waiting.map((e) => [e, names(text, folded, e)]));
  const byNumber = waiting.filter((e) => how.get(e) === 'number');
  const twins = byNumber.filter((e) => byNumber.some((o) => o !== e && fold(o.number!) === fold(e.number!)));
  if (twins.length > 0) return { no: `Die Belegnummer ${twins[0]!.number} gibt es mehrfach. Ordne diese Auszahlung bitte in Lexware selbst zu.` };
  // Nach Name und Betrag gilt nur, was sich nicht verwechseln lässt.
  const alike = (a: Entry, b: Entry) => a.openCents === b.openCents && fold(a.name) === fold(b.name);
  const byAmount = waiting.filter((e) => how.get(e) === 'amount' && !waiting.some((o) => o !== e && alike(o, e)));
  const named = [...byNumber, ...byAmount].sort((a, b) => signed(b) - signed(a));
  const sum = named.reduce((s, e) => s + signed(e), 0);

  const possible = (l: T) => l.cents <= sum && sum - l.cents <= sum * highestFee;
  const amounts = amountsOf(text), byText = free.filter((l) => amounts.includes(l.cents));
  // Bei mehreren Auszahlungen entscheidet der genannte Betrag, sonst die Summe der Belege.
  const choice = [byText, named.length > 0 ? free.filter(possible) : []].find((c) => c.length === 1) ?? free;
  const [payout] = choice;
  if (choice.length > 1) return { choose: choice };
  if (!payout) return { choose: free };
  const sales = waiting.filter((e) => isIncome(e.type) && !isCredit(e.type));
  if (!named.some((e) => sales.includes(e))) return sales.length > 0 ? { payout, open: sales } : { no: `In Lexware ist keine Rechnung offen, die in der Auszahlung${from} stecken könnte. Leg die Verkäufe dort zuerst an.` };

  const list = `${named.length === 1 ? 'Der Beleg' : `Die ${named.length} Belege`}, die ich in deiner Nachricht finde, ${named.length === 1 ? 'ergibt' : 'ergeben'} ${euro(sum)}, ausgezahlt sind ${euro(payout.cents)}.`;
  if (sum < payout.cents) return { no: `${list} Es fehlt also noch eine Rechnung, oder sie ist in Lexware schon bezahlt oder noch nicht erfasst. Nenn mir die fehlenden Nummern.` };
  if (!possible(payout)) return { no: `${list} So viel behält kein Anbieter als Gebühr ein. Fehlt eine Erstattung, erfass sie in Lexware zuerst als Gutschrift und nenn mir ihre Nummer.` };
  return { plan: { payout, entries: named, feeCents: sum - payout.cents } };
}
