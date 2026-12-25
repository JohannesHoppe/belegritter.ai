import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { euro, type Share } from '../core/decide.ts';
import { recent, type Intent, type Logbook, type Outcome, type VoucherState } from '../storage/logbook.ts';
import { LexwareError, type PublicApi } from './publicApi.ts';

type Access = Pick<PublicApi, 'get' | 'put'>;
interface Category { id: string; name: string; type: string }
interface Item { amount: number; taxAmount: number; taxRatePercent: number; categoryId: string }
interface Voucher {
  type: string; voucherStatus: string; voucherNumber?: string; taxType: string; /** Fehlt, wenn Lexware ihn auf dem Beleg nicht erkannt hat. */ totalGrossAmount?: number; voucherItems: Item[];
  contactId?: string; contactName?: string; useCollectiveContact?: boolean; [key: string]: unknown;
}

export interface Booking extends Pick<Intent, 'trigger' | 'reason' | 'model' | 'corrects'> { voucherId: string; supplier: string; /** `taxCents` nur, wenn die Steuer schon feststeht, wie in Lexware ohne Vorzeichen. Sonst wird sie aus dem Satz berechnet. */ shares: (Share & { taxCents?: number })[]; /** Belegnummer vom Beleg. Sie wird nur eingetragen, wenn Lexware keine erkannt hat, denn ohne Nummer nimmt Lexware die Buchung nicht an. */ number?: string; /** Unter diesem Namen statt dem des Lieferanten, etwa „Tanken“. */ contact?: string }
export interface Booked { entry: number; outcome: Outcome; detail: string }

/** Belegritter hat vor dem Schreiben abgelehnt. In Lexware ist nichts geändert. */
export class NotBooked extends Error {}

const paid = 'Der Beleg ist schon bezahlt oder mit einer Zahlung verknüpft. Löse zuerst die Zahlung in Lexware, wenn du ihn ändern willst.';
/** Warum Belegritter einen Beleg in diesem Stand nicht anfasst. */
const locked: Record<string, string> = {
  paid, paidoff: paid, transferred: 'Für den Beleg ist schon eine Überweisung angelegt. Prüfe ihn bitte in Lexware.', sepadebit: 'Für den Beleg ist schon eine Lastschrift angelegt. Prüfe ihn bitte in Lexware.', voided: 'Der Beleg ist in Lexware storniert.',
  blank: 'Lexware liest den Beleg noch. Versuch es in ein paar Minuten noch einmal.',
};

const words: Record<string, string> = {
  unchecked: 'noch nicht gebucht', open: 'gebucht und offen', overdue: 'überfällig', paid: 'bezahlt', paidoff: 'bezahlt', voided: 'storniert', draft: 'noch ein Entwurf', transferred: 'zur Überweisung angelegt', sepadebit: 'zur Lastschrift angelegt', blank: 'noch nicht eingelesen',
};
export const stateWord = (status: string) => words[status] ?? `in einem Stand, den ich nicht kenne (${status})`;
/** Der Stand eines Belegs in Worten, für das Logbuch. */
export const describeState = ({ status, grossCents, items }: VoucherState) => `${euro(grossCents)}, ${items.map((i) => `${i.category} ${euro(i.grossCents)}`).join(' und ') || 'ohne Kategorie'}, ${stateWord(status)}`;

const cents = (euros: number) => Math.round(euros * 100);

/**
 * Bucht einen Eingangsbeleg auf Kategorien. Zahlungen und Zahlungserinnerungen schreiben `transactions.ts` und `reminder.ts`.
 * Erst steht die Absicht im Logbuch, dann wird geschrieben, dann zurückgelesen. Wiederholt wird nie.
 */
