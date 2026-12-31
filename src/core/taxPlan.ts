import type { Entry } from './books.ts';
import { taxName, type LateItem } from './late.ts';
import type { DueTax } from './taxNotices.ts';
import { workingDay } from './filingDay.ts';
import { shiftDay } from './period.ts';
import { isTaxOffice, taxes } from './withoutReceipt.ts';

/** Die beiden Steuern, die Finanzamt und Gemeinde per Bescheid im Voraus verlangen. */
export type PlannedTax = 'income' | 'trade';
/** Wer die Umsatzsteuer-Voranmeldung abgibt: die Kanzlei, der Nutzer in Lexware oder der Nutzer bei ELSTER. `none`: Das Finanzamt hat den Betrieb davon befreit (§ 18 Abs. 2 S. 3 UStG). */
export type Filer = 'advisor' | 'lexware' | 'elster' | 'none';
/** `paid` sagt der Nutzer selbst, etwa weil er vom Privatkonto gezahlt hat. */
export interface Rate { tax: PlannedTax; /** JJJJ-MM-TT */ day: string; cents: number; paid?: true | undefined }
export interface TaxPlan { rates: Rate[]; filer?: Filer | undefined; /** Bis zu diesem Tag im Monat will die Kanzlei die Daten des Vormonats. */ handoverDay?: number | undefined }
const billed = (r: Rate, open: Entry[]) => open.some((e) => e.grossCents === r.cents && isTaxOffice({ name: e.name, purpose: '' }) && e.due?.slice(0, 7) === r.day.slice(0, 7));
/** `unknown`: Der Tag ist vorbei, aber so neue Umsätze kennt der Belegritter noch nicht. */
export type RateState = 'paid' | 'late' | 'unknown' | 'open';
/** `debited`: Das Geld ist abgebucht, aber die Zahlung hängt noch an keinem Beleg und an keiner Kategorie. */
export type RatedRate = Rate & { state: RateState; debited?: true };

/** § 37 Abs. 1 EStG und § 19 Abs. 1 GewStG. */
const usualDays: Record<PlannedTax, string[]> = { income: ['03-10', '06-10', '09-10', '12-10'], trade: ['02-15', '05-15', '08-15', '11-15'] };
/** Die vier Termine eines Jahres. Am Wochenende und an Feiertagen gilt der nächste Werktag. */
export const rateDays = (tax: PlannedTax, year: string): string[] => usualDays[tax].map((day) => workingDay(`${year}-${day}`));

/** So lange vor dem Termin zählt eine Zahlung schon für ihn. Eine Rate liegt mindestens drei Monate nach der vorigen. */
const earlyDays = 30;
type Line = { name: string; purpose: string; date: string; cents: number; state?: string };

/** Sieht nach, welche Raten bezahlt sind. Jede Zahlung gilt für eine Rate, die älteste zuerst. `knownUntil` ist der Tag des jüngsten bekannten Umsatzes. */
export function rateStates({ rates }: TaxPlan, lines: Line[], entries: Entry[], today: string, knownUntil?: string): RatedRate[] {
  const used = new Set<Line>(), taken = new Set<string>();
  return rates.toSorted((a, b) => a.day.localeCompare(b.day)).map((rate) => {
    if (rate.paid) return { ...rate, state: 'paid' as const };
    const from = shiftDay(rate.day, -earlyDays), other = taxes[rate.tax === 'income' ? 'trade' : 'income'].word;
    const line = lines.find((l) => !used.has(l) && l.cents === -rate.cents && l.date >= from && l.date <= today && (isTaxOffice(l) || taxes[rate.tax].word.test(l.purpose.toLowerCase())) && !other.test(l.purpose.toLowerCase()));
    if (line) { used.add(line); return { ...rate, state: 'paid' as const, ...(line.state === undefined || line.state === 'assigned' ? {} : { debited: true as const }) }; }
    const bill = entries.find((e) => !taken.has(e.id) && e.type === 'purchaseinvoice' && ['paid', 'paidoff'].includes(e.status) && e.grossCents === rate.cents && isTaxOffice({ name: e.name, purpose: '' }) && Math.abs(Date.parse((e.due ?? e.date ?? e.created).slice(0, 10)) - Date.parse(rate.day)) <= earlyDays * 86_400_000);
    if (bill) { taken.add(bill.id); return { ...rate, state: 'paid' as const }; }
    return { ...rate, state: rate.day >= today ? 'open' as const : knownUntil !== undefined && knownUntil > rate.day ? 'late' as const : 'unknown' as const };
  });
}

/** So lange vor dem Termin schlägt er den Beleg vor. Dann steht er schon da, wenn das Finanzamt abbucht. */
const receiptDays = 14;
/** Zu welchen Raten ein Beleg in Lexware fehlt. Eine vom Privatkonto bezahlte Einkommensteuer berührt den Betrieb nicht (§ 12 Nr. 3 EStG), die Gewerbesteuer schon. */
export function withoutReceipt(rated: RatedRate[], open: Entry[], today: string): RatedRate[] {
  return rated.filter((r) => r.day <= shiftDay(today, receiptDays) && (r.state === 'late' || r.state === 'open' || r.debited || (r.paid === true && r.tax === 'trade')) && !billed(r, open));
}
/** Woran sich der Belegritter eine Rate merkt. */
export const rateId = ({ tax, day }: Rate): string => `${tax}:${day}`;

export const rateTax = ({ tax }: Rate, company = false): string => (tax === 'trade' ? 'Gewerbesteuer' : company ? 'Körperschaftsteuer' : 'Einkommensteuer');

/** Überfällige Raten für die Übersicht. Gibt es zur selben Rate schon einen offenen Beleg in Lexware, steht der dort und die Rate nicht noch einmal. */
export function lateRates(rated: RatedRate[], open: Entry[], company = false): LateItem[] {
  return rated.filter((r) => r.state === 'late' && !billed(r, open)).map((r) => ({ id: `rate:${r.tax}:${r.day}`, tax: true, what: rateTax(r, company), cents: r.cents, due: r.day, detail: 'Vorauszahlung' }));
}

/** Was an Steuern noch zu zahlen ist: Raten ohne Zahlung und offene Belege vom Finanzamt oder der Gemeinde. Ob eine Rate mit Stand `unknown` bezahlt ist, weiß er nicht und fragt nicht danach. */
export function dueTaxes(rated: RatedRate[], open: Entry[], company = false, textOf: (id: string) => string | undefined = () => undefined): DueTax[] {
  return [
    ...rated.filter((r) => (r.state === 'late' || r.state === 'open') && !billed(r, open)).map((r) => ({ id: `rate:${r.tax}:${r.day}`, name: rateTax(r, company), day: r.day, cents: r.cents })),
    ...open.filter((e) => e.type === 'purchaseinvoice' && e.due && isTaxOffice({ name: e.name, purpose: '' })).map((e) => ({ id: e.id, name: taxName(`${e.number ?? ''} ${textOf(e.id) ?? ''}`), day: e.due!.slice(0, 10), cents: e.openCents ?? e.grossCents ?? 0 })).filter((d) => d.cents > 0).map((d) => (d.name === 'Umsatzsteuer' ? { ...d, vat: true as const } : d)),
  ];
}
