/** Eine Rechnung oder ein Angebot, so wie der Satz des Nutzers es nennt. */
/** Bezeichnung und Beschreibung einer Position oder eines Hinweises. */
export interface ItemText { name: string; description?: string }
/** Die Texte eines Belegs. `items` ist so lang wie die Liste der Positionen samt Hinweisen. */
export interface SalesTexts { introduction?: string; remark?: string; items?: ItemText[] }

export interface SalesWish {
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
export interface SalesItem { name: string; /** Steht klein unter der Bezeichnung, etwa eine Agenda. */ description?: string; quantity: number; unit: string; unitCents: number; discountPercent?: number }
/** `vatfree`: Der Betrieb weist als Kleinunternehmer keine Umsatzsteuer aus. */
export interface SalesTax { type: 'net' | 'gross' | 'vatfree'; percent: 0 | 7 | 19 }
export interface SalesTotals { netCents: number; taxCents: number; grossCents: number }

export const itemCents = ({ quantity, unitCents, discountPercent = 0 }: SalesItem) => Math.round((quantity * unitCents * (100 - discountPercent)) / 100);
/** Wie viel der Rabatt auf die Summe ausmacht. */
export const discountCents = (items: SalesItem[], { percent, cents = 0 }: Discount = {}) => (percent === undefined ? cents : Math.round((items.reduce((total, item) => total + itemCents(item), 0) * percent) / 100));

export function salesTotals(items: SalesItem[], { type, percent }: SalesTax, discount?: Discount): SalesTotals {
  const sum = items.reduce((total, item) => total + itemCents(item), 0) - discountCents(items, discount);
  if (type === 'gross') {
    const netCents = Math.round(sum / (1 + percent / 100));
    return { netCents, taxCents: sum - netCents, grossCents: sum };
  }
  const taxCents = Math.round((sum * percent) / 100);
  return { netCents: sum, taxCents, grossCents: sum + taxCents };
}

/** Welche Umsatzsteuer gilt, nach dem Satz und den Einstellungen des Betriebs. */
export function salesTax({ prices, taxPercent }: Pick<SalesWish, 'prices' | 'taxPercent'>, company: { smallBusiness?: boolean; taxType?: string }): SalesTax {
  if (company.smallBusiness || company.taxType === 'vatfree') {
    if (taxPercent !== undefined) throw new Error('In Lexware ist eingestellt, dass du keine Umsatzsteuer ausweist. Lass den Steuersatz weg.');
    return { type: 'vatfree', percent: 0 };
  }
  return { type: prices ?? (company.taxType === 'gross' ? 'gross' : 'net'), percent: taxPercent ?? 19 };
}
