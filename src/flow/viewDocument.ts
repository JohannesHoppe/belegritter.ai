import { german } from '../core/day.ts';
import { euro, owesTax, storedAmount } from '../core/decide.ts';
import { discountCents, itemCents } from '../core/salesDraft.ts';
import type { Entry } from '../core/books.ts';
import { isXml } from '../documents/xmlText.ts';
import type { PublicApi } from '../lexware/publicApi.ts';
import { documents } from '../lexware/readBooks.ts';
import { itemAmount, totalsIn, type FullSales } from '../lexware/salesItems.ts';

type Api = Pick<PublicApi, 'get' | 'download'>;
export interface Share { category: string; grossCents: number; taxPercent: number; owed?: true }
export interface ViewedFile { bytes: Uint8Array; type: string }

const types: Record<string, string> = {
  invoice: 'Rechnung', downpaymentinvoice: 'Abschlagsrechnung', creditnote: 'Gutschrift an einen Kunden', quotation: 'Angebot', orderconfirmation: 'Auftragsbestätigung', deliverynote: 'Lieferschein',
  salesinvoice: 'Einnahme', salescreditnote: 'Minderung einer Einnahme', purchaseinvoice: 'Ausgabe', purchasecreditnote: 'Minderung einer Ausgabe',
};
const states: Record<string, string> = {
  draft: 'Entwurf', open: 'offen', overdue: 'überfällig', paid: 'bezahlt', paidoff: 'verrechnet', voided: 'storniert', transferred: 'überwiesen', sepadebit: 'wird abgebucht', accepted: 'angenommen', rejected: 'abgelehnt', unchecked: 'noch nicht gebucht', blank: 'leer',
};
export const typeName = (type: string): string => types[type] ?? 'Beleg';
export const stateName = (status: string): string => states[status] ?? status;

/** Was in Lexware geschrieben ist, liegt je Art an einer eigenen Stelle. */
const written: Partial<Record<string, string>> = { ...documents, quotation: 'quotations', orderconfirmation: 'order-confirmations', deliverynote: 'delivery-notes' };

export const documentLabel = (e: Entry): string => [e.name || 'Ohne Namen', e.number && `Nr. ${e.number}`, e.date && german(e.date), e.grossCents > 0 && storedAmount(e)].filter(Boolean).join(', ');

/** Was auf einem Beleg an einen Kunden steht, mit Menge und Einzelpreis. Bei Belegen von Lieferanten nichts, dort zählt der Text der Datei. */
export async function readSold(api: Pick<Api, 'get'>, { id, type }: Entry): Promise<string[]> {
  if (!written[type]) return [];
  const sales = await api.get<FullSales>(`/${written[type]}/${id}`);
  return [...sales.lineItems.filter((i) => i.type !== 'text').map((i) => {
    const each = i.unitPrice?.[sales.taxConditions.taxType === 'gross' ? 'grossAmount' : 'netAmount'];
    return `Position: ${itemAmount(i)}${each === undefined ? '' : `, je ${euro(Math.round(each * 100))}`}`;
  }), ...totalsIn(sales)];
}

/** Nur die Dateien, mit höchstens einem Abruf. Für die vielen kleinen Vorschaubilder zählt jeder. */
export async function readFiles(api: Pick<Api, 'get'>, { id, type, status }: Entry): Promise<string[]> {
  if (written[type]) return status === 'draft' ? [] : [id];
  return (await api.get<{ files?: string[] }>(`/vouchers/${id}`)).files ?? [];
}

/** Was in einem Entwurf steht. Beträge in Cent, die Summen rechnet Lexware. */
export interface DraftPreview {
  draft: string; kind: 'invoice' | 'quotation'; customer: string; prices: 'net' | 'gross' | 'vatfree'; date: string; serviceDay?: string; serviceUntil?: string; /** Warum keine Umsatzsteuer darauf steht, in den Worten von Lexware. */ taxNote?: string; terms?: string; validUntil?: string; introduction?: string; remark?: string;
  items: { name: string; description?: string; quantity: number; unit: string; unitCents: number; discountPercent?: number; taxPercent?: number; cents: number }[];
  discount?: { percent?: number; cents: number }; taxes: { percent: number; cents: number }[]; netCents: number; taxCents: number; grossCents: number;
}
interface WrittenDraft {
  voucherDate: string; expirationDate?: string; shippingConditions?: { shippingDate?: string; shippingEndDate?: string | null }; introduction?: string; remark?: string; address: { name?: string }; taxConditions: { taxType: string; taxTypeNote?: string | null }; paymentConditions?: { paymentTermLabel?: string };
  lineItems: { type: string; name: string; description?: string; quantity?: number; unitName?: string; discountPercentage?: number; optional?: boolean; alternative?: boolean; unitPrice?: { netAmount?: number; grossAmount?: number; taxRatePercentage: number } }[];
  totalPrice: { currency: string; totalNetAmount: number; totalGrossAmount: number; totalTaxAmount: number; totalDiscountPercentage?: number; totalDiscountAbsolute?: number }; taxAmounts?: { taxRatePercentage: number; taxAmount: number }[];
}

