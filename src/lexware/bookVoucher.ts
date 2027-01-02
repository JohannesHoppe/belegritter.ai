import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { joinMeals } from '../core/businessMeal.ts';
import { cents, euro, type Share } from '../core/decide.ts';
import { type AnyEntry, recent, type Intent, type Logbook, type Outcome, type VoucherState, type LogEntry } from '../storage/logbook.ts';
import { certainlyNot, LexwareError, noon, type PublicApi } from './publicApi.ts';
import { explain } from '../core/words.ts';

type Access = Pick<PublicApi, 'get' | 'put'>;
interface Category { id: string; name: string; type: string }
interface Item { amount: number; taxAmount: number; taxRatePercent: number; categoryId: string }
interface Voucher {
  type: string; voucherStatus: string; voucherNumber?: string; taxType: string; /** Fehlt, wenn Lexware ihn auf dem Beleg nicht erkannt hat. */ totalGrossAmount?: number; voucherItems: Item[]; files: string[];
  contactId?: string; contactName?: string; /** In Lexware heißt das Feld „Beschreibung“, höchstens 255 Zeichen. */ remark?: string; useCollectiveContact?: boolean; [key: string]: unknown;
}

export interface Booking extends Pick<Intent, 'trigger' | 'reason' | 'model' | 'corrects'> { voucherId: string; /** Der Beleg galt als noch nicht gebucht. Hat ihn inzwischen jemand gebucht, bleibt es dabei. */ fresh?: true; supplier: string; /** Der Beleg rechnet in fremder Währung. Was Lexware als Betrag gelesen hat, sind dann keine Euro, solange ihn niemand gebucht hat. */ foreign?: true; /** Ein Formular statt einer Rechnung. Was Lexware auf dem noch ungebuchten Beleg erkannt hat, gilt dann nicht. */ form?: { /** JJJJ-MM-TT */ date: string; due: string }; /** Kommt in die Beschreibung am Beleg. */ remark?: string; /** `taxCents` nur, wenn die Steuer schon feststeht, wie in Lexware ohne Vorzeichen. Sonst wird sie aus dem Satz berechnet. */ shares: (Share & { taxCents?: number })[]; /** Belegnummer vom Beleg. Sie wird nur eingetragen, wenn Lexware keine erkannt hat, denn ohne Nummer nimmt Lexware die Buchung nicht an. */ number?: string; /** Unter diesem Namen statt dem des Lieferanten, etwa „Tanken“. */ contact?: string }
export interface Booked { entry: number; outcome: Outcome; detail: string }

/** Belegritter hat vor dem Schreiben abgelehnt. In Lexware ist nichts geändert. */
export class NotBooked extends Error {}
/** Der Nutzer war schneller: Der Beleg ist in Lexware schon gebucht. */
export class AlreadyBooked extends NotBooked {}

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
export const describeState = ({ status, grossCents, openCents, items, remark }: VoucherState) => `${euro(grossCents)}, ${items.map((i) => `${i.category} ${euro(i.grossCents)}`).join(' und ') || 'ohne Kategorie'}, ${remark ? `„${remark}“, ` : ''}${stateWord(status)}${openCents === undefined ? '' : `, noch ${euro(openCents)} offen`}`;


/**
 * Bucht einen Eingangsbeleg auf Kategorien. Zahlungen und Zahlungserinnerungen schreiben `transactions.ts` und `reminder.ts`.
 * Erst steht die Absicht im Logbuch, dann wird geschrieben, dann zurückgelesen. Wiederholt wird nie.
 * `known`: die Kategorien, wie der Auftrag sie an seinem Anfang gelesen hat.
 */
