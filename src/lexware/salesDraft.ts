import { isTaxFree, type TaxSettings } from '../core/taxFree.ts';
import type { NamedItemsWish } from '../core/applyItems.ts';
import { explain, wishOf } from '../core/words.ts';
import { euro } from '../core/decide.ts';
import { shiftDay } from '../core/period.ts';
import { containsName, plain } from '../core/rules.ts';
import { positionsTotal, type Position } from '../core/changeItems.ts';
import { itemCents, salesTax, salesTotals, type Discount, type Performed, type SalesTax, type SalesTexts, type SalesTotals, type SalesWish } from '../core/salesDraft.ts';
import { recent, type Logbook, type Trigger } from '../storage/logbook.ts';
import type { Booked } from './bookVoucher.ts';
import { itemLines, totalsIn, withChanges, type FullSales, type PricedItem } from './salesItems.ts';
import { certainlyNot, noon, paymentConditions as conditionsOf, serviceAt, type PublicApi } from './publicApi.ts';
import type { SaleAbroad } from '../core/tripAbroad.ts';
import { readCustomers, type ListedContact } from './readBooks.ts';

/** Alles, was im Entwurf stehen wird. So sieht es der Nutzer, bevor er zustimmt. */
export interface SalesPlan extends Pick<SalesWish, 'kind' | 'items' | 'discount' | 'introduction' | 'remark' | 'serviceDay' | 'serviceUntil' | 'terms'> { contact: { id: string; name: string }; tax: SalesTax; totals: SalesTotals; date: string; /** Nur bei Angeboten. */ validUntil?: string }

const validDays = 30;
const expiry = (today: string) => shiftDay(today, validDays);
const noAddress = (name: string) => `Bei ${name} fehlt in Lexware noch die Anschrift. Ohne sie geht keine Rechnung und kein Angebot. Sag sie mir, etwa so: Die neue Anschrift von ${name} ist Am Wall 3, 12345 Musterstadt.`;
const wording = ({ items, introduction, remark }: { items: { name?: string; description?: string }[]; introduction?: string; remark?: string }) => [...items.flatMap((i) => [i.name, i.description]), introduction, remark].filter(Boolean).join('\n');

export class CustomerAbroad extends Error {
  readonly sale: SaleAbroad;
  constructor(sale: SaleAbroad) {
    super(`${sale.customer} sitzt im Ausland. Dafür gelten eigene Steuerregeln, schreib das bitte direkt in Lexware.`);
    this.sale = sale;
  }
}
const names = { invoice: 'Rechnung', quotation: 'Angebot' };
const paths = { invoice: '/invoices', quotation: '/quotations' };

/** Angebot oder Rechnung, wie sie in Lexware stehen. Fehlt, wenn der Kunde in Deutschland sitzt. */
export async function readSaleAbroad(api: Pick<PublicApi, 'get'>, { id, kind }: { id: string; kind: SalesWish['kind'] }): Promise<SaleAbroad | undefined> {
  const { address, lineItems, introduction, remark, taxConditions } = await api.get<{ taxConditions?: { taxType?: string }; address?: { name?: string; countryCode?: string }; lineItems?: { name?: string; description?: string }[]; introduction?: string; remark?: string }>(`${paths[kind]}/${encodeURIComponent(id)}`);
  if (!address?.name || !address.countryCode || address.countryCode === 'DE') return undefined;
  return { customer: address.name, country: address.countryCode, kind, text: wording({ items: lineItems ?? [], ...(introduction ? { introduction } : {}), ...(remark ? { remark } : {}) }), ...(taxConditions?.taxType === 'intraCommunitySupply' ? { goodsInEu: true } : {}) };
}