/** Rechnungen und Angebote mit Steuerregeln, die Belegritter nicht kennt, zeigt er lieber gar nicht als falsch. */
async function previewDraft(api: Pick<Api, 'get'>, { id, type, name }: Entry): Promise<DraftPreview | undefined> {
  if (type !== 'invoice' && type !== 'quotation') return undefined;
  const d = await api.get<WrittenDraft>(`/${written[type]}/${id}`), { taxType: prices } = d.taxConditions, cents = (amount: number) => Math.round(amount * 100), day = (at: string) => at.slice(0, 10);
  if (d.totalPrice.currency !== 'EUR' || (prices !== 'net' && prices !== 'gross' && prices !== 'vatfree') || d.lineItems.some((i) => i.optional || i.alternative)) return undefined;
  // Zeilen nur mit Text haben keinen Preis.
  const priced = d.lineItems.filter((i) => i.unitPrice !== undefined), rates = new Set(priced.map((i) => i.unitPrice!.taxRatePercentage));
  const items = priced.map(({ name, description, quantity = 1, unitName = 'Stück', discountPercentage: discountPercent, unitPrice }) => {
    const item = { name, quantity, unit: unitName, unitCents: cents((prices === 'gross' ? unitPrice!.grossAmount : unitPrice!.netAmount) ?? 0), ...(discountPercent ? { discountPercent } : {}) };
    return { ...item, ...(description ? { description } : {}), ...(rates.size > 1 ? { taxPercent: unitPrice!.taxRatePercentage } : {}), cents: itemCents(item) };
  });
  const { totalDiscountPercentage: percent, totalDiscountAbsolute: absolute } = d.totalPrice, off = percent ? { percent } : absolute ? { cents: cents(absolute) } : undefined;
  return {
    draft: id, kind: type, customer: d.address.name ?? name, prices, date: day(d.voucherDate), items, ...(off ? { discount: { ...off, cents: discountCents(items, off) } } : {}),
    ...(type === 'invoice' && d.shippingConditions?.shippingDate ? { serviceDay: day(d.shippingConditions.shippingDate), ...(d.shippingConditions.shippingEndDate ? { serviceUntil: day(d.shippingConditions.shippingEndDate) } : {}) } : {}), ...(d.taxConditions.taxTypeNote ? { taxNote: d.taxConditions.taxTypeNote } : {}), ...(d.paymentConditions?.paymentTermLabel ? { terms: d.paymentConditions.paymentTermLabel } : {}), ...(type === 'quotation' && d.expirationDate ? { validUntil: day(d.expirationDate) } : {}),
    ...(d.introduction ? { introduction: d.introduction } : {}), ...(d.remark ? { remark: d.remark } : {}),
    taxes: (d.taxAmounts ?? []).filter((t) => t.taxAmount !== 0).map((t) => ({ percent: t.taxRatePercentage, cents: cents(t.taxAmount) })), netCents: cents(d.totalPrice.totalNetAmount), taxCents: cents(d.totalPrice.totalTaxAmount), grossCents: cents(d.totalPrice.totalGrossAmount),
  };
}

/** Dateien und Aufteilung eines Belegs. `files` sind die Kennungen für `readFileOf`. */
export async function readDetails(api: Api, entry: Entry): Promise<{ files: string[]; shares: Share[]; why?: string; preview?: DraftPreview }> {
  const { id, type, status } = entry;
  const preview = status === 'draft' ? await previewDraft(api, entry) : undefined;
  if (preview) return { files: [], shares: [], preview };
  if (written[type]) return status === 'draft' ? { files: [], shares: [], why: 'Das ist noch ein Entwurf. Ein fertiges Blatt gibt es in Lexware erst, wenn er abgeschlossen ist.' } : { files: [id], shares: [] };
  const { files = [], voucherItems = [], taxType } = await api.get<{ files?: string[]; taxType?: string; voucherItems?: { amount: number; taxAmount?: number; taxRatePercent: number; categoryId: string }[] }>(`/vouchers/${id}`);
  const names = voucherItems.length > 0 ? new Map((await api.get<{ id: string; name: string }[]>('/posting-categories')).map((c) => [c.id, c.name])) : new Map<string, string>();
  const nameOf = (id: string) => names.get(id) ?? 'Unbekannte Kategorie';
  const shares = voucherItems.map((i) => ({ category: nameOf(i.categoryId), grossCents: Math.round((i.amount + (taxType === 'net' ? i.taxAmount ?? 0 : 0)) * 100), taxPercent: i.taxRatePercent, ...(owesTax(nameOf(i.categoryId)) ? { owed: true as const } : {}) }));
  return { files, shares, ...(files.length === 0 ? { why: 'An diesem Beleg hängt in Lexware keine Datei.' } : {}) };
}

const kinds: [string, number[]][] = [['application/pdf', [0x25, 0x50, 0x44, 0x46]], ['image/jpeg', [0xff, 0xd8, 0xff]], ['image/png', [0x89, 0x50, 0x4e, 0x47]]];

/** Eine Datei zum Ansehen. Die Art bestimmt ihr Inhalt, denn was ein Lieferant schickt, darf sich nicht als etwas anderes ausgeben. Eine XRechnung zeigt Lexware als PDF. */
export async function readFileOf(api: Api, { type }: Entry, file: string): Promise<ViewedFile> {
  const resource = written[type];
  let bytes = await api.download(file, resource);
  if (isXml(bytes)) bytes = await api.download(file, resource, 'application/pdf');
  const kind = kinds.find(([, start]) => start.every((b, i) => bytes[i] === b));
  if (!kind) throw new Error('Diese Datei kann ich nicht anzeigen. Öffne den Beleg bitte in Lexware.');
  return { bytes, type: kind[0] };
}
