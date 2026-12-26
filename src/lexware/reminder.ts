import { isDeepStrictEqual } from 'node:util';
import { explain } from '../core/words.ts';
import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { writeReminder, type Letter, type ReminderWish } from '../core/reminder.ts';
import { recent, type Logbook, type Outcome, type Trigger } from '../storage/logbook.ts';
import type { Booked } from './bookVoucher.ts';
import { certainlyNot, type PublicApi } from './publicApi.ts';

interface Invoice {
  voucherStatus: string; voucherNumber: string; voucherDate: string; dueDate?: string; language?: string; address: Record<string, unknown> & { name: string };
  taxConditions: { taxType: string } & Record<string, unknown>; totalPrice: { currency: string; totalGrossAmount?: number }; relatedVouchers?: { id: string; voucherNumber?: string; voucherType: string }[];
}

/** So nennt Lexware Erinnerungen und Mahnungen an der Rechnung, zu der sie gehören. */
const lettersOf = (invoice: Invoice) => (invoice.relatedVouchers ?? []).filter((v) => v.voucherType === 'dun');

/** Was der Nutzer sieht und bestätigt. */
export interface ReminderPlan { invoiceId: string; customer: string; number: string; wish: ReminderWish; openCents: number; /** Was schon an der Rechnung liegt, das Älteste zuerst. */ earlier: Letter[]; title: string; introduction: string; totalCents: number }
type Reader = Pick<PublicApi, 'get'>;
const refuse = (why: string): never => { throw new Error(`Nicht angelegt: ${why}`); };

/** Erinnerungen und Mahnungen zu einer Rechnung, auch die, die der Nutzer in Lexware geschrieben hat. */
export async function readLetters(api: Reader, invoiceId: string, invoice?: Invoice): Promise<Letter[]> {
  const letters: Letter[] = [];
  for (const { id } of lettersOf(invoice ?? await api.get<Invoice>(`/invoices/${invoiceId}`))) {
    const { title = 'Mahnung', voucherDate } = await api.get<{ title?: string; voucherDate: string }>(`/dunnings/${id}`);
    letters.push({ id, title, date: voucherDate.slice(0, 10) });
  }
  // Am selben Tag gilt die Reihenfolge von Lexware.
  return letters.sort((x, y) => x.date.localeCompare(y.date));
}

async function read(api: Reader, invoiceId: string, wish: ReminderWish, today: string): Promise<{ plan: ReminderPlan; invoice: Invoice; due: string }> {
  const invoice = await api.get<Invoice>(`/invoices/${invoiceId}`);
  const { openAmount } = await api.get<{ openAmount: number }>(`/payments/${invoiceId}`);
  const openCents = Math.round(openAmount * 100);
  if (!['open', 'overdue'].includes(invoice.voucherStatus) || openCents <= 0) refuse('Die Rechnung ist nicht mehr offen.');
  const { dueDate: due } = invoice;
  if (!due || due.slice(0, 10) >= today) return refuse('Die Rechnung ist noch nicht überfällig.');
  if (invoice.totalPrice.currency !== 'EUR') refuse('Die Rechnung lautet nicht auf Euro. Schreib dem Kunden bitte in Lexware.');
  if ((invoice.language ?? 'de') !== 'de') refuse('Die Rechnung ist nicht auf Deutsch geschrieben. Schreib dem Kunden bitte in Lexware.');
  const earlier = await readLetters(api, invoiceId, invoice);
  if (wish.kind === 'reminder' && earlier.length > 0) refuse(`Zu dieser Rechnung liegt in Lexware schon etwas: ${earlier.at(-1)!.title} vom ${german(earlier.at(-1)!.date)}. Der nächste Schritt wäre eine Mahnung.`);
  if (wish.feeCents > openCents) refuse('Die Gebühr ist höher als der offene Betrag.');
  const number = invoice.voucherNumber;
  return { invoice, due, plan: { invoiceId, customer: invoice.address.name, number, wish, openCents, earlier, ...writeReminder(wish, { number, date: invoice.voucherDate, due, openCents, ...(invoice.totalPrice.totalGrossAmount === undefined ? {} : { grossCents: Math.round(invoice.totalPrice.totalGrossAmount * 100) }), earlier }) } };
}

export const planReminder = async (api: Reader, invoiceId: string, wish: ReminderWish, today: string): Promise<ReminderPlan> => (await read(api, invoiceId, wish, today)).plan;

