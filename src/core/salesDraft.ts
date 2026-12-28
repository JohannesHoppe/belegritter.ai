import { isTaxFree, type TaxSettings } from './taxFree.ts';

/** Eine Rechnung oder ein Angebot, so wie der Satz des Nutzers es nennt. */
/** Bezeichnung und Beschreibung einer Position oder eines Hinweises. */
export interface ItemText { name: string; description?: string }
/** Die Texte eines Belegs. `items` ist so lang wie die Liste der Positionen samt Hinweisen. */
export interface SalesTexts { introduction?: string; remark?: string; items?: ItemText[] }

/** Wann geliefert oder geleistet wurde. `serviceUntil` ist der letzte Tag, wenn es mehrere waren. */
export interface Performed { serviceDay?: string; serviceUntil?: string }
/** Ein Zeitraum aus einem einzigen Tag ist ein Tag. */
export function performed(from: string | undefined, until: string | undefined): Performed {
  if (until !== undefined && from === undefined) throw new Error('Zum letzten Tag der Leistung fehlt der erste.');
  if (until !== undefined && until < from!) throw new Error('Der letzte Tag der Leistung liegt vor dem ersten.');
  return { ...(from === undefined ? {} : { serviceDay: from }), ...(until === undefined || until === from ? {} : { serviceUntil: until }) };
}

/** Wann der Kunde zahlt, in Tagen ab dem Rechnungsdatum. 0 heißt sofort. */
export interface PaymentTerms { days: number; discount?: { percent: number; days: number } }
const inDays = (days: number) => (days === 1 ? 'in einem Tag' : `in ${days} Tagen`);
/** So steht es auf dem Beleg. Lexware setzt keinen eigenen Text ein und nimmt Bedingungen ohne Text nicht an. */
export const termsText = ({ days, discount }: PaymentTerms): string => (days === 0 ? 'Zahlbar sofort ohne Abzug' : discount ? `Bei Zahlung ${inDays(discount.days)} ${new Intl.NumberFormat('de-DE').format(discount.percent)} % Skonto, sonst zahlbar ${inDays(days)} ohne Abzug` : `Zahlbar ${inDays(days)} ohne Abzug`);
export function paymentTerms(days: number | undefined, discount?: { percent: number; days: number }): { terms?: PaymentTerms } {
  if (days === undefined) {
    if (discount) throw new Error('Zum Skonto fehlt das Zahlungsziel: Bis wann ist der volle Betrag fällig?');
    return {};
  }
  if (discount && !(discount.percent > 0 && discount.percent < 100)) throw new Error('Der Skontosatz muss zwischen 0 und 100 Prozent liegen.');
  if (discount && !(discount.days > 0 && discount.days < days)) throw new Error('Die Frist für das Skonto muss kürzer sein als das Zahlungsziel.');
  return { terms: { days, ...(discount ? { discount } : {}) } };
}

export interface SalesWish extends Performed {
  /** Fehlt es, gilt, was in Lexware für den Betrieb oder den Kunden eingestellt ist. */
  terms?: PaymentTerms;
  kind: 'invoice' | 'quotation'; customer: string; items: SalesItem[];
  /** Nur wenn der Satz es sagt. Sonst gilt, was in Lexware eingestellt ist. */
  prices?: 'net' | 'gross'; taxPercent?: 7 | 19;
  /** Rabatt auf die Summe aller Positionen. */
  discount?: Discount;
  /** Ohne eigene Texte gelten die Vorgaben aus Lexware. */
  introduction?: string; remark?: string;
}
/** Ein Anteil oder ein fester Betrag, nie beides. */
export interface Discount { percent?: number; cents?: number }
export interface SalesItem { name: string; /** Steht klein unter der Bezeichnung, etwa eine Agenda. */ description?: string; quantity: number; unit: string; unitCents: number; discountPercent?: number; /** Fehlt er, gilt der Satz des ganzen Belegs. */ taxPercent?: number }
/** `vatfree`: Der Betrieb weist keine Umsatzsteuer aus. */
export interface SalesTax { type: 'net' | 'gross' | 'vatfree'; percent: 0 | 7 | 19 }
export interface TaxShare { percent: number; cents: number }
export interface SalesTotals { netCents: number; taxCents: number; grossCents: number }

/** Kommazahlen lassen einen winzigen Rest übrig: 0,7 mal 54,95 € ergäbe sonst einen Cent zu wenig. */
export const itemCents = ({ quantity, unitCents, discountPercent = 0 }: SalesItem) => Math.round(Number(((quantity * unitCents * (100 - discountPercent)) / 100).toFixed(6)));
/** Wie viel der Rabatt auf die Summe ausmacht. */
export const discountCents = (items: SalesItem[], { percent, cents = 0 }: Discount = {}) => (percent === undefined ? cents : Math.round((items.reduce((total, item) => total + itemCents(item), 0) * percent) / 100));

/** Die Umsatzsteuer je Satz. Gerundet wird wie in Lexware: erst der Rabatt, dann die Steuer je Satz. */
export function taxShares(items: SalesItem[], { type, percent }: SalesTax, discount?: Discount): TaxShare[] {
  if (type === 'vatfree') return [];
  const sum = items.reduce((total, item) => total + itemCents(item), 0), left = sum - discountCents(items, discount), rateOf = (i: SalesItem) => i.taxPercent ?? percent;
  return [...new Set(items.map(rateOf))].sort((a, b) => b - a).map((rate) => {
    const at = items.filter((i) => rateOf(i) === rate).reduce((total, i) => total + itemCents(i), 0) * left, whole = sum || 1;
    return { percent: rate, cents: type === 'gross' ? Math.round(at / whole) - Math.round((at * 100) / (whole * (100 + rate))) : Math.round((at * rate) / (whole * 100)) };
  });
}

export function salesTotals(items: SalesItem[], tax: SalesTax, discount?: Discount): SalesTotals {
  const sum = items.reduce((total, item) => total + itemCents(item), 0) - discountCents(items, discount), taxCents = taxShares(items, tax, discount).reduce((total, s) => total + s.cents, 0);
  return tax.type === 'gross' ? { netCents: sum - taxCents, taxCents, grossCents: sum } : { netCents: sum, taxCents, grossCents: sum + taxCents };
}

/** Welche Umsatzsteuer gilt, nach dem Satz und den Einstellungen des Betriebs. */
export function salesTax({ prices, taxPercent }: Pick<SalesWish, 'prices' | 'taxPercent'>, company: TaxSettings): SalesTax {
  if (isTaxFree(company)) {
    if (taxPercent !== undefined) throw new Error('In Lexware ist eingestellt, dass du keine Umsatzsteuer ausweist. Lass den Steuersatz weg.');
    return { type: 'vatfree', percent: 0 };
  }
  return { type: prices ?? (company.taxType === 'gross' ? 'gross' : 'net'), percent: taxPercent ?? 19 };
}