export async function bookVoucher(api: Access, logbook: Logbook, booking: Booking, settleMs = 3000): Promise<Booked> {
  const categories = await api.get<Category[]>('/posting-categories');
  const voucher = await api.get<Voucher>(`/vouchers/${booking.voucherId}`);
  const refuse = (why: string): never => { throw new NotBooked(`Nicht gebucht: ${why}`); };
  const credit = voucher.type === 'purchasecreditnote';
  if (!credit && voucher.type !== 'purchaseinvoice') refuse('Das ist kein Eingangsbeleg.');
  if (!['unchecked', 'open', 'overdue'].includes(voucher.voucherStatus)) refuse(locked[voucher.voucherStatus] ?? `Belegritter kennt den Stand dieses Belegs nicht (${voucher.voucherStatus}). Bitte sieh ihn dir in Lexware an.`);
  if (voucher.taxType !== 'gross') refuse('Der Beleg ist nicht mit Bruttobeträgen erfasst.');

  // Lexware führt Gutschriften mit positiven Beträgen, der Kern mit negativen.
  const items = booking.shares.map((share): Item => {
    const grossCents = credit ? -share.grossCents : share.grossCents;
    const found = categories.filter((c) => c.type === 'outgo' && c.name === share.category);
    if (found.length !== 1) refuse(`Die Kategorie „${share.category}“ gibt es in diesem Konto ${found.length === 0 ? 'nicht' : 'mehrfach'}.`);
    const taxCents = share.taxCents ?? grossCents - Math.round((grossCents * 100) / (100 + share.taxPercent));
    return { amount: grossCents / 100, taxAmount: taxCents / 100, taxRatePercent: share.taxPercent, categoryId: found[0]!.id };
  });
  const total = items.reduce((sum, i) => sum + cents(i.amount), 0);
  const known = voucher.totalGrossAmount === undefined ? total : cents(voucher.totalGrossAmount);
  if (items.length === 0 || total !== known) refuse(`Die Anteile ergeben ${euro(total)}, der Beleg lautet auf ${euro(known)}.`);

  const { id: _, organizationId: __, createdDate: ___, updatedDate: ____, ...current } = voucher;
  // `version` und `files` gehen unverändert mit: Lexware lehnt so veraltete Änderungen ab, und Anhänge bleiben erhalten.
  const next: Voucher = {
    ...current, voucherStatus: 'open', totalGrossAmount: total / 100, voucherItems: items, totalTaxAmount: items.reduce((sum, i) => sum + cents(i.taxAmount), 0) / 100,
    ...(!voucher.voucherNumber && booking.number ? { voucherNumber: booking.number } : {}),
    // Ohne festen Kontakt läuft der Beleg über den Sammellieferanten, behält dort aber seinen eigenen Namen.
    ...(voucher.contactId ? {} : { useCollectiveContact: true, contactName: booking.contact ?? booking.supplier }),
  };
  const before = state(voucher, categories);
  const after = state(next, categories);
  if (isDeepStrictEqual(before, after)) refuse('Der Beleg ist schon genau so gebucht.');

  const { voucherId, supplier, shares: _shares, contact: _contact, number: _number, ...why } = booking;
  const entry = logbook.intend({ ...why, voucherId, subject: `${supplier}, Nr. ${next.voucherNumber ?? 'unbekannt'}, ${euro(total)}`, before, after });
  let problem: unknown;
  try {
    await api.put(`/vouchers/${voucherId}`, next);
  } catch (error) {
    problem = error;
  }
  // Eine klare Absage von Lexware heißt: nicht ausgeführt. Bei Zeitüberschreitung kann die Änderung noch nachkommen.
  const refused = problem instanceof LexwareError && problem.status < 500;
  // Festgeschriebene Belege lehnt Lexware mit einem nackten 500 ab. Steht der Beleg kurz danach unverändert da, gilt das als Absage.
  const broken = problem instanceof LexwareError && problem.status === 500;
  if (broken) await sleep(settleMs);
  const result = await compare(api, voucherId, before, after, categories, problem === undefined || refused || broken);
  const conflict = problem instanceof LexwareError && problem.status === 409;
  const detail = broken && result.outcome === 'failed' && !result.differs ? 'Lexware nimmt die Änderung nicht an und nennt keinen Grund. So antwortet es bei festgeschriebenen Belegen. Der Beleg ist unverändert, sieh ihn dir bitte in Lexware an.' : [conflict ? 'Der Beleg wurde in der Zwischenzeit geändert. Ich habe nichts überschrieben.' : problem instanceof Error ? problem.message : '', result.detail].filter(Boolean).join(' ');
  logbook.conclude(entry, result.outcome, detail);
  return { entry, outcome: result.outcome, detail };
}

export const unclearBooking = 'Im Logbuch steht eine Buchung mit unklarem Ergebnis. Sieh in Lexware nach und sag im Logbuch, wie sie ausging. Dann geht es weiter.';