/**
 * Legt eine Zahlungserinnerung oder Mahnung an, genau wie der Nutzer sie gesehen hat. Sie ist in Lexware immer ein Entwurf, verschickt wird nichts.
 * Erst steht die Absicht im Logbuch, dann wird geschrieben, dann an der Rechnung nachgesehen. Solange ein früherer Versuch ungeklärt ist, geht kein zweiter hinaus.
 */
export async function createReminder(api: Pick<PublicApi, 'get' | 'post'>, logbook: Logbook, { plan, today, trigger }: { plan: ReminderPlan; today: string; trigger: Trigger }): Promise<Booked> {
  const { invoiceId, wish: { feeCents }, openCents, title, introduction, number, earlier } = plan;
  const now = await read(api, invoiceId, plan.wish, today);
  if (!isDeepStrictEqual(now.plan, plan)) refuse('An der Rechnung hat sich inzwischen etwas geändert. Sag es mir bitte noch einmal.');
  if (logbook.unresolvedReminders().some((e) => e.invoiceId === invoiceId)) refuse('Beim letzten Versuch blieb offen, ob es geklappt hat. Lexware zeigt es manchmal erst nach einigen Minuten. Versuch es in zehn Minuten noch einmal.');

  const { taxConditions } = now.invoice, known = earlier.map((l) => l.id);
  const { contactPerson: _, ...address } = now.invoice.address;
  // Die Umsatzsteuer steht schon auf der Rechnung. Hier geht es nur noch um den offenen Betrag und die Gebühr.
  const item = (name: string, unitName: string, cents: number) => ({ type: 'custom', name, quantity: 1, unitName, discountPercentage: 0, unitPrice: { currency: 'EUR', [taxConditions.taxType === 'gross' ? 'grossAmount' : 'netAmount']: cents / 100, taxRatePercentage: 0 } });
  const entry = logbook.intend({ invoiceId, openCents, title, known, ...(feeCents > 0 ? { feeCents } : {}), subject: `${address.name}, Rechnung ${number}, ${euro(openCents)}`, trigger, reason: `Die Rechnung war am ${german(now.due)} fällig, offen sind noch ${euro(openCents)}.${feeCents > 0 ? ` Dazu ${euro(feeCents)} Mahngebühr.` : ''}` });
  let problem: unknown;
  try {
    await api.post(`/dunnings?precedingSalesVoucherId=${invoiceId}`, {
      voucherDate: `${today}T00:00:00.000+01:00`, title, address, taxConditions, shippingConditions: { shippingType: 'none' }, totalPrice: { currency: 'EUR' }, introduction,
      lineItems: [item(`Offener Betrag aus Rechnung ${number}`, 'Rechnung', openCents), ...(feeCents > 0 ? [item('Mahngebühr', 'Pauschale', feeCents)] : [])],
    });
  } catch (error) {
    problem = error;
  }
  const refused = certainlyNot(problem);
  const { outcome, detail } = await lookUp(api, invoiceId, known, refused);
  const why = [problem === undefined ? '' : explain(problem), detail].filter(Boolean).join(' ');
  return logbook.finish(entry, { entry, outcome, detail: why });
}

/** Klärt nach einem Absturz oder Netzausfall, ob das Schreiben angekommen ist. In Lexware liest er nur. */
export async function resolveReminders(api: Pick<PublicApi, 'get'>, logbook: Logbook, now = Date.now()): Promise<void> {
  for (const { id, at, invoiceId, known = [], outcome: before } of logbook.unresolvedReminders()) {
    const { outcome, detail } = await lookUp(api, invoiceId, known, !recent({ at }, now));
    if (outcome !== 'unclear' || before === undefined) logbook.conclude(id, outcome, `Nachträglich geprüft. ${detail}`.trim());
  }
}

async function lookUp(api: Pick<PublicApi, 'get'>, invoiceId: string, known: string[], settled: boolean): Promise<{ outcome: Outcome; detail: string }> {
  try {
    if (lettersOf(await api.get<Invoice>(`/invoices/${invoiceId}`)).some((v) => !known.includes(v.id))) return { outcome: 'done', detail: '' };
  } catch (error) {
    return { outcome: 'unclear', detail: `Nachsehen gescheitert: ${explain(error)}` };
  }
  return { outcome: settled ? 'failed' : 'unclear', detail: 'An der Rechnung ist nichts Neues zu sehen.' };
}
