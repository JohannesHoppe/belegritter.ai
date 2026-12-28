import type { PaymentTerms, Performed } from '../core/salesDraft.ts';
import { explain } from '../core/words.ts';
import type { Entry } from '../core/books.ts';
import { originsOf, type Origin, type Target } from '../core/carryForward.ts';
import type { NamedItemsWish } from '../core/applyItems.ts';
import { euro } from '../core/decide.ts';
import { recent, type Logbook, type Outcome, type Trigger } from '../storage/logbook.ts';
import type { Booked } from './bookVoucher.ts';
import { certainlyNot, noon, paymentConditions as conditionsOf, serviceAt, type PublicApi } from './publicApi.ts';
import { itemAmount, itemLines, totalsIn, withChanges, type FullSales } from './salesItems.ts';

interface Related { id: string; voucherNumber?: string; voucherType: string }
interface Sales {
  voucherStatus: string; voucherNumber: string; language?: string; address: { contactId?: string; name: string }; lineItems: FullSales['lineItems']; taxConditions: FullSales['taxConditions']; paymentConditions?: object;
  totalPrice?: FullSales['totalPrice']; relatedVouchers?: Related[];
}
/** Der Beleg, aus dem ein anderer entsteht. */
export interface Source { id: string; type: Origin }
/** Was im neuen Beleg anders sein soll als in dem davor. */
export interface Differs extends /** Bei Rechnung und Lieferschein, sonst ohne Wirkung. */ Performed { changes?: NamedItemsWish; /** Fehlt es, gilt das Zahlungsziel aus dem Beleg davor. */ terms?: PaymentTerms }
/** Was in dem neuen Beleg stehen wird, so wie es der Nutzer vor dem Ja sieht. */
export interface SourceView { number: string; customer: string; grossCents: number; lines: string[]; /** Rabatt, Netto und Steuer. Ein Lieferschein nennt sie nicht. */ totals: string[]; /** Was anders ist als im Beleg davor. */ said: string[]; /** Es steht keine Umsatzsteuer darauf, weil der Betrieb keine ausweist. */ vatfree?: true }

const paths = { quotation: 'quotations', orderconfirmation: 'order-confirmations', invoice: 'invoices', deliverynote: 'delivery-notes' } as const;
/** So heißt der Beleg in einem Satz. */
export const saleNames = {
  quotation: { the: 'das Angebot', from: 'aus dem Angebot', at: 'Am Angebot', to: 'Zum Angebot' }, orderconfirmation: { the: 'die Auftragsbestätigung', from: 'aus der Auftragsbestätigung', at: 'An der Auftragsbestätigung', to: 'Zur Auftragsbestätigung' },
  invoice: { the: 'die Rechnung', from: 'aus der Rechnung', at: 'An der Rechnung', to: 'Zur Rechnung' }, deliverynote: { the: 'den Lieferschein', from: 'aus dem Lieferschein', at: 'Am Lieferschein', to: 'Zum Lieferschein' },
} as const;
const none = { invoice: 'keine Rechnung', orderconfirmation: 'keine Auftragsbestätigung', deliverynote: 'keinen Lieferschein' } as const;
const kinds = { invoice: 'invoice', orderconfirmation: 'orderConfirmation', deliverynote: 'deliveryNote' } as const;
const ready: Record<Origin, string[]> = { quotation: ['open', 'accepted'], orderconfirmation: ['open'], invoice: ['open', 'overdue', 'paid', 'paidoff'] };
const relatedOf = (sales: Sales, type: string) => sales.relatedVouchers?.find((v) => v.voucherType === type);

/** Belege, aus denen das Gewünschte entstehen kann. */
export const sourcesFor = (entries: Entry[], target: Target): Entry[] => entries.filter((e) => originsOf[target].some((o) => o === e.type && ready[o].includes(e.status)));
/** Schon angenommene Angebote zählen nur, wenn nichts anderes passt. */
export function openFirst(found: Entry[]): Entry[] {
  const open = found.filter((e) => e.status !== 'accepted');
  return open.length > 0 ? open : found;
}

/** Alle Belege desselben Vorgangs. Vom Angebot führt der Weg zur Rechnung manchmal über die Auftragsbestätigung, und Lexware nennt nur die nächsten Nachbarn. */
async function family(api: Pick<PublicApi, 'get'>, sales: Sales): Promise<Related[]> {
  const found = [...(sales.relatedVouchers ?? [])];
  for (const { id, voucherType } of sales.relatedVouchers ?? []) {
    if (voucherType === 'quotation' || voucherType === 'orderconfirmation' || voucherType === 'invoice') found.push(...((await api.get<Sales>(`/${paths[voucherType]}/${id}`)).relatedVouchers ?? []));
  }
  return found;
}