/** Beim Start aufrufen, bevor etwas gebucht wird. Klärt nach einem Absturz oder Netzausfall, was in Lexware gilt. Liest nur und wiederholt nichts. */
export async function resolveOpen(api: Pick<Access, 'get'>, logbook: Logbook, now = Date.now()): Promise<Booked[]> {
  const open = logbook.unresolved();
  if (open.length === 0) return [];
  const categories = await api.get<Category[]>('/posting-categories');
  const results: Booked[] = [];
  for (const { id, at, voucherId, before, after, outcome: known } of open) {
    // Eine Zahlung zeigt Lexware manchmal erst nach Minuten. Zu früh für gescheitert erklärt, ginge sie ein zweites Mal hinaus.
    const payment = isDeepStrictEqual(before.items, after.items);
    const read = await compare(api, voucherId, before, after, categories, !(payment && recent({ at }, now)));
    // Seit dem Abbruch kann der Nutzer den Beleg selbst geändert haben. Ob unsere Änderung davor ankam, lässt sich dann nicht mehr sagen.
    const { outcome, detail } = read.differs ? { ...read, outcome: 'unclear' as const } : read;
    if (outcome !== 'unclear' || known === undefined) logbook.conclude(id, outcome, `Nachträglich geprüft. ${detail}`.trim());
    results.push({ entry: id, outcome, detail });
  }
  return results;
}

/** Der Stand eines Belegs, wie ihn das Logbuch festhält. In Lexware geschriebene Rechnungen liegen an anderer Stelle als erfasste Belege. */
export async function readState(api: Pick<Access, 'get'>, id: string, categories?: Category[]): Promise<{ state: VoucherState; number?: string; name?: string; type: string }> {
  let voucher: Voucher;
  try {
    voucher = await api.get<Voucher>(`/vouchers/${id}`);
  } catch (error) {
    if (!(error instanceof LexwareError && error.status === 404)) throw error;
    const invoice = await api.get<{ voucherStatus: string; voucherNumber: string; address: { name: string }; totalPrice: { totalGrossAmount: number } }>(`/invoices/${id}`);
    const { voucherStatus, voucherNumber, address: { name } } = invoice;
    return { state: { status: voucherStatus === 'overdue' ? 'open' : voucherStatus, grossCents: cents(invoice.totalPrice.totalGrossAmount), contact: name, items: [] }, type: 'invoice', number: voucherNumber, name };
  }
  return { state: state(voucher, categories ?? await api.get<Category[]>('/posting-categories')), type: voucher.type, ...(voucher.voucherNumber ? { number: voucher.voucherNumber } : {}), ...(voucher.contactName ? { name: voucher.contactName } : {}) };
}

async function compare(api: Pick<Access, 'get'>, id: string, before: VoucherState, after: VoucherState, categories: Category[], settled: boolean): Promise<{ outcome: Outcome; detail: string; differs?: boolean }> {
  let found: VoucherState;
  try {
    found = (await readState(api, id, categories)).state;
  } catch (error) {
    return { outcome: 'unclear', detail: `Zurücklesen gescheitert: ${(error as Error).message}` };
  }
  if (isDeepStrictEqual(found, after)) return { outcome: 'done', detail: '' };
  if (isDeepStrictEqual(found, before)) return settled ? { outcome: 'failed', detail: 'Der Beleg ist unverändert.' } : { outcome: 'unclear', detail: 'Der Beleg ist bisher unverändert.' };
  return { outcome: 'failed', detail: `In Lexware steht etwas anderes: ${describeState(found)}.`, differs: true };
}

/** `overdue` ist nur ein offener Beleg, dessen Frist verstrichen ist. */
function state(v: Voucher, categories: Category[]): VoucherState {
  const items = v.voucherItems.map((i) => ({
    category: categories.find((c) => c.id === i.categoryId)?.name ?? i.categoryId, taxPercent: i.taxRatePercent, grossCents: cents(i.amount), taxCents: cents(i.taxAmount),
  }));
  const order = (i: (typeof items)[number]) => JSON.stringify([i.category, i.taxPercent, i.grossCents]);
  return { status: v.voucherStatus === 'overdue' ? 'open' : v.voucherStatus, grossCents: cents(v.totalGrossAmount ?? 0), contact: v.contactId ?? v.contactName ?? '', ...(v.voucherNumber ? { number: v.voucherNumber } : {}), items: items.sort((a, b) => (order(a) < order(b) ? -1 : 1)) };
}
