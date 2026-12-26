import { german } from '../core/day.ts';
import { euro, owesTax } from '../core/decide.ts';
import type { Entry } from '../core/books.ts';
import { isXml } from '../documents/xmlText.ts';
import type { PublicApi } from '../lexware/publicApi.ts';
import { documents } from '../lexware/readBooks.ts';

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

export const documentLabel = (e: Entry): string => [e.name || 'Ohne Namen', e.number && `Nr. ${e.number}`, e.date && german(e.date), e.grossCents > 0 && euro(e.grossCents)].filter(Boolean).join(', ');

/** Nur die Dateien, mit höchstens einem Abruf. Für die vielen kleinen Vorschaubilder zählt jeder. */
export async function readFiles(api: Pick<Api, 'get'>, { id, type, status }: Entry): Promise<string[]> {
  if (written[type]) return status === 'draft' ? [] : [id];
  return (await api.get<{ files?: string[] }>(`/vouchers/${id}`)).files ?? [];
}

/** Dateien und Aufteilung eines Belegs. `files` sind die Kennungen für `readFileOf`. */
export async function readDetails(api: Api, { id, type, status }: Entry): Promise<{ files: string[]; shares: Share[]; why?: string }> {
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