/** Lexware legte ohne Weiteres einen zweiten Folgebeleg an. Deshalb sieht Belegritter vorher selbst nach. */
async function readSource(api: Pick<PublicApi, 'get'>, { id, type }: Source, target: Target, { changes }: Differs = {}): Promise<Sales & Pick<FullSales, 'totalPrice'> & { grossCents: number; said: string[] }> {
  const refuse = (why: string): never => { throw new Error(`${saleNames[type].from.replace('aus', 'Aus')} mache ich ${none[target]}: ${why}`); };
  const sales = await api.get<Sales>(`/${paths[type]}/${id}`), all = await family(api, sales), existing = all.find((v) => v.voucherType === target);
  if (existing) refuse(`In Lexware gibt es dazu schon ${existing.voucherNumber ? `${saleNames[target].the} ${existing.voucherNumber}` : { invoice: 'eine Rechnung', orderconfirmation: 'eine Auftragsbestätigung', deliverynote: 'einen Lieferschein' }[target]}.`);
  // Über die Public API entstünde eine gewöhnliche Rechnung über den ganzen Betrag, und der Kunde zahlte den Abschlag doppelt.
  if (target === 'invoice' && all.some((v) => v.voucherType === 'downpaymentinvoice')) refuse(`Dazu gibt es schon einen Abschlag. Sag: Schreib die Schlussrechnung zu ${sales.voucherNumber}.`);
  if (!ready[type].includes(sales.voucherStatus)) refuse('In Lexware ist das noch ein Entwurf, storniert oder abgelehnt.');
  if (!sales.totalPrice || sales.totalPrice.currency !== 'EUR') refuse('Der Betrag lautet nicht auf Euro.');
  // Welche davon der Kunde will, weiß nur der Nutzer. Lexware nimmt solche Angebote hier auch nicht an.
  if (sales.lineItems.some((i) => i.optional || i.alternative)) refuse('Darin stehen Positionen zur Wahl. Wandle es bitte in Lexware um.');
  const totalPrice = sales.totalPrice!, changed = changes ? withChanges({ ...sales, totalPrice }, changes) : { totalPrice, said: [] };
  return { ...sales, ...changed, grossCents: Math.round(changed.totalPrice.totalGrossAmount * 100) };
}

export async function viewSource(api: Pick<PublicApi, 'get'>, source: Source, target: Target, differs: Differs = {}): Promise<SourceView> {
  const sales = await readSource(api, source, target, differs);
  const { voucherNumber, address, lineItems, taxConditions, grossCents, said } = sales;
  return { number: voucherNumber, customer: address.name, grossCents, totals: target === 'deliverynote' ? [] : totalsIn(sales), lines: target === 'deliverynote' ? lineItems.filter((i) => i.type !== 'text').map(itemAmount) : itemLines(lineItems), said, ...(taxConditions.taxType === 'vatfree' ? { vatfree: true as const } : {}) };
}

/** Der neue Beleg mit denselben Positionen. Rechnungen übernehmen auch Rabatt und Zahlungsbedingungen, ein Lieferschein nennt keine Preise. */
function bodyFor(target: Target, type: Origin, { address, language, lineItems, taxConditions, paymentConditions, totalPrice, voucherNumber }: Sales, today: string, { serviceDay = today, serviceUntil, terms }: Differs = {}): object {
  const common = { voucherDate: noon(today), ...(language ? { language } : {}), address, taxConditions };
  if (target === 'deliverynote') {
    // Mit einer Gesamtsumme lehnt Lexware den Lieferschein ab.
    return { ...common, title: 'Lieferschein', introduction: `${saleNames[type].to} ${voucherNumber}`, shippingConditions: { shippingType: 'delivery', shippingDate: noon(serviceDay) }, lineItems: lineItems.map(({ type: kind, id, name, description, quantity, unitName }) => ({ type: kind, ...(id ? { id } : {}), name, ...(description ? { description } : {}), ...(kind === 'text' ? {} : { quantity, unitName }) })) };
  }
  const { totalDiscountAbsolute, totalDiscountPercentage } = totalPrice!;
  return {
    ...common, title: target === 'invoice' ? 'Rechnung' : 'Auftragsbestätigung', ...(target === 'orderconfirmation' ? { introduction: `${saleNames[type].to} ${voucherNumber}` } : {}), lineItems, ...(terms ? { paymentConditions: conditionsOf(terms) } : paymentConditions ? { paymentConditions } : {}),
    // Wann geliefert wird, steht bei der Auftragsbestätigung noch nicht fest.
    shippingConditions: target === 'invoice' ? serviceAt(serviceDay, serviceUntil) : { shippingType: 'none' },
    totalPrice: { currency: 'EUR', ...(totalDiscountPercentage ? { totalDiscountPercentage } : totalDiscountAbsolute ? { totalDiscountAbsolute } : {}) },
  };
}

