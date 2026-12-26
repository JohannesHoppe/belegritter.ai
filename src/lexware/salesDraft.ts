import { explain } from '../core/words.ts';
import { euro } from '../core/decide.ts';
import { containsName, plain } from '../core/rules.ts';
import { salesTax, salesTotals, type SalesTax, type SalesTotals, type SalesWish } from '../core/salesDraft.ts';
import { recent, type Logbook, type Trigger } from '../storage/logbook.ts';
import type { Booked } from './bookVoucher.ts';
import { LexwareError, noon, type PublicApi } from './publicApi.ts';
import { readCustomers, type ListedContact } from './readBooks.ts';

/** Alles, was im Entwurf stehen wird. So sieht es der Nutzer, bevor er zustimmt. */
export interface SalesPlan extends Pick<SalesWish, 'kind' | 'items' | 'discount'> { contact: { id: string; name: string }; tax: SalesTax; totals: SalesTotals; date: string; /** Nur bei Angeboten. */ validUntil?: string }

const validDays = 30;
const names = { invoice: 'Rechnung', quotation: 'Angebot' };
const paths = { invoice: '/invoices', quotation: '/quotations' };

/** Sucht den Kunden und rechnet aus, was herauskäme. Liest nur. */
export async function planSales(api: Pick<PublicApi, 'get'>, wish: SalesWish, today: string): Promise<SalesPlan> {
  const company = await api.get<{ smallBusiness?: boolean; taxType?: string }>('/profile');
  const tax = salesTax(wish, company);
  const customers = await readCustomers(api);
  const exact = customers.filter((c) => plain(c.name) === plain(wish.customer));
  const found = exact.length > 0 ? exact : customers.filter((c) => containsName(c.name, wish.customer));
  const [contact, ...others] = found;
  if (!contact) throw new Error(`Den Kunden „${wish.customer}“ finde ich in Lexware nicht. Schreib den Namen bitte so, wie er dort steht. Ist er neu, sag zuerst: Leg ${wish.customer} als neuen Kunden an.`);
  if (others.length > 0) throw new Error(exact.length > 0 ? `„${wish.customer}“ gibt es in Lexware mehrfach. Räum dort bitte zuerst auf.` : `Welchen Kunden meinst du? In Lexware passen: ${found.slice(0, 5).map((c) => c.name).join(', ')}.`);
  // Die Liste hinkt einer Änderung hinterher, der Kontakt selbst nicht. Die Anschrift kann also gerade erst dazugekommen sein.
  const country = contact.country ?? (await api.get<ListedContact>(`/contacts/${contact.id}`)).addresses?.billing?.[0]?.countryCode;
  if (country === undefined) throw new Error(`Bei ${contact.name} fehlt in Lexware noch die Anschrift. Ohne sie geht keine Rechnung und kein Angebot. Sag sie mir, etwa so: Die neue Anschrift von ${contact.name} ist Am Wall 3, 12345 Musterstadt.`);
  // Bei Kunden im Ausland gelten andere Steuerregeln. Welche, entscheidet nicht Belegritter.
  if (country !== 'DE') throw new Error(`${contact.name} sitzt im Ausland. Dafür gelten eigene Steuerregeln, schreib das bitte direkt in Lexware.`);
  const totals = salesTotals(wish.items, tax, wish.discount);
  if (totals.grossCents <= 0) throw new Error('Der Rabatt ist so hoch wie die ganze Summe. Es bliebe nichts zu bezahlen.');
  return {
    kind: wish.kind, items: wish.items, ...(wish.discount ? { discount: wish.discount } : {}), contact: { id: contact.id, name: contact.name }, tax, totals, date: today,
    ...(wish.kind === 'quotation' ? { validUntil: new Date(Date.parse(`${today}T12:00:00Z`) + validDays * 86_400_000).toISOString().slice(0, 10) } : {}),
  };
}

/**
 * Legt den Entwurf an, nie festgeschrieben. Erst steht die Absicht im Logbuch, dann wird geschrieben, dann nachgelesen. Wiederholt wird nie:
 * Ein zweiter Entwurf sähe aus wie eine zweite Rechnung.
 */
export async function createSalesDraft(api: Pick<PublicApi, 'get' | 'post'>, logbook: Logbook, plan: SalesPlan, sentence: string, trigger: Trigger, now = Date.now()): Promise<Booked> {
  const { kind, contact, tax, totals, items, date, validUntil, discount } = plan;
  // Lexware nennt keine Kennung, an der ein verlorener Entwurf wiederzuerkennen wäre. Deshalb sperrt derselbe Kunde mit derselben Summe eine Weile.
  if (logbook.unresolvedSales().some((e) => e.salesKind === kind && e.contactId === contact.id && e.grossCents === totals.grossCents && recent(e, now))) throw new Error('Genau das habe ich eben schon versucht, und es blieb offen, ob es geklappt hat. Sieh bitte in Lexware bei den Entwürfen nach. In zehn Minuten geht es hier weiter.');
  const entry = logbook.intend({ salesKind: kind, contactId: contact.id, grossCents: totals.grossCents, subject: `${contact.name}, ${euro(totals.grossCents)}`, trigger, reason: `Du hast geschrieben: „${sentence}“` });
  const conclude = (outcome: Booked['outcome'], detail = ''): Booked => { logbook.conclude(entry, outcome, detail); return { entry, outcome, detail }; };
  let id: string;
  try {
    ({ id } = await api.post<{ id: string }>(paths[kind], {
      voucherDate: noon(date), address: { contactId: contact.id }, title: names[kind], taxConditions: { taxType: tax.type },
      totalPrice: { currency: 'EUR', ...(discount?.percent ? { totalDiscountPercentage: discount.percent } : discount?.cents ? { totalDiscountAbsolute: discount.cents / 100 } : {}) },
      ...(validUntil ? { expirationDate: noon(validUntil) } : { shippingConditions: { shippingType: 'service', shippingDate: noon(date) } }),
      lineItems: items.map(({ name, quantity, unit, unitCents, discountPercent = 0 }) => ({ type: 'custom', name, quantity, unitName: unit, discountPercentage: discountPercent, unitPrice: { currency: 'EUR', [tax.type === 'gross' ? 'grossAmount' : 'netAmount']: unitCents / 100, taxRatePercentage: tax.percent } })),
    }));
  } catch (error) {
    const { message } = error as Error;
    return error instanceof LexwareError && error.status < 500 ? conclude('failed', message) : conclude('unclear', `${message} Sieh bitte in Lexware bei den Entwürfen nach, bevor du es noch einmal versuchst.`);
  }
  try {
    const { voucherStatus, totalPrice } = await api.get<{ voucherStatus: string; totalPrice: { totalGrossAmount: number } }>(`${paths[kind]}/${id}`);
    const cents = Math.round(totalPrice.totalGrossAmount * 100);
    const problems = [voucherStatus === 'draft' ? '' : 'Er ist kein Entwurf.', cents === totals.grossCents ? '' : `In Lexware stehen ${euro(cents)} statt ${euro(totals.grossCents)}.`].filter(Boolean);
    return problems.length === 0 ? conclude('done') : conclude('unclear', `${problems.join(' ')} Sieh ihn dir dort bitte an.`);
  } catch (error) {
    return conclude('unclear', `Angelegt, aber das Nachsehen ist gescheitert: ${explain(error)}`);
  }
}
