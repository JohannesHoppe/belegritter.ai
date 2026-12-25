import type { BankLine } from './bankFile.ts';
import { german } from './day.ts';
import { euro } from './decide.ts';
import { containsName, fold } from './rules.ts';

/** Geld, das zwischen eigenen Konten unterwegs ist. Von selbst verbucht Lexware es nur zwischen Girokonten. */
export const transitAccount = 'Geldtransit';

/** Eine Seite einer Umbuchung. `partner` ist der Umsatz auf dem anderen Konto. */
export interface Transit { kind: 'category'; category: typeof transitAccount; partner: string; sure: boolean; message: string }

type Movement = BankLine & { id: string; account: string; state: string };

const service = /paypal/i;
/** So nennt PayPal die Bewegungen vom und zum Bankkonto. */
const between = /Bankgutschrift auf PayPal-Konto|eingeleitete Abbuchung|Allgemeine Abbuchung/i;
const moving = /(?<!\p{L})(umbuchung|uebertrag|umschichtung|geldtransit|ruecklage|sparkonto|tagesgeld|kreditkarten?(abrechnung|ausgleich|rechnung))/u;
/** Eine Überweisung über das Wochenende braucht so lange. */
const maxDays = 5;
export const near = (a: { date: string }, b: { date: string }): boolean => Math.abs(Date.parse(a.date) - Date.parse(b.date)) / 86_400_000 <= maxDays;
const opposite = (a: Movement, b: Movement) => a.account !== b.account && a.cents === -b.cents && near(a, b);

/** Eine der beiden Seiten ist PayPal, und auf der anderen steht PayPal als Name oder Zweck. */
const viaService = (own: Movement, bank: Movement) => service.test(own.account) && !service.test(bank.account) && service.test(`${bank.name} | ${bank.purpose}`);
/** Derselbe Betrag hin und her kann Zufall sein. Erst der eigene Name, das andere Konto oder ein Wort wie „Umbuchung“ spricht für eigenes Geld. */
function speaksOf(line: Movement, other: Movement, ownName: string): boolean {
  const text = fold(`${line.name} | ${line.purpose}`);
  return moving.test(text) || text.includes(fold(other.account)) || (ownName !== '' && containsName(line.name, ownName));
}

/**
 * Findet Umbuchungen zwischen eigenen Konten: derselbe Betrag einmal hin und einmal her, auf zwei Konten in Lexware.
 * Ohne Gegenstück in Lexware ist es keine Umbuchung, sondern eine bezahlte Rechnung. Schlüssel ist die Kennung des Umsatzes.
 */
export function findTransit(all: Movement[], ownName = ''): Map<string, Transit> {
  const pairs = all.filter((t) => t.cents < 0).flatMap((from) => all.filter((to) => opposite(from, to) && (viaService(from, to) || viaService(to, from) || speaksOf(from, to, ownName) || speaksOf(to, from, ownName))).map((to) => [from, to] as const));
  const times = (id: string) => pairs.filter((p) => p.some((t) => t.id === id)).length;
  const found = new Map<string, Transit>();
  for (const [from, to] of pairs) {
    if (times(from.id) > 1 || times(to.id) > 1 || from.state === 'partial' || to.state === 'partial') continue;
    const out = viaService(from, to), own = out ? from : viaService(to, from) ? to : undefined;
    // Sicher ist es erst, wenn PayPal selbst von einer Bankbewegung spricht. Ein Konto auf den eigenen Namen kann auch privat sein.
    const sure = own !== undefined && between.test(own.purpose) && from.state !== 'assigned' && to.state !== 'assigned';
    const what = !own ? `Umbuchung von „${from.account}“ auf „${to.account}“` : out ? 'Auszahlung von PayPal auf dein Konto' : 'Einzug von deinem Konto zu PayPal';
    for (const [t, other] of [[from, to], [to, from]] as const) {
      found.set(t.id, { kind: 'category', category: transitAccount, partner: other.id, sure, message: `${what}: Das Gegenstück über ${euro(other.cents)} steht am ${german(other.date)} auf „${other.account}“.${sure ? '' : ' Stimmt das?'}` });
    }
  }
  return found;
}

/** Sagt der Nutzer selbst, dass es eine Umbuchung war, genügt der Betrag. Bei mehreren zählt die nächstgelegene, wenn es nur eine davon gibt. */
export function otherSide<T extends Movement>(all: T[], line: T): T | undefined {
  const gap = (t: T) => Math.abs(Date.parse(t.date) - Date.parse(line.date));
  const fits = all.filter((t) => opposite(line, t) && t.state !== 'partial' && t.state !== 'assigned').sort((a, b) => gap(a) - gap(b));
  return fits[1] && gap(fits[0]!) === gap(fits[1]) ? undefined : fits[0];
}

/** Bargeld zwischen Bank und Kasse. `out`: vom Konto in die Kasse. */
export function cashMove(text: string): { cash: boolean; withdrawn: boolean; direction?: 'out' | 'in' } {
  const has = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})`, 'iu').test(text);
  const cash = has('kasse|barkasse|wechselgeld|kassenbuch'), withdrawn = has('abgehoben|abheb|geldautomat|bankautomat|automaten');
  const paidIn = has('eingezahlt|einzahl|aus der (?:bar)?kasse|zur bank|auf die bank');
  return { cash, withdrawn, ...(withdrawn || has('in (?:die|meine|unsere) (?:bar)?kasse') ? { direction: 'out' as const } : paidIn ? { direction: 'in' as const } : {}) };
}