export async function bookVoucher(api: Access, logbook: Logbook, booking: Booking, settleMs = 3000, known?: Category[]): Promise<Booked> {
  const listed = () => api.get<Category[]>('/posting-categories'), wanted = (c: Category, name: string) => c.type === 'outgo' && c.name === name;
  // Hat der Nutzer die Kategorie seitdem erst angelegt, steht sie nur in einer neuen Liste.
  const categories = known && booking.shares.every((share) => known.some((c) => wanted(c, share.category))) ? known : await listed();
  const voucher = await api.get<Voucher>(`/vouchers/${booking.voucherId}`);
  const refuse = (why: string): never => { throw new NotBooked(`Nicht gebucht: ${why}`); };
  const credit = voucher.type === 'purchasecreditnote';
  if (!credit && voucher.type !== 'purchaseinvoice') refuse('Das ist kein Eingangsbeleg.');
  if (!['unchecked', 'open', 'overdue'].includes(voucher.voucherStatus)) refuse(locked[voucher.voucherStatus] ?? `Der Belegritter kennt den Stand dieses Belegs nicht (${voucher.voucherStatus}). Bitte sieh ihn dir in Lexware an.`);
  if (booking.fresh && voucher.voucherStatus !== 'unchecked') throw new AlreadyBooked('Dieser Beleg ist in Lexware inzwischen schon gebucht. Ich lasse ihn, wie er ist.');
  if (voucher.taxType !== 'gross') refuse('Der Beleg ist nicht mit Bruttobeträgen erfasst.');

  // Lexware führt Gutschriften mit positiven Beträgen, der Kern mit negativen.
  const items = booking.shares.map((share): Item => {
    const grossCents = credit ? -share.grossCents : share.grossCents;
    const found = categories.filter((c) => wanted(c, share.category));
    if (found.length !== 1) refuse(`Die Kategorie „${share.category}“ gibt es in diesem Konto ${found.length === 0 ? 'nicht' : 'mehrfach'}.`);
    const taxCents = share.taxCents ?? grossCents - Math.round((grossCents * 100) / (100 + share.taxPercent));
    return { amount: grossCents / 100, taxAmount: taxCents / 100, taxRatePercent: share.taxPercent, categoryId: found[0]!.id };
  });
  const total = items.reduce((sum, i) => sum + cents(i.amount), 0);
  const form = voucher.voucherStatus === 'unchecked' ? booking.form : undefined;
  const statedCents = voucher.totalGrossAmount === undefined || form || (booking.foreign && voucher.voucherStatus === 'unchecked') ? total : cents(voucher.totalGrossAmount);
  if (items.length === 0 || total !== statedCents) refuse(`Die Anteile ergeben ${euro(total)}, der Beleg lautet auf ${euro(statedCents)}.`);

  const { id: _, organizationId: __, createdDate: ___, updatedDate: ____, contactId, ...current } = voucher, contact = form ? undefined : contactId;
  // `version` und `files` gehen unverändert mit: Lexware lehnt so veraltete Änderungen ab, und Anhänge bleiben erhalten.
  const next: Voucher = {
    ...current, ...(contact ? { contactId: contact } : {}), ...(form ? { voucherDate: noon(form.date), dueDate: noon(form.due) } : {}), voucherStatus: 'open', totalGrossAmount: total / 100, voucherItems: items, totalTaxAmount: items.reduce((sum, i) => sum + cents(i.taxAmount), 0) / 100,
    ...(booking.remark ? { remark: booking.remark } : {}),
    ...((form || !voucher.voucherNumber) && booking.number ? { voucherNumber: booking.number } : {}),
    // Ohne festen Kontakt läuft der Beleg über den Sammellieferanten, behält dort aber seinen eigenen Namen. Ist er schon gebucht, bleibt der Name, wie er ist.
    ...(contact || (voucher.voucherStatus !== 'unchecked' && voucher.contactName && booking.contact === undefined) ? {} : { useCollectiveContact: true, contactName: booking.contact ?? booking.supplier }),
  };
  const before = state(voucher, categories);
  const after = state(next, categories);
  if (isDeepStrictEqual(before, after)) refuse('Der Beleg ist schon genau so gebucht.');

  const { voucherId, supplier, shares: _shares, contact: _contact, number: _number, fresh: _fresh, foreign: _foreign, form: _form, remark: _remark, ...why } = booking;
  const entry = logbook.intend({ ...why, voucherId, subject: `${supplier}, Nr. ${next.voucherNumber ?? 'unbekannt'}, ${euro(total)}`, before, after });
  let problem: unknown;
  try {
    await api.put(`/vouchers/${voucherId}`, next);
  } catch (error) {
    problem = error;
  }
  // Eine klare Absage von Lexware heißt: nicht ausgeführt. Bei Zeitüberschreitung kann die Änderung noch nachkommen.
  const refused = certainlyNot(problem);
  // Festgeschriebene Belege lehnt Lexware mit einem nackten 500 ab. Steht der Beleg kurz danach unverändert da, gilt das als Absage.
  const broken = problem instanceof LexwareError && problem.status === 500;
  if (broken) await sleep(settleMs);
  const result = await compare(api, voucherId, before, after, categories, problem === undefined || refused || broken);
  const conflict = problem instanceof LexwareError && problem.status === 409;
  const detail = broken && result.outcome === 'failed' && !result.differs ? 'Lexware nimmt die Änderung nicht an und nennt keinen Grund. So antwortet es bei festgeschriebenen Belegen. Der Beleg ist unverändert, sieh ihn dir bitte in Lexware an.' : [conflict ? 'Der Beleg wurde in der Zwischenzeit geändert. Ich habe nichts überschrieben.' : problem === undefined ? '' : explain(problem), result.detail].filter(Boolean).join(' ');
  return logbook.finish(entry, { entry, outcome: result.outcome, detail });
}