/** Sucht den Kunden und rechnet aus, was herauskäme. Liest nur. */
export async function planSales(api: Pick<PublicApi, 'get'>, wish: SalesWish, today: string): Promise<SalesPlan> {
  const company = await api.get<TaxSettings>('/profile');
  const tax = salesTax(wish, company);
  if (tax.type === 'vatfree' && wish.items.some((i) => i.taxPercent)) salesTax({ taxPercent: 19 }, company);
  if (wish.serviceDay && wish.kind === 'quotation') throw new Error('Ein Angebot hat keinen Leistungstag. Schreib ihn bitte in die Einleitung.');
  const customers = await readCustomers(api);
  const exact = customers.filter((c) => plain(c.name) === plain(wish.customer));
  const found = exact.length > 0 ? exact : customers.filter((c) => containsName(c.name, wish.customer));
  const [contact, ...others] = found;
  if (!contact) throw new Error(`Den Kunden „${wish.customer}“ finde ich in Lexware nicht. Schreib den Namen bitte so, wie er dort steht. Ist er neu, sag zuerst: Leg ${wish.customer} als neuen Kunden an.`);
  if (others.length > 0) throw new Error(exact.length > 0 ? `„${wish.customer}“ gibt es in Lexware mehrfach. Räum dort bitte zuerst auf.` : `Welchen Kunden meinst du? In Lexware passen: ${found.slice(0, 5).map((c) => c.name).join(', ')}.`);
  // Die Liste hinkt einer Änderung hinterher, der Kontakt selbst nicht. Die Anschrift kann also gerade erst dazugekommen sein.
  const country = contact.country ?? (await api.get<ListedContact>(`/contacts/${contact.id}`)).addresses?.billing?.[0]?.countryCode;
  if (country === undefined) throw new Error(noAddress(contact.name));
  // Bei Kunden im Ausland gelten andere Steuerregeln. Welche, entscheidet nicht Belegritter.
  if (country !== 'DE') throw new CustomerAbroad({ customer: contact.name, country, kind: wish.kind, text: wording(wish) });
  const totals = salesTotals(wish.items, tax, wish.discount);
  if (totals.grossCents <= 0) throw new Error('Der Rabatt ist so hoch wie die ganze Summe. Es bliebe nichts zu bezahlen.');
  return {
    kind: wish.kind, items: wish.items, ...(wish.discount ? { discount: wish.discount } : {}), ...(wish.introduction ? { introduction: wish.introduction } : {}), ...(wish.remark ? { remark: wish.remark } : {}), ...(wish.terms ? { terms: wish.terms } : {}), contact: { id: contact.id, name: contact.name }, tax, totals, date: today,
    ...(wish.kind === 'quotation' ? { validUntil: expiry(today) } : { serviceDay: wish.serviceDay ?? today, ...(wish.serviceUntil ? { serviceUntil: wish.serviceUntil } : {}) }),
  };
}

/** Der Steuersatz einer fertigen Rechnung. Fehlt, wenn darin mehrere stehen oder gar keiner. */
export async function taxRateOf(api: Pick<PublicApi, 'get'>, invoiceId: string): Promise<7 | 19 | undefined> {
  const { lineItems } = await api.get<{ lineItems: PricedItem[] }>(`/invoices/${encodeURIComponent(invoiceId)}`);
  const [rate, ...others] = new Set(lineItems.flatMap((i) => (i.unitPrice ? [i.unitPrice.taxRatePercentage] : [])));
  return others.length === 0 && (rate === 7 || rate === 19) ? rate : undefined;
}

const wantedDays = (conditions?: { paymentTermDuration?: number }) => conditions?.paymentTermDuration;
interface NewDraft { kind: SalesWish['kind']; contact: { id: string; name: string }; grossCents: number; reason: string; body: Pick<SalesTexts, 'introduction' | 'remark'> & { paymentConditions?: { paymentTermDuration?: number } } & Record<string, unknown> }

/**
 * Legt den Entwurf an, nie festgeschrieben. Erst steht die Absicht im Logbuch, dann wird geschrieben, dann nachgelesen. Wiederholt wird nie:
 * Ein zweiter Entwurf sähe aus wie eine zweite Rechnung.
 */
async function storeDraft(api: Pick<PublicApi, 'get' | 'post'>, logbook: Logbook, { kind, contact, grossCents, reason, body }: NewDraft, trigger: Trigger, now: number): Promise<Booked & { id?: string }> {
  // Lexware nennt keine Kennung, an der ein verlorener Entwurf wiederzuerkennen wäre. Deshalb sperrt derselbe Kunde mit derselben Summe eine Weile.
  if (logbook.unresolvedSales().some((e) => e.salesKind === kind && e.contactId === contact.id && e.grossCents === grossCents && recent(e, now))) throw new Error('Genau das habe ich eben schon versucht, und es blieb offen, ob es geklappt hat. Sieh bitte in Lexware bei den Entwürfen nach. In zehn Minuten geht es hier weiter.');
  const entry = logbook.intend({ salesKind: kind, contactId: contact.id, grossCents, subject: `${contact.name}, ${euro(grossCents)}`, trigger, reason });
  const conclude = (outcome: Booked['outcome'], detail = '') => logbook.finish(entry, { entry, outcome, detail, ...(id ? { id } : {}) });
  let id: string | undefined;
  try {
    ({ id } = await api.post<{ id: string }>(paths[kind], body));
  } catch (error) {
    const message = explain(error);
    return certainlyNot(error) ? conclude('failed', message) : conclude('unclear', `${message} Sieh bitte in Lexware bei den Entwürfen nach, bevor du es noch einmal versuchst.`);
  }
  try {
    const { voucherStatus, totalPrice, ...now } = await api.get<SalesTexts & { paymentConditions?: { paymentTermDuration?: number }; voucherStatus: string; totalPrice: { totalGrossAmount: number } }>(`${paths[kind]}/${id}`);
    const cents = Math.round(totalPrice.totalGrossAmount * 100);
    const problems = [voucherStatus === 'draft' ? '' : 'Er ist kein Entwurf.', cents === grossCents ? '' : `In Lexware stehen ${euro(cents)} statt ${euro(grossCents)}.`,
      ...(['introduction', 'remark'] as const).map((k) => (body[k] && plain(body[k]) !== plain(now[k] ?? '') ? `${k === 'remark' ? 'Der Schlusstext' : 'Die Einleitung'} steht in Lexware anders da.` : '')),
      wantedDays(body.paymentConditions) !== undefined && wantedDays(body.paymentConditions) !== now.paymentConditions?.paymentTermDuration ? 'Das Zahlungsziel steht in Lexware anders da.' : ''].filter(Boolean);
    return problems.length === 0 ? conclude('done') : conclude('unclear', `${problems.join(' ')} Sieh ihn dir dort bitte an.`);
  } catch (error) {
    return conclude('unclear', `Angelegt, aber das Nachsehen ist gescheitert: ${explain(error)}`);
  }
}

