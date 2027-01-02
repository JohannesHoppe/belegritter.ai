import { applyItems, atPlaces, type NamedItemsWish } from '../core/applyItems.ts';
import { positionsTotal, type Position } from '../core/changeItems.ts';
import { euro } from '../core/decide.ts';
import { itemCents, salesTotals, taxShares, type Discount } from '../core/salesDraft.ts';

export interface LineItem { type: string; name: string; description?: string; id?: string; quantity?: number; unitName?: string; lineItemAmount?: number; optional?: boolean; alternative?: boolean }
export interface PricedItem extends LineItem { unitPrice?: { currency: string; netAmount?: number; grossAmount?: number; taxRatePercentage: number }; discountPercentage?: number }
export interface FullSales {
  voucherStatus: string; voucherNumber?: string; voucherDate: string; language?: string; title?: string; address: { name?: string; city?: string }; lineItems: PricedItem[]; taxConditions: { taxType: string }; paymentConditions?: object; closingInvoice?: boolean; introduction?: string; remark?: string; shippingConditions?: { shippingType?: string; shippingDate?: string; shippingEndDate?: string | null };
  totalPrice: { currency: string; totalGrossAmount: number; totalDiscountAbsolute?: number; totalDiscountPercentage?: number };
}

const numbers = new Intl.NumberFormat('de-DE');
/** Lexware kennt je Einheit nur ein Wort. Andere Einheiten, auch eigene, bleiben, wie sie sind. */
const plurals: Readonly<Record<string, string>> = { Stunde: 'Stunden', Tag: 'Tage', Woche: 'Wochen', Monat: 'Monate', Jahr: 'Jahre', Minute: 'Minuten', Termin: 'Termine', Karte: 'Karten', Portion: 'Portionen', Palette: 'Paletten', Rolle: 'Rollen', Flasche: 'Flaschen', Nacht: 'Nächte', Person: 'Personen', Sitzung: 'Sitzungen', Behandlung: 'Behandlungen', Fahrt: 'Fahrten' };
const unitFor = ({ quantity = 1, unitName = '' }: LineItem) => quantity === 1 ? unitName : plurals[unitName] ?? unitName;
/** Menge und Name ohne Preis. */
export const itemAmount = (i: LineItem) => `${numbers.format(i.quantity ?? 1)} ${unitFor(i)} ${i.name}`.replace(/ +/g, ' ');
/** Die Positionen, wie der Nutzer sie liest. */
export const itemLines = (items: LineItem[]): string[] => items.filter((i) => i.type !== 'text').map((i) => `${itemAmount(i)}: ${euro(Math.round((i.lineItemAmount ?? 0) * 100))}`);

/** Die Positionen mit Preis, so wie Lexware sie liefert. `known` heißt: Belegritter rechnet dieselbe Summe aus. */
export function positionsIn({ lineItems, taxConditions: { taxType }, totalPrice }: Pick<FullSales, 'lineItems' | 'taxConditions' | 'totalPrice'>) {
  const net = taxType !== 'gross', amount = net ? 'netAmount' as const : 'grossAmount' as const, priced = lineItems.filter((i) => i.type !== 'text');
  const before = priced.map((i): Position => ({ name: i.name, quantity: i.quantity ?? 1, unit: i.unitName ?? 'Stück', unitCents: Math.round((i.unitPrice?.[amount] ?? 0) * 100), discountPercent: i.discountPercentage ?? 0, taxPercent: i.unitPrice?.taxRatePercentage ?? 0 }));
  const old: Discount = totalPrice.totalDiscountPercentage ? { percent: totalPrice.totalDiscountPercentage } : { cents: Math.round((totalPrice.totalDiscountAbsolute ?? 0) * 100) };
  return { net, amount, priced, before, old, known: positionsTotal(before, net, old) === Math.round(totalPrice.totalGrossAmount * 100) };
}

const rebateLine = (d: Discount): string[] => d.percent ? [`Rabatt auf alles: ${numbers.format(d.percent)} %`] : d.cents ? [`Rabatt auf alles: ${euro(d.cents)}`] : [];

