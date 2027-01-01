import { isAside, type Contact, type Entry, type Taxed } from '../core/books.ts';
import { german } from '../core/day.ts';
import type { PublicApi } from './publicApi.ts';
import { cents } from '../core/decide.ts';

/** Nur dieser Teil des Zugangs: Was hier steht, kann in Lexware nichts verändern. */
export type Reader = Pick<PublicApi, 'get'>;

interface Page<T> { content: T[]; last: boolean }
interface ListedVoucher {
  id: string; voucherType: string; voucherStatus: string; voucherNumber?: string; voucherDate?: string; createdDate: string; updatedDate?: string; dueDate?: string;
  contactName?: string; totalAmount?: number; openAmount?: number | null; archived: boolean;
}
export interface ListedContact { id: string; archived: boolean; roles?: { customer?: { number?: number }; vendor?: { number?: number } }; company?: { name: string; vatRegistrationId?: string; contactPersons?: { firstName?: string; lastName?: string }[] }; person?: { firstName?: string; lastName: string }; addresses?: { billing?: { countryCode?: string; zip?: string; city?: string }[] } }

export const contactName = (c: ListedContact) => c.company?.name ?? [c.person?.firstName, c.person?.lastName].filter(Boolean).join(' ');

export async function all<T>(api: Reader, path: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 0; ; page++) {
    const { content, last } = await api.get<Page<T>>(`${path}&page=${page}`);
    items.push(...content);
    if (last || content.length === 0) return items;
  }
}

const pageSize = 250, searchPages = 10_000 / pageSize;

/** Die ganze Belegliste. Lexware nennt Tage mit deutscher Zeitzone, deshalb genügen die ersten zehn Zeichen. */
export async function readEntries(api: Reader): Promise<Entry[]> {
  const listed: ListedVoucher[] = [];
  for (let from = ''; ;) {
    let complete = false;
    for (let page = 0; page < searchPages && !complete; page++) {
      const { content, last } = await api.get<Page<ListedVoucher>>(`/voucherlist?voucherType=any&voucherStatus=any&size=${pageSize}&sort=createdDate,ASC${from && `&createdDateFrom=${from}`}&page=${page}`);
      listed.push(...content);
      complete = content.length === 0 || (last && !(page === searchPages - 1 && content.length === pageSize));
    }
    if (complete) break;
    // Weiter als 10.000 Einträge reicht keine Suche. Die nächste beginnt am Tag des letzten Belegs.
    const next = listed.at(-1)!.createdDate.slice(0, 10);
    if (next === from) throw new Error(`Am ${german(next)} sind in Lexware zu viele Belege auf einmal entstanden. So viele kann ich nicht lesen.`);
    from = next;
  }
  // Kommt während des Blätterns ein Beleg hinzu, kann sich eine Seite verschieben.
  const unique = [...new Map(listed.map((v) => [v.id, v])).values()];
  return unique.map((v) => ({
    id: v.id, type: v.voucherType, status: v.voucherStatus, name: v.contactName ?? '', created: v.createdDate.slice(0, 10), grossCents: cents(v.totalAmount ?? 0),
    ...(v.updatedDate ? { updated: v.updatedDate } : {}), ...(v.voucherNumber ? { number: v.voucherNumber } : {}), ...(v.voucherDate ? { date: v.voucherDate.slice(0, 10) } : {}), ...(v.dueDate ? { due: v.dueDate.slice(0, 10) } : {}),
    ...(typeof v.openAmount === 'number' ? { openCents: cents(v.openAmount) } : {}),
  }));
}

/**
 * Die Belegliste hinkt nach einer Buchung bis zu einer Minute hinterher, der Beleg selbst nicht.
 * Was laut `booked` schon gebucht ist und dort noch als ungeprüft steht, wird deshalb einzeln nachgelesen.
 */
export async function catchUp(api: Reader, entries: Entry[], booked: (id: string) => boolean): Promise<Entry[]> {
  const result: Entry[] = [];
  for (const entry of entries) {
    if (entry.status !== 'unchecked' || !booked(entry.id)) { result.push(entry); continue; }
    const { voucherStatus, voucherNumber, voucherDate, contactName, totalGrossAmount } = await api.get<{ voucherStatus: string; voucherNumber?: string; voucherDate?: string; contactName?: string; totalGrossAmount: number }>(`/vouchers/${entry.id}`);
    const { openAmount } = await api.get<{ openAmount: number }>(`/payments/${entry.id}`);
    result.push({
      ...entry, status: voucherStatus, grossCents: cents(totalGrossAmount), openCents: cents(openAmount),
      ...(voucherNumber ? { number: voucherNumber } : {}), ...(voucherDate ? { date: voucherDate.slice(0, 10) } : {}), ...(contactName ? { name: contactName } : {}),
    });
  }
  return result;
}