export async function createSalesDraft(api: Pick<PublicApi, 'get' | 'post'>, logbook: Logbook, plan: SalesPlan, sentence: string, trigger: Trigger, now = Date.now()): Promise<Booked> {
  const { kind, contact, tax, totals, items, date, serviceDay = date, serviceUntil, validUntil, discount, introduction, remark, terms } = plan;
  return storeDraft(api, logbook, { kind, contact, grossCents: totals.grossCents, reason: wishOf(sentence), body: {
    voucherDate: noon(date), address: { contactId: contact.id }, title: names[kind], ...(introduction ? { introduction } : {}), ...(remark ? { remark } : {}), taxConditions: { taxType: tax.type }, ...(terms ? { paymentConditions: conditionsOf(terms) } : {}),
    totalPrice: { currency: 'EUR', ...(discount?.percent ? { totalDiscountPercentage: discount.percent } : discount?.cents ? { totalDiscountAbsolute: discount.cents / 100 } : {}) },
    ...(validUntil ? { expirationDate: noon(validUntil) } : { shippingConditions: serviceAt(serviceDay, serviceUntil) }),
    lineItems: items.map(({ name, description, quantity, unit, unitCents, discountPercent = 0, taxPercent = tax.percent }) => ({ type: 'custom', name, ...(description ? { description } : {}), quantity, unitName: unit, discountPercentage: discountPercent, unitPrice: { currency: 'EUR', [tax.type === 'gross' ? 'grossAmount' : 'netAmount']: unitCents / 100, taxRatePercentage: taxPercent } })),
  } }, trigger, now);
}

/** Ein früherer Beleg als Vorlage, wie der Nutzer ihn vor dem Ja sieht. */
export interface Template { id: string; kind: SalesWish['kind']; number: string; customer: string; date: string; grossCents: number; lines: string[]; /** Netto und Steuer. */ totals: string[]; /** Die Leistung lief über einen Zeitraum. */ period?: true; /** Einleitung und Schlusstext der Vorlage, noch für den früheren Kunden. */ texts: SalesTexts; /** Ort des früheren Kunden. */ city?: string; /** Was der Nutzer anders haben will. Summe und Positionen oben sind dann schon die neuen. */ changes?: { wish: NamedItemsWish; said: string[] } }

