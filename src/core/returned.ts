import type { BankLine } from './bankFile.ts';
import { unpaid, type Entry } from './books.ts';
import { german } from './day.ts';
import { euro } from './decide.ts';
import { containsName, fold } from './rules.ts';

/** Hier heben sich eine Zahlung und ihre Rückzahlung auf. Einnahme oder Ausgabe ist beides nicht. */
export const passAccount = 'Durchlaufende Posten';

type Line = BankLine & { id: string; account: string; state: string; openCents?: number };

/** Geld, das zurückging: eine doppelte Zahlung, ein zu viel gezahlter Betrag oder eine Rücklastschrift. */
export interface ReturnPlan<T extends Line = Line> {
  /** Die Zahlung, von der etwas zurückging. */
  first: T;
  /** Die Rückzahlung. Sie fehlt, solange sie noch nicht auf dem Konto steht. */
  back?: T;
  /** Der Beleg, den eine zu hohe Zahlung nebenbei begleicht. */
  voucher?: Entry;
  /** Was die Bank zusammen mit der Rücklastschrift für sich abzieht. */
  feeCents: number;
  /** Dieselbe Zahlung gibt es noch einmal, die erste bleibt also beim Beleg. */
  twice: boolean;
  /** Nur dann darf die Zahlung von ihrem Beleg gelöst werden. */
  chargeback: boolean;
}
export type ReturnFound<T extends Line> = { plan: ReturnPlan<T> } | { no: string } | { choose: T[] };

const chargeback = (text: string) => /ruecklast|rueckbuch|zurueckgebucht|zurueckgegeben|zurueckgegangen|zurueckgekommen|lastschrift.*zurueck|geplatzt|nicht (ein)?geloest|nicht eingeloest|gedeckt|mangels deckung|retoure/u.test(fold(text));
const tooMuch = (text: string) => /zu ?viel|ueberzahl/u.test(fold(text));
const double = (text: string) => /doppelt|zwei ?mal|2 ?mal|2x/u.test(fold(text));

/** Sagt der Satz, dass Geld zurückging oder zu viel floss? Eine Frage danach bucht nichts. */
export const meansReturn = (text: string): boolean => !text.trim().endsWith('?') && !/(?<!\p{L})(regel|merk|notier|zeig|warum|wieso|lös|immer|beleg|umsatz)/iu.test(text)
  && /ruecklastschrift|rueckbuchung|zurueckgebucht|ueberzahl|lastschrift.*(zurueck|geplatzt)|(doppelt|zwei ?mal|zu ?viel)( \S+){0,3} \S*(bezahlt|gezahlt|ueberwiesen|abgebucht)/u.test(fold(text));

const maxDays = 90, maxFeeCents = 2500;
const size = (t: Line) => Math.abs(t.cents);
const waiting = (t: Line) => t.state === 'open' || t.state === 'suggested';
const text = (t: Line) => `${t.name} | ${t.purpose}`;
const alike = (a: string, b: string) => containsName(a, b) || containsName(b, a);
const references = (t: Line) => (t.purpose.match(/[\p{L}\d-]{4,}/gu) ?? []).filter((w) => /\d/.test(w)).map(fold);
/** Name oder Belegnummer der einen Zahlung stehen auch an der anderen. */
const related = (a: Line, b: Line) => alike(a.name, b.name) || containsName(b.purpose, a.name) || references(a).some((r) => references(b).includes(r));
const days = (a: Line, b: Line) => (Date.parse(b.date) - Date.parse(a.date)) / 86_400_000;

/**
 * Findet zu dem, was der Nutzer sagt, die Zahlung und ihre Rückzahlung. `matched` sind Umsätze, zu denen schon ein Beleg passt.
 * Gibt es mehrere gleiche Zahlungen, gilt die als zu viel, zu der kein Beleg gehört.
 */