export interface Carried extends Booked { /** Der neue Beleg. */ id?: string; number?: string }

/**
 * Führt einen Beleg weiter. Eine Rechnung entsteht als Entwurf. Auftragsbestätigung und Lieferschein sind gleich fertig, denn als Entwurf lassen sie sich weder verschicken noch herunterladen.
 * Hat sich die Summe seit der Frage geändert, geschieht nichts. Solange ein früherer Versuch ungeklärt ist, geht kein zweiter hinaus.
 */
export async function carryForward(api: Pick<PublicApi, 'get' | 'post'>, logbook: Logbook, { source, target, grossCents, differs = {}, today, trigger }: { source: Source; target: Target; grossCents: number; differs?: Differs; today: string; trigger: Trigger }, now = Date.now()): Promise<Carried> {
  // Gibt es den Folgebeleg schon, endet es hier.
  const sales = await readSource(api, source, target, differs), salesKind = kinds[target], { address } = sales, { the, at } = saleNames[source.type];
  if (sales.grossCents !== grossCents) throw new Error(`In Lexware hat sich ${the} inzwischen geändert. Frag mich bitte noch einmal.`);
  for (const earlier of logbook.unresolvedSales().filter((e) => e.quoteId === source.id && e.salesKind === salesKind)) {
    if (recent(earlier, now)) throw new Error('Beim letzten Versuch blieb offen, ob es geklappt hat. Lexware zeigt es manchmal erst nach einigen Minuten. Versuch es in zehn Minuten noch einmal.');
    logbook.conclude(earlier.id, 'failed', `Nachträglich geprüft. ${at} steht ${none[target]}.`.replace('keinen Lieferschein', 'kein Lieferschein'));
  }
  const entry = logbook.intend({ salesKind, quoteId: source.id, contactId: address.contactId ?? '', grossCents, subject: target === 'deliverynote' ? address.name : `${address.name}, ${euro(grossCents)}`, trigger, reason: `${saleNames[source.type].from.replace('aus', 'Aus')} ${sales.voucherNumber}.${sales.said.length > 0 ? ` Anders als dort: ${sales.said.join('; ')}.` : ''}` });
  let problem: unknown;
  try {
    await api.post(`/${paths[target]}?precedingSalesVoucherId=${source.id}${target === 'invoice' ? '' : '&finalize=true'}`, bodyFor(target, source.type, sales, today, differs));
  } catch (error) {
    problem = error;
  }
  // Eine klare Absage heißt: nicht angelegt. Bei Zeitüberschreitung kann der Beleg noch nachkommen.
  const refused = certainlyNot(problem);
  const { outcome, detail, ...made } = await lookUp(api, source, target, sales, refused);
  const why = [problem === undefined ? '' : explain(problem), detail].filter(Boolean).join(' ');
  return logbook.finish(entry, { entry, outcome, detail: why, ...made });
}

/** Am Ausgangsbeleg steht, ob der neue angekommen ist, auch wenn die Antwort verloren ging. */
async function lookUp(api: Pick<PublicApi, 'get'>, source: Source, target: Target, { grossCents, lineItems }: Sales & { grossCents: number }, refused: boolean): Promise<{ outcome: Outcome; detail: string; id?: string; number?: string }> {
  try {
    const made = relatedOf(await api.get<Sales>(`/${paths[source.type]}/${source.id}`), target);
    if (!made && refused) return { outcome: 'failed', detail: '' };
    if (!made) return { outcome: 'unclear', detail: `${saleNames[source.type].at} steht nichts davon. Sieh bitte in Lexware nach, bevor du es noch einmal versuchst.` };
    const now = await api.get<Sales>(`/${paths[target]}/${made.id}`), cents = Math.round((now.totalPrice?.totalGrossAmount ?? 0) * 100);
    const problems = [
      now.voucherStatus === (target === 'invoice' ? 'draft' : 'open') ? '' : target === 'invoice' ? 'Die Rechnung ist kein Entwurf.' : 'Lexware hat den Beleg nicht fertiggestellt.',
      target === 'deliverynote' ? (now.lineItems.length === lineItems.length ? '' : 'Im Lieferschein fehlen Positionen.') : cents === grossCents ? '' : `Darin stehen ${euro(cents)} statt ${euro(grossCents)}.`,
    ].filter(Boolean);
    const known = { id: made.id, ...(now.voucherNumber ? { number: now.voucherNumber } : {}) };
    return problems.length === 0 ? { outcome: 'done', detail: '', ...known } : { outcome: 'unclear', detail: `${problems.join(' ')} Sieh es dir dort bitte an.`, ...known };
  } catch (error) {
    return { outcome: 'unclear', detail: `Nachsehen gescheitert: ${explain(error)}` };
  }
}
