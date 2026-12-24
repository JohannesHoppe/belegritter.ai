/** Eine Rechnung oder ein Angebot, so wie der Satz des Nutzers es nennt. */
export interface SalesWish {
  kind: 'invoice' | 'quotation'; customer: string; items: SalesItem[];
  /** Nur wenn der Satz es sagt. Sonst gilt, was in Lexware eingestellt ist. */
  prices?: 'net' | 'gross'; taxPercent?: 7 | 19;
}
export interface SalesItem { name: string; quantity: number; unit: string; unitCents: number }
/** `vatfree`: Der Betrieb weist als Kleinunternehmer keine Umsatzsteuer aus. */
export interface SalesTax { type: 'net' | 'gross' | 'vatfree'; percent: 0 | 7 | 19 }
export interface SalesTotals { netCents: number; taxCents: number; grossCents: number }

export const itemCents = ({ quantity, unitCents }: SalesItem) => Math.round(quantity * unitCents);

export function salesTotals(items: SalesItem[], { type, percent }: SalesTax): SalesTotals {
  const sum = items.reduce((total, item) => total + itemCents(item), 0);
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