export function planReturn<T extends Line>({ all, entries, matched, said, amounts, fits }: { all: T[]; entries: Entry[]; matched: Set<string>; said: string; amounts: number[]; fits: (line: BankLine) => boolean }): ReturnFound<T> {
  const named = (...cents: number[]) => amounts.length === 0 || amounts.some((a) => cents.includes(a));
  /** Der eine offene Beleg derselben Firma, den die Zahlung um `over` übersteigt. */
  const voucherFor = (t: T, over?: number) => {
    const found = entries.filter((e) => unpaid.includes(e.status) && (t.cents < 0 ? ['purchaseinvoice'] : ['invoice', 'salesinvoice']).includes(e.type) && !!e.openCents && e.openCents < size(t)
      && (over === undefined ? named(size(t), size(t) - e.openCents) : size(t) - e.openCents === over) && (alike(e.name, t.name) || (!!e.number && e.number.length >= 4 && containsName(t.purpose, e.number))));
    return found.length === 1 ? found[0] : undefined;
  };
  const twin = (t: T) => all.some((o) => o.id !== t.id && o.cents === t.cents && o.account === t.account && alike(o.name, t.name) && Math.abs(days(o, t)) <= maxDays);
  /** Zuerst, was zu keinem Beleg gehört. Zuletzt eine zugeordnete Zahlung, von der die Rückzahlung nur ein Teil wäre: Da passt nicht einmal der Betrag. */
  const rank = (t: T, back: T) => (t.state === 'assigned' ? (size(back) < size(t) ? 3 : 2) : matched.has(t.id) ? 1 : 0);

  // Erst gehört zu jeder Rückzahlung die beste Zahlung, dann zählt, was der Nutzer meint. Sonst bekäme eine fremde Zahlung die Rückzahlung, nur weil der Betrag passt.
  // An einer Rücklastschrift steht manchmal nur die Bank. Dann muss der Betrag genau stimmen.
  const plans = all.filter(waiting).flatMap((back): ReturnPlan<T>[] => {
    const isChargeback = chargeback(`${said} ${text(back)}`);
    const options = all.flatMap((first): ReturnPlan<T>[] => {
      const gap = days(first, back), extra = size(back) - size(first);
      if (first.account !== back.account || Math.sign(first.cents) === Math.sign(back.cents) || gap < 0 || gap > maxDays || !(related(first, back) || (extra === 0 && chargeback(text(back))))) return [];
      const plan = { first, back, feeCents: 0, twice: twin(first), chargeback: isChargeback };
      if (extra === 0) return first.state === 'partial' ? [] : [plan];
      if (extra > 0) return first.state !== 'partial' && back.cents < 0 && extra <= maxFeeCents && isChargeback ? [{ ...plan, feeCents: extra }] : [];
      if (first.state === 'assigned') return [plan];
      if (first.state === 'partial') return Math.abs(first.openCents ?? 0) === size(back) ? [plan] : [];
      const voucher = voucherFor(first, size(back));
      return voucher ? [{ ...plan, voucher }] : [];
    });
    return options.sort((a, b) => Number(related(b.first, back)) - Number(related(a.first, back)) || rank(a.first, back) - rank(b.first, back) || days(a.first, back) - days(b.first, back)).slice(0, 1)
      .filter(({ first }) => (fits(first) || fits(back)) && named(size(first), size(back), Math.abs(size(first) - size(back))));
  });
  if (plans.length === 1) return { plan: plans[0]! };
  if (plans.length > 1) return { choose: plans.map((p) => p.back!) };

  const paid = all.filter((t) => waiting(t) && fits(t));
  const alone = tooMuch(said) ? paid.flatMap((first) => { const voucher = voucherFor(first); return voucher ? [{ first, voucher, feeCents: 0, twice: false, chargeback: false }] : []; })
    : double(said) ? paid.filter((t) => !matched.has(t.id) && named(size(t)) && twin(t)).map((first) => ({ first, feeCents: 0, twice: true, chargeback: false })) : [];
  if (alone.length === 1) return { plan: alone[0]! };
  if (alone.length > 1) return { choose: alone.map((p) => p.first) };
  return { no: 'Ich finde keine Zahlung und keine Rückzahlung, die dazu passen. Nenn mir bitte den Namen, der am Umsatz steht, und den Betrag. Fehlt der Umsatz noch in Lexware, hol erst die neuesten Umsätze von der Bank.' };
}

/** Ob der zurückgezahlte Teil schon früher auf „Durchlaufende Posten“ gebucht wurde. `was` nennt die Zuordnungen so, wie Lexware sie zeigt. */
export const alreadyPassed = (was: string[], { first, back }: ReturnPlan): boolean => was.some((w) => w.startsWith(passAccount) && fold(w).endsWith(fold(euro(Math.min(size(first), back ? size(back) : size(first))))));

export const describeLine = (t: BankLine): string => `${german(t.date)}, ${t.name}: ${euro(t.cents)}`;