/** Belege mit Datei, die seit einem Zeitpunkt entstanden sind, gleich in welchem Stand. Eigene Rechnungen gehören nicht dazu. */
export async function readCreatedSince(api: Reader, since: Date): Promise<{ id: string; at: Date }[]> {
  const found = new Map<string, Date>();
  for (let page = 0; ; page++) {
    const { content, last } = await api.get<Page<ListedVoucher>>(`/voucherlist?voucherType=any&voucherStatus=any&size=250&sort=createdDate,DESC&page=${page}`);
    for (const v of content) if (/^(purchase|sales)/.test(v.voucherType) && new Date(v.createdDate) >= since) found.set(v.id, new Date(v.createdDate));
    if (last || content.length === 0 || new Date(content.at(-1)!.createdDate) < since) return [...found].map(([id, at]) => ({ id, at }));
  }
}

export async function readContacts(api: Reader): Promise<Contact[]> {
  const listed = await all<ListedContact>(api, '/contacts?size=250');
  return listed.filter((c) => !c.archived).map((c) => ({
    id: c.id, name: contactName(c),
    ...(c.company?.vatRegistrationId ? { vatId: c.company.vatRegistrationId } : {}),
  }));
}

export interface Customer { id: string; name: string; /** Land der Rechnungsadresse, etwa DE. Ohne Rechnungsadresse fehlt es. */ country?: string }

export async function readCustomers(api: Reader): Promise<Customer[]> {
  const listed = await all<ListedContact>(api, '/contacts?customer=true&size=250');
  return listed.filter((c) => !c.archived).map((c) => {
    const country = c.addresses?.billing?.[0]?.countryCode;
    return { id: c.id, name: contactName(c), ...(country ? { country } : {}) };
  });
}

/** Der Name zu jeder Kategorie-ID. */
export const categoryNames = async (api: Reader): Promise<Map<string, string>> => new Map((await api.get<{ id: string; name: string }[]>('/posting-categories')).map((c) => [c.id, c.name]));

/** Namen der Kategorien für Ausgaben, so wie das Konto sie führt. */
export async function readCategories(api: Reader): Promise<string[]> {
  return (await api.get<{ name: string; type: string }[]>('/posting-categories')).filter((c) => c.type === 'outgo').map((c) => c.name);
}

/** Rechnungen aus Lexware selbst liegen nicht bei den erfassten Belegen, sondern je Art an einer eigenen Stelle. */
export const documents: Partial<Record<string, string>> = { invoice: 'invoices', downpaymentinvoice: 'down-payment-invoices', creditnote: 'credit-notes' };

interface Priced { totalPrice: { totalTaxAmount?: number }; closingInvoice?: boolean; claimedGrossAmount?: number | null; downPaymentDeductions?: { receivedTaxAmount?: number }[] | null }

/** Die Belegliste nennt keine Steuer. Jeder Beleg kostet deshalb eine Anfrage, rund zwei je Sekunde. */
export async function readTaxCents(api: Reader, entries: Entry[]): Promise<Map<string, Taxed>> {
  const result = new Map<string, Taxed>();
  const recorded = entries.some((e) => !documents[e.type]);
  const aside = new Set(recorded ? (await api.get<{ id: string; name: string }[]>('/posting-categories')).filter((c) => isAside(c.name)).map((c) => c.id) : []);
  for (const { id, type, grossCents } of entries) {
    const resource = documents[type];
    if (!resource) {
      const { totalTaxAmount, taxType, voucherItems = [] } = await api.get<{ totalTaxAmount?: number; taxType?: string; voucherItems?: { amount: number; taxAmount?: number; categoryId: string }[] }>(`/vouchers/${id}`);
      const asideCents = voucherItems.filter((i) => aside.has(i.categoryId)).reduce((sum, i) => sum + cents(i.amount) + (taxType === 'net' ? cents(i.taxAmount ?? 0) : 0), 0);
      if (typeof totalTaxAmount === 'number') result.set(id, { taxCents: cents(totalTaxAmount), ...(asideCents !== 0 ? { asideCents } : {}) });
      continue;
    }
    const { totalPrice, closingInvoice, claimedGrossAmount, downPaymentDeductions } = await api.get<Priced>(`/${resource}/${id}`);
    if (typeof totalPrice.totalTaxAmount !== 'number') continue;
    const taxCents = cents(totalPrice.totalTaxAmount);
    if (!closingInvoice || typeof claimedGrossAmount !== 'number') { result.set(id, { taxCents }); continue; }
    // Die Schlussrechnung nennt die ganze Leistung, die Abschläge sind aber schon einzeln gezählt.
    result.set(id, { taxCents: taxCents - cents((downPaymentDeductions ?? []).reduce((sum, d) => sum + (d.receivedTaxAmount ?? 0), 0)), advanceCents: Math.max(0, grossCents - cents(claimedGrossAmount)) });
  }
  return result;
}