/** Nennt den Eintrag, damit der Nutzer weiß, wonach er sehen soll. */
export const stillUnclear = ({ subject }: Pick<AnyEntry, 'subject'>) => `Dabei kommt mir eine Änderung mit unklarem Ergebnis in die Quere: ${subject}. Lexware zeigt sie manchmal erst nach einigen Minuten. Bleibt es dabei, sieh in Lexware nach und sag im Logbuch, wie es ausging.`;

/** Eine Zahlung lässt die Kategorien, wie sie sind. Das tut auch das Buchen, wenn Lexware schon die richtige eingetragen hatte, es macht aber aus einem ungeprüften Beleg einen offenen. */
export const isPayment = ({ before, after }: Pick<LogEntry, 'before' | 'after'>) => after.openCents !== undefined || isDeepStrictEqual(before.items, after.items) && !(before.status === 'unchecked' && after.status === 'open');

/** Nur eine unklare Zahlung hält auf, was am selben Beleg geschehen soll, sie ginge sonst doppelt hinaus. Eine Kategorie noch einmal zu setzen ändert nichts. */
export const paymentUnclear = (logbook: Logbook, voucherId: string) => logbook.unresolved().find((e) => e.voucherId === voucherId && isPayment(e));

/** Beim Start aufrufen, bevor etwas gebucht wird. Klärt nach einem Absturz oder Netzausfall, was in Lexware gilt. Liest nur und wiederholt nichts. */
export async function resolveOpen(api: Pick<Access, 'get'>, logbook: Logbook, now = Date.now()): Promise<Booked[]> {
  const open = logbook.unresolved();
  if (open.length === 0) return [];
  const categories = await api.get<Category[]>('/posting-categories');
  const results: Booked[] = [];
  for (const { id, at, voucherId, before, after, outcome: known } of open) {
    // Eine Zahlung zeigt Lexware manchmal erst nach Minuten. Zu früh für gescheitert erklärt, ginge sie ein zweites Mal hinaus.
    const payment = isPayment({ before, after });
    const read = await compare(api, voucherId, before, after, categories, !(payment && recent({ at }, now)));
    // Dieselbe Kategorie zweimal zu setzen schadet nicht, deshalb hält sie nichts auf: Was heute am Beleg steht, gilt. Bei einer Zahlung lässt sich nicht sagen, ob sie davor ankam.
    const { outcome, detail } = !read.differs ? read : payment ? { ...read, outcome: 'unclear' as const } : read.booked ? { outcome: 'done' as const, detail: '' } : { ...read, detail: `${read.detail} Ich lasse es so.` };
    if (outcome !== 'unclear' || known === undefined) logbook.conclude(id, outcome, `Nachträglich geprüft. ${detail}`.trim());
    results.push({ entry: id, outcome, detail });
  }
  return results;
}

/** Derselbe Zugang, nur liest er die Kategorien höchstens einmal, und erst, wenn sie jemand braucht. Er gilt für einen einzelnen Auftrag. */
export function withCategories(api: Pick<Access, 'get'>): Pick<Access, 'get'> {
  let categories: unknown;
  return { get: async <T>(path: string): Promise<T> => (path === '/posting-categories' ? categories ??= await api.get(path) : await api.get(path)) as T };
}