async function readTemplate(api: Pick<PublicApi, 'get'>, { id, kind, changes }: Pick<Template, 'id' | 'kind' | 'changes'>): Promise<{ sales: FullSales; template: Template }> {
  let sales = await api.get<FullSales>(`${paths[kind]}/${encodeURIComponent(id)}`);
  const { voucherNumber: number = '', address: { name: customer = '' } } = sales;
  const refuse = (why: string): never => { throw new Error(`${kind === 'invoice' ? 'Die Rechnung' : 'Das Angebot'} ${number} an ${customer} taugt nicht als Vorlage: ${why}`); };
  if (sales.totalPrice.currency !== 'EUR') refuse('Der Betrag lautet nicht auf Euro.');
  if (!['net', 'gross', 'vatfree'].includes(sales.taxConditions.taxType)) refuse('Dafür galten eigene Steuerregeln.');
  if (sales.closingInvoice) refuse('Es ist eine Schlussrechnung.');
  const before = sales.taxConditions.taxType === 'vatfree';
  if (isTaxFree(await api.get<TaxSettings>('/profile')) !== before) refuse(before ? 'Damals hast du keine Umsatzsteuer ausgewiesen, jetzt schon. Nenn mir für die neue bitte Positionen und Preise.' : 'Damals hast du Umsatzsteuer ausgewiesen, jetzt nicht mehr. Nenn mir für die neue bitte Positionen und Preise.');
  // Was davon der Kunde wählte, weiß die Vorlage nicht, und in der Summe stehen sie auch nicht.
  if (sales.lineItems.some((i) => i.optional || i.alternative)) refuse('Darin stehen Positionen zur Wahl.');
  const changed = changes ? withChanges(sales, changes.wish) : undefined, { lineItems, totalPrice } = changed ?? sales;
  sales = { ...sales, lineItems, totalPrice };
  return { sales, template: { id, kind, number, customer, totals: totalsIn(sales), ...(sales.shippingConditions?.shippingType?.endsWith('period') ? { period: true as const } : {}), date: sales.voucherDate.slice(0, 10), texts: { ...(sales.introduction ? { introduction: sales.introduction } : {}), ...(sales.remark ? { remark: sales.remark } : {}), items: lineItems.map(({ name, description }) => ({ name, ...(description ? { description } : {}) })) }, ...(sales.address.city ? { city: sales.address.city } : {}), grossCents: Math.round(totalPrice.totalGrossAmount * 100), lines: [...itemLines(lineItems), ...(totalPrice.totalDiscountPercentage ? [`Rabatt auf alles: ${String(totalPrice.totalDiscountPercentage).replace('.', ',')} %`] : totalPrice.totalDiscountAbsolute ? [`Rabatt auf alles: ${euro(Math.round(totalPrice.totalDiscountAbsolute * 100))}`] : [])], ...(changed && changes ? { changes: { wish: changes.wish, said: changed.said } } : {}) } };
}

/** `wish` sagt, was anders werden soll. */
export const viewTemplate = async (api: Pick<PublicApi, 'get'>, order: Pick<Template, 'id' | 'kind'>, wish?: NamedItemsWish): Promise<Template> => (await readTemplate(api, { ...order, ...(wish ? { changes: { wish, said: [] } } : {}) })).template;

/**
 * Derselbe Beleg für einen anderen Kunden oder noch einmal, mit heutigem Datum. `texts` sind Einleitung und Schlusstext, wie der Nutzer sie gesehen hat. Fehlt einer, setzt Lexware seine Vorgabe ein.
 */
export async function copySales(api: Pick<PublicApi, 'get' | 'post'>, logbook: Logbook, shown: Template, contact: { id: string; name: string }, { introduction, remark, items, serviceDay, serviceUntil }: SalesTexts & Performed, today: string, trigger: Trigger, now = Date.now()): Promise<Booked & { id?: string }> {
  const { sales: { language = 'de', title, lineItems, taxConditions: { taxType }, paymentConditions, totalPrice: { totalDiscountPercentage, totalDiscountAbsolute } }, template } = await readTemplate(api, shown), { kind, grossCents } = shown;
  if (JSON.stringify(template) !== JSON.stringify(shown)) throw new Error('Die Vorlage hat sich in Lexware inzwischen geändert. Sag es mir bitte noch einmal, dann zeige ich dir den neuen Stand.');
  const country = (await api.get<ListedContact>(`/contacts/${encodeURIComponent(contact.id)}`)).addresses?.billing?.[0]?.countryCode;
  if (country !== 'DE') throw country ? new CustomerAbroad({ customer: contact.name, country, kind, text: wording({ items: items ?? lineItems, ...(introduction ? { introduction } : {}), ...(remark ? { remark } : {}) }) }) : new Error(noAddress(contact.name));
  if (items && items.length !== lineItems.length) throw new Error('Die Texte passen nicht zu den Positionen der Vorlage. Sag es mir bitte noch einmal.');
  return storeDraft(api, logbook, {
    kind, contact, grossCents, reason: `Wie ${kind === 'invoice' ? 'die Rechnung' : 'das Angebot'} ${shown.number} an ${shown.customer}.${shown.changes ? ` Geändert: ${shown.changes.said.join('; ')}.` : ''}`,
    body: {
      voucherDate: noon(today), address: { contactId: contact.id }, ...(language === 'de' ? { title: names[kind] } : { language, ...(title ? { title } : {}) }), taxConditions: { taxType }, ...(introduction ? { introduction } : {}), ...(remark ? { remark } : {}), lineItems: items ? lineItems.map((i, n) => ({ ...i, ...items[n]! })) : lineItems, ...(paymentConditions ? { paymentConditions } : {}),
      totalPrice: { currency: 'EUR', ...(totalDiscountPercentage ? { totalDiscountPercentage } : totalDiscountAbsolute ? { totalDiscountAbsolute } : {}) },
      ...(kind === 'quotation' ? { expirationDate: noon(expiry(today)) } : { shippingConditions: serviceAt(serviceDay ?? today, serviceUntil) }),
    },
  }, trigger, now);
}
