import { explain } from '../core/words.ts';
import type { Entry } from '../core/books.ts';
import { euro } from '../core/decide.ts';
import { recent, type Logbook, type Outcome, type Trigger } from '../storage/logbook.ts';
import type { Booked } from './bookVoucher.ts';
import { LexwareError, noon, type PublicApi } from './publicApi.ts';

export interface LineItem { type: string; name: string; quantity?: number; unitName?: string; lineItemAmount?: number; optional?: boolean; alternative?: boolean }
interface Quote {
  voucherStatus: string; voucherNumber: string; language?: string; address: { contactId?: string; name: string }; lineItems: LineItem[]; taxConditions: object; paymentConditions?: object;
  totalPrice: { currency: string; totalGrossAmount: number; totalDiscountAbsolute?: number; totalDiscountPercentage?: number }; relatedVouchers?: { id: string; voucherNumber?: string; voucherType: string }[];
}
/** Was in der Rechnung stehen wird, so wie es der Nutzer vor dem Ja sieht. */
export interface QuoteView { number: string; customer: string; grossCents: number; lines: string[] }

const numbers = new Intl.NumberFormat('de-DE');
/** Die Positionen, wie der Nutzer sie liest. */
export const itemLines = (items: LineItem[]): string[] => items.filter((i) => i.type !== 'text').map((i) => `${numbers.format(i.quantity ?? 1)} ${i.unitName ?? ''} ${i.name}: ${euro(Math.round((i.lineItemAmount ?? 0) * 100))}`.replace(/ +/g, ' '));
const invoiceOf = (quote: Quote) => quote.relatedVouchers?.find((v) => v.voucherType === 'invoice');

/** Angebote, aus denen eine Rechnung werden könnte. Schon angenommene zählen nur, wenn kein anderes mehr offen ist. */
export function quotesToInvoice(entries: Entry[]): Entry[] {
  const quotes = (status: string) => entries.filter((e) => e.type === 'quotation' && e.status === status);
  const open = quotes('open');
  return open.length > 0 ? open : quotes('accepted');
}

async function readQuote(api: Pick<PublicApi, 'get'>, id: string): Promise<Quote> {
  const refuse = (why: string): never => { throw new Error(`Aus diesem Angebot mache ich keine Rechnung: ${why}`); };
  const quote = await api.get<Quote>(`/quotations/${id}`);
  const existing = invoiceOf(quote);
  if (existing) refuse(`In Lexware gibt es dazu schon ${existing.voucherNumber ? `die Rechnung ${existing.voucherNumber}` : 'eine Rechnung'}.`);
  // Über die Public API entstünde eine gewöhnliche Rechnung über den ganzen Betrag, und der Kunde zahlte den Abschlag doppelt.
  if (quote.relatedVouchers?.some((v) => v.voucherType === 'downpaymentinvoice')) refuse(`Dazu gibt es schon einen Abschlag. Sag: Schreib die Schlussrechnung zu ${quote.voucherNumber}.`);
  if (!['open', 'accepted'].includes(quote.voucherStatus)) refuse('Es ist noch ein Entwurf oder wurde abgelehnt.');
  if (quote.totalPrice.currency !== 'EUR') refuse('Es lautet nicht auf Euro.');
  // Welche davon der Kunde will, weiß nur der Nutzer. Lexware nimmt solche Angebote hier auch nicht an.
  if (quote.lineItems.some((i) => i.optional || i.alternative)) refuse('Es enthält Positionen zur Wahl. Wandle es bitte in Lexware um.');
  return quote;
}

export async function viewQuote(api: Pick<PublicApi, 'get'>, id: string): Promise<QuoteView> {
  const { voucherNumber, address, lineItems, totalPrice } = await readQuote(api, id);
  return {
    number: voucherNumber, customer: address.name, grossCents: Math.round(totalPrice.totalGrossAmount * 100),
    lines: itemLines(lineItems),
  };
}

/**
 * Legt zu einem Angebot die Rechnung als Entwurf an, mit denselben Positionen, Preisen und Zahlungsbedingungen. Lexware verknüpft beide und führt das Angebot danach als angenommen.
 * Hat sich die Summe seit der Frage geändert, geschieht nichts. Solange ein früherer Versuch ungeklärt ist, geht kein zweiter hinaus.
 */