/** Was unter die Positionen gehört: Rabatt, Netto und die Steuer je Satz. Ohne diese Zeilen hielte man die Preise für brutto oder wunderte sich über die höhere Summe. */
export function totalLines(items: Position[], taxType: string, discount: Discount = {}): string[] {
  const rebate = rebateLine(discount);
  // Bei allen anderen Arten, etwa § 13b oder steuerfrei, steht auf dem Beleg keine Umsatzsteuer.
  if (taxType !== 'net' && taxType !== 'gross') return rebate;
  const tax = { type: taxType, percent: 0 } as const, free = items.filter((i) => i.taxPercent === 0).map((i) => i.name).join(', ');
  const shares = taxShares(items, tax, discount).filter((s) => s.cents !== 0).map((s) => `${numbers.format(s.percent)} % Umsatzsteuer: ${euro(s.cents)}`).join(', ');
  if (!shares) return [...rebate, 'Darin ist keine Umsatzsteuer'];
  return [...rebate, taxType === 'net' ? `Netto ${euro(salesTotals(items, tax, discount).netCents)}, dazu ${shares}` : `Die Preise sind brutto, darin ${shares}`, ...(free ? [`Ohne Umsatzsteuer: ${free}`] : [])];
}
/** Dasselbe für einen Beleg aus Lexware. Kommt die eigene Rechnung auf eine andere Summe, nennt er nur den Rabatt und keine Beträge. */
export function totalsIn(sales: Pick<FullSales, 'lineItems' | 'taxConditions' | 'totalPrice'>): string[] {
  const { before, old, known } = positionsIn(sales), { taxType } = sales.taxConditions;
  return known ? totalLines(before, taxType, old) : [...rebateLine(old), ...(taxType === 'net' ? ['Die Preise sind netto, in der Summe steckt die Umsatzsteuer'] : taxType === 'gross' ? ['Die Preise sind brutto'] : [])];
}

/** Wendet die Änderungen an und rechnet die neue Summe aus. */
export function withChanges(sales: Pick<FullSales, 'lineItems' | 'taxConditions' | 'totalPrice'>, wish: NamedItemsWish): Pick<FullSales, 'lineItems' | 'totalPrice'> & { said: string[] } {
  const { lineItems, totalPrice } = sales, { net, amount, priced, before, old, known } = positionsIn(sales);
  // Trifft die Rechnung schon die alte Summe nicht, stimmte die neue auch nicht.
  if (!known) throw new Error('Die Summe dieses Belegs kann ich nicht nachrechnen, deshalb ändere ich darin nichts. Leg ihn ohne die Änderung an und pass den Entwurf dann in Lexware an.');
  const placed = atPlaces(before, wish), changed = 'why' in placed ? placed : applyItems(before, placed);
  if ('why' in changed) throw new Error(changed.why);
  const discount = changed.discount ?? old, grossCents = positionsTotal([...changed.items.filter((i) => i !== undefined), ...changed.added], net, discount);
  if (grossCents <= 0) throw new Error('Danach bliebe nichts zu bezahlen.');
  const kept = lineItems.flatMap((i): PricedItem[] => {
    const at = priced.indexOf(i), now = changed.items[at];
    if (at < 0) return [i];
    if (!now) return [];
    const same = now.unitCents === before[at]!.unitCents;
    return [{ ...i, quantity: now.quantity, discountPercentage: now.discountPercent ?? 0, lineItemAmount: itemCents(now) / 100, ...(same ? {} : { unitPrice: { currency: 'EUR', [amount]: now.unitCents / 100, taxRatePercentage: now.taxPercent } }) }];
  });
  // Ein Hinweis am Schluss bleibt am Schluss.
  const end = kept.findLastIndex((i) => i.type !== 'text') + 1;
  return {
    said: changed.said, totalPrice: { currency: totalPrice.currency, totalGrossAmount: grossCents / 100, ...(discount.percent ? { totalDiscountPercentage: discount.percent } : discount.cents ? { totalDiscountAbsolute: discount.cents / 100 } : {}) },
    lineItems: [...kept.slice(0, end), ...changed.added.map(({ name, quantity, unit, unitCents, taxPercent }, n) => ({ type: 'custom', name, quantity, unitName: unit, discountPercentage: 0, lineItemAmount: itemCents(changed.added[n]!) / 100, unitPrice: { currency: 'EUR', [amount]: unitCents / 100, taxRatePercentage: taxPercent } })), ...kept.slice(end)],
  };
}