/** Der Stand eines Belegs, wie ihn das Logbuch festhält. In Lexware geschriebene Rechnungen liegen an anderer Stelle als erfasste Belege. */
export async function readState(api: Pick<Access, 'get'>, id: string, categories?: Category[]): Promise<{ state: VoucherState; number?: string; name?: string; type: string; /** Nur an erfassten Belegen. */ files?: string[] }> {
  let voucher: Voucher;
  try {
    voucher = await api.get<Voucher>(`/vouchers/${id}`);
  } catch (error) {
    if (!(error instanceof LexwareError && error.status === 404)) throw error;
    type Written = { voucherStatus: string; voucherNumber: string; address: { name: string }; totalPrice: { totalGrossAmount: number } };
    let credit = false;
    const invoice = await api.get<Written>(`/invoices/${id}`).catch((other: unknown) => {
      if (!(other instanceof LexwareError && other.status === 404)) throw other;
      credit = true;
      return api.get<Written>(`/credit-notes/${id}`);
    });
    const { voucherStatus, voucherNumber, address: { name } } = invoice;
    return { state: { status: voucherStatus === 'overdue' ? 'open' : voucherStatus, grossCents: cents(invoice.totalPrice.totalGrossAmount), contact: name, items: [] }, type: credit ? 'creditnote' : 'invoice', number: voucherNumber, name };
  }
  return { state: state(voucher, categories ?? await api.get<Category[]>('/posting-categories')), type: voucher.type, files: voucher.files, ...(voucher.voucherNumber ? { number: voucher.voucherNumber } : {}), ...(voucher.contactName ? { name: voucher.contactName } : {}) };
}

/** Der Stand mit denselben Angaben wie `like`. Bei einer Teilzahlung bleibt der Beleg offen, dann zählt der offene Betrag. */
export async function readLike(api: Pick<Access, 'get'>, id: string, like: VoucherState, categories?: Category[]): Promise<VoucherState> {
  const { state } = await readState(api, id, categories);
  return like.openCents === undefined ? state : { ...state, openCents: cents((await api.get<{ openAmount: number }>(`/payments/${id}`)).openAmount) };
}

async function compare(api: Pick<Access, 'get'>, id: string, before: VoucherState, after: VoucherState, categories: Category[], settled: boolean): Promise<{ outcome: Outcome; detail: string; /** Weder der alte noch der neue Stand. */ differs?: boolean; /** Die Kategorien stimmen trotzdem, etwa weil der Beleg inzwischen bezahlt ist. */ booked?: boolean }> {
  let found: VoucherState;
  try {
    found = await readLike(api, id, after, categories);
  } catch (error) {
    if (error instanceof LexwareError && error.status === 404) return { outcome: 'failed', detail: 'Den Beleg gibt es in Lexware nicht mehr.', differs: true };
    return { outcome: 'unclear', detail: `Zurücklesen gescheitert: ${explain(error)}` };
  }
  if (isDeepStrictEqual(found, after)) return { outcome: 'done', detail: '' };
  if (isDeepStrictEqual(found, before)) return settled ? { outcome: 'failed', detail: 'Der Beleg ist unverändert.' } : { outcome: 'unclear', detail: 'Der Beleg ist bisher unverändert.' };
  return { outcome: 'failed', detail: `In Lexware steht etwas anderes: ${describeState(found)}.`, differs: true, booked: isDeepStrictEqual(found.items, after.items) };
}

/** `overdue` ist nur ein offener Beleg, dessen Frist verstrichen ist. */
function state(v: Voucher, categories: Category[]): VoucherState {
  const items = joinMeals(v.voucherItems.map((i) => ({
    category: categories.find((c) => c.id === i.categoryId)?.name ?? i.categoryId, taxPercent: i.taxRatePercent, grossCents: cents(i.amount), taxCents: cents(i.taxAmount),
  })));
  const order = (i: (typeof items)[number]) => JSON.stringify([i.category, i.taxPercent, i.grossCents]);
  return { status: v.voucherStatus === 'overdue' ? 'open' : v.voucherStatus, grossCents: cents(v.totalGrossAmount ?? 0), contact: v.contactId ?? v.contactName ?? '', ...(v.voucherNumber ? { number: v.voucherNumber } : {}), ...(v.remark ? { remark: v.remark } : {}), items: items.sort((a, b) => (order(a) < order(b) ? -1 : 1)) };
}