export async function createInvoiceFromQuote(api: Pick<PublicApi, 'get' | 'post'>, logbook: Logbook, { quoteId, grossCents, today, trigger }: { quoteId: string; grossCents: number; today: string; trigger: Trigger }, now = Date.now()): Promise<Booked> {
  // Steht am Angebot schon eine Rechnung, endet es hier.
  const quote = await readQuote(api, quoteId);
  const { address, language, lineItems, taxConditions, paymentConditions, totalPrice: { totalDiscountAbsolute, totalDiscountPercentage } } = quote;
  if (Math.round(quote.totalPrice.totalGrossAmount * 100) !== grossCents) throw new Error('Das Angebot hat sich inzwischen geändert. Frag mich bitte noch einmal.');
  for (const earlier of logbook.unresolvedSales().filter((e) => e.quoteId === quoteId)) {
    if (recent(earlier, now)) throw new Error('Beim letzten Versuch blieb offen, ob es geklappt hat. Lexware zeigt es manchmal erst nach einigen Minuten. Versuch es in zehn Minuten noch einmal.');
    logbook.conclude(earlier.id, 'failed', 'Nachträglich geprüft. Am Angebot steht keine Rechnung.');
  }
  const entry = logbook.intend({ salesKind: 'invoice', quoteId, contactId: address.contactId ?? '', grossCents, subject: `${address.name}, ${euro(grossCents)}`, trigger, reason: `Aus dem Angebot ${quote.voucherNumber}.` });
  let problem: unknown;
  try {
    await api.post(`/invoices?precedingSalesVoucherId=${quoteId}`, {
      voucherDate: noon(today), title: 'Rechnung', ...(language ? { language } : {}), address, lineItems, taxConditions, ...(paymentConditions ? { paymentConditions } : {}), shippingConditions: { shippingType: 'service', shippingDate: noon(today) },
      totalPrice: { currency: 'EUR', ...(totalDiscountPercentage ? { totalDiscountPercentage } : totalDiscountAbsolute ? { totalDiscountAbsolute } : {}) },
    });
  } catch (error) {
    problem = error;
  }
  // Eine klare Absage heißt: nicht angelegt. Bei Zeitüberschreitung kann die Rechnung noch nachkommen.
  const refused = problem instanceof LexwareError && problem.status < 500;
  const { outcome, detail } = await lookUp(api, quoteId, grossCents, refused);
  const why = [problem instanceof Error ? problem.message : '', detail].filter(Boolean).join(' ');
  logbook.conclude(entry, outcome, why);
  return { entry, outcome, detail: why };
}

/** Am Angebot steht, ob die Rechnung angekommen ist, auch wenn die Antwort verloren ging. */
async function lookUp(api: Pick<PublicApi, 'get'>, quoteId: string, grossCents: number, refused: boolean): Promise<{ outcome: Outcome; detail: string }> {
  try {
    const invoice = invoiceOf(await api.get<Quote>(`/quotations/${quoteId}`));
    if (!invoice && refused) return { outcome: 'failed', detail: '' };
    if (!invoice) return { outcome: 'unclear', detail: 'Am Angebot steht keine Rechnung. Sieh bitte in Lexware bei den Entwürfen nach, bevor du es noch einmal versuchst.' };
    const { voucherStatus, totalPrice } = await api.get<Quote>(`/invoices/${invoice.id}`);
    const cents = Math.round(totalPrice.totalGrossAmount * 100);
    const problems = [voucherStatus === 'draft' ? '' : 'Sie ist kein Entwurf.', cents === grossCents ? '' : `In der Rechnung stehen ${euro(cents)} statt ${euro(grossCents)}.`].filter(Boolean);
    return problems.length === 0 ? { outcome: 'done', detail: '' } : { outcome: 'unclear', detail: `${problems.join(' ')} Sieh sie dir dort bitte an.` };
  } catch (error) {
    return { outcome: 'unclear', detail: `Nachsehen gescheitert: ${explain(error)}` };
  }
}
