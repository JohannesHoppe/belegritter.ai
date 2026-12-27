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

export interface SalesWish extends Performed {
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
/** `vatfree`: Der Betrieb weist als Kleinunternehmer keine Umsatzsteuer aus. */
export interface SalesTax { type: 'net' | 'gross' | 'vatfree'; percent: 0 | 7 | 19 }
export interface TaxShare { percent: number; cents: number }
export interface SalesTotals { netCents: number; taxCents: number; grossCents: number }

export const itemCents = ({ quantity, unitCents, discountPercent = 0 }: SalesItem) => Math.round((quantity * unitCents * (100 - discountPercent)) / 100);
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
export function salesTax({ prices, taxPercent }: Pick<SalesWish, 'prices' | 'taxPercent'>, company: { smallBusiness?: boolean; taxType?: string }): SalesTax {
  if (company.smallBusiness || company.taxType === 'vatfree') {
    if (taxPercent !== undefined) throw new Error('In Lexware ist eingestellt, dass du keine Umsatzsteuer ausweist. Lass den Steuersatz weg.');
    return { type: 'vatfree', percent: 0 };
  }
  return { type: prices ?? (company.taxType === 'gross' ? 'gross' : 'net'), percent: taxPercent ?? 19 };
}
