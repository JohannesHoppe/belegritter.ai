import { explain } from '../core/words.ts';
import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { recent, type Logbook, type Outcome, type Trigger } from '../storage/logbook.ts';
import type { Booked } from './bookVoucher.ts';
import { LexwareError, type PublicApi } from './publicApi.ts';

interface Invoice {
  voucherStatus: string; voucherNumber: string; voucherDate: string; dueDate?: string; language?: string; address: Record<string, unknown> & { name: string };
  taxConditions: { taxType: string } & Record<string, unknown>; totalPrice: { currency: string }; relatedVouchers?: { id: string; voucherNumber?: string; voucherType: string }[];
}

/** So nennt Lexware eine Mahnung an der Rechnung, zu der sie gehört. */
const reminderOf = (invoice: Invoice) => invoice.relatedVouchers?.find((v) => v.voucherType === 'dun');

/**
 * Legt zu einer überfälligen Rechnung eine Zahlungserinnerung an. Sie ist in Lexware immer ein Entwurf, verschickt wird nichts.
 * Erst steht die Absicht im Logbuch, dann wird geschrieben, dann an der Rechnung nachgesehen. Solange ein früherer Versuch ungeklärt ist, geht kein zweiter hinaus.
 */
export async function createReminder(api: Pick<PublicApi, 'get' | 'post'>, logbook: Logbook, { invoiceId, today, trigger }: { invoiceId: string; today: string; trigger: Trigger }): Promise<Booked> {
  const refuse = (why: string): never => { throw new Error(`Keine Zahlungserinnerung angelegt: ${why}`); };
  const invoice = await api.get<Invoice>(`/invoices/${invoiceId}`);
  const { openAmount } = await api.get<{ openAmount: number }>(`/payments/${invoiceId}`);
  const openCents = Math.round(openAmount * 100);
  if (!['open', 'overdue'].includes(invoice.voucherStatus) || openCents <= 0) refuse('Die Rechnung ist nicht mehr offen.');
  const { dueDate } = invoice;
  if (!dueDate || dueDate.slice(0, 10) >= today) return refuse('Die Rechnung ist noch nicht überfällig.');
  if (invoice.totalPrice.currency !== 'EUR') refuse('Die Rechnung lautet nicht auf Euro. Schreib die Erinnerung bitte in Lexware.');
  if ((invoice.language ?? 'de') !== 'de') refuse('Die Rechnung ist nicht auf Deutsch geschrieben. Schreib die Erinnerung bitte in Lexware.');
  const existing = reminderOf(invoice);
  if (existing) refuse(`Zu dieser Rechnung liegt in Lexware schon eine${existing.voucherNumber ? ` mit der Nummer ${existing.voucherNumber}` : ''}.`);
  if (logbook.unresolvedReminders().some((e) => e.invoiceId === invoiceId)) refuse('Beim letzten Versuch blieb offen, ob es geklappt hat. Lexware zeigt es manchmal erst nach einigen Minuten. Versuch es in zehn Minuten noch einmal.');

  const { voucherNumber: number, taxConditions } = invoice;
  const { contactPerson: _, ...address } = invoice.address;
  const entry = logbook.intend({ invoiceId, openCents, subject: `${address.name}, Rechnung ${number}, ${euro(openCents)}`, trigger, reason: `Die Rechnung war am ${german(dueDate)} fällig, offen sind noch ${euro(openCents)}.` });
  let problem: unknown;
  try {
    await api.post(`/dunnings?precedingSalesVoucherId=${invoiceId}`, {
      voucherDate: `${today}T00:00:00.000+01:00`, title: 'Zahlungserinnerung', address, taxConditions, shippingConditions: { shippingType: 'none' }, totalPrice: { currency: 'EUR' },
      // Die Umsatzsteuer steht schon auf der Rechnung. Hier geht es nur noch um den offenen Betrag.
      lineItems: [{ type: 'custom', name: `Offener Betrag aus Rechnung ${number}`, quantity: 1, unitName: 'Rechnung', discountPercentage: 0, unitPrice: { currency: 'EUR', [taxConditions.taxType === 'gross' ? 'grossAmount' : 'netAmount']: openCents / 100, taxRatePercentage: 0 } }],
      introduction: `Unsere Rechnung ${number} vom ${german(invoice.voucherDate)} war am ${german(dueDate)} fällig. Offen sind noch ${euro(openCents)}. Sicher ist es nur untergegangen: Bitte überweisen Sie den Betrag in den nächsten Tagen.`,
    });
  } catch (error) {
    problem = error;
  }
  const refused = problem instanceof LexwareError && problem.status < 500;
  const { outcome, detail } = await lookUp(api, invoiceId, refused);
  const why = [problem instanceof Error ? problem.message : '', detail].filter(Boolean).join(' ');
  logbook.conclude(entry, outcome, why);
  return { entry, outcome, detail: why };
}

/** Klärt nach einem Absturz oder Netzausfall, ob die Erinnerung angekommen ist. In Lexware liest er nur. */
export async function resolveReminders(api: Pick<PublicApi, 'get'>, logbook: Logbook, now = Date.now()): Promise<void> {
  for (const { id, at, invoiceId, outcome: known } of logbook.unresolvedReminders()) {
    const { outcome, detail } = await lookUp(api, invoiceId, !recent({ at }, now));
    if (outcome !== 'unclear' || known === undefined) logbook.conclude(id, outcome, `Nachträglich geprüft. ${detail}`.trim());
  }
}

async function lookUp(api: Pick<PublicApi, 'get'>, invoiceId: string, settled: boolean): Promise<{ outcome: Outcome; detail: string }> {
  try {
    if (reminderOf(await api.get<Invoice>(`/invoices/${invoiceId}`))) return { outcome: 'done', detail: '' };
  } catch (error) {
    return { outcome: 'unclear', detail: `Nachsehen gescheitert: ${explain(error)}` };
  }
  return { outcome: settled ? 'failed' : 'unclear', detail: 'An der Rechnung steht keine Zahlungserinnerung.' };
}
