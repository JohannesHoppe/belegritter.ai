import type { BankLine } from './bankFile.ts';
import { german } from './day.ts';
import { euro } from './decide.ts';

/** Geld, das zwischen eigenen Konten unterwegs ist. Bei PayPal verbucht Lexware es nicht von selbst. */
export const transitAccount = 'Geldtransit';

/** Eine Seite einer Umbuchung. `partner` ist der Umsatz auf dem anderen Konto. */
export interface Transit { kind: 'category'; category: typeof transitAccount; partner: string; sure: boolean; message: string }

type Movement = BankLine & { id: string; account: string; state: string };

const service = /paypal/i;
/** So nennt PayPal die Bewegungen vom und zum Bankkonto. */
const between = /Bankgutschrift auf PayPal-Konto|eingeleitete Abbuchung|Allgemeine Abbuchung/i;
/** Eine Überweisung über das Wochenende braucht so lange. */
const maxDays = 5;
const apart = (a: BankLine, b: BankLine) => Math.abs(Date.parse(a.date) - Date.parse(b.date)) / 86_400_000;

/**
 * Findet Auszahlungen von PayPal und Einzüge dorthin: derselbe Betrag einmal hin und einmal her, auf dem PayPal-Konto und auf einem anderen, wo PayPal genannt ist.
 * Ohne Gegenstück in Lexware ist es keine Umbuchung, sondern eine bezahlte Rechnung. Schlüssel ist die Kennung des Umsatzes.
 */
export function findTransit(all: Movement[]): Map<string, Transit> {
  const inside = all.filter((t) => service.test(t.account));
  const outside = all.filter((t) => !service.test(t.account) && service.test(`${t.name} | ${t.purpose}`));
  const pair = (a: Movement, b: Movement) => a.cents === -b.cents && apart(a, b) <= maxDays;
  const found = new Map<string, Transit>();
  for (const own of inside) {
    const others = outside.filter((o) => pair(own, o));
    const [bank] = others;
    if (!bank || others.length > 1 || inside.filter((i) => pair(i, bank)).length > 1) continue;
    if (![own, bank].every((t) => t.state !== 'partial')) continue;
    // Ein gleicher Betrag kann auch Zufall sein. Sicher ist es erst, wenn PayPal selbst von einer Bankbewegung spricht.
    const sure = between.test(own.purpose) && own.state !== 'assigned' && bank.state !== 'assigned';
    const what = own.cents < 0 ? 'Auszahlung von PayPal auf dein Konto' : 'Einzug von deinem Konto zu PayPal';
    for (const [t, other] of [[own, bank], [bank, own]] as const) {
      found.set(t.id, { kind: 'category', category: transitAccount, partner: other.id, sure, message: `${what}: Das Gegenstück über ${euro(other.cents)} steht am ${german(other.date)} auf „${other.account}“.${sure ? '' : ' Stimmt das?'}` });
    }
  }
  return found;
}
