import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { rateTax, type Rate } from '../core/taxPlan.ts';
import { recent, type Logbook, type Trigger } from '../storage/logbook.ts';
import { noon, type PublicApi } from './publicApi.ts';
import type { Assigned } from './transactions.ts';
import { voucherByNumber } from './trip.ts';
import { bookWithFile, type PaperFile } from './voucherWithFile.ts';

type Reader = Pick<PublicApi, 'get'>;
/** Der Beleg zu einer Vorauszahlung. `begun`: Er steht schon in Lexware, nur der Bescheid fehlt noch daran. */
export interface TaxReceiptPlan { rate: Rate; number: string; /** Zugleich die Kategorie in Lexware. */ name: string; payee: string; begun: boolean; /** Die Abbuchung ist schon auf dem Konto. */ debited?: true }

const describe = (name: string, { day }: Rate) => `${name}, Vorauszahlung zum ${german(day)} laut Bescheid`;

/** Je Steuer und Termin gibt es eine feste Nummer, daran erkennt er den Beleg wieder. Steht er schon mit dem Bescheid da, gibt es nichts zu tun. Liest nur. */
export async function planTaxReceipt(api: Reader, rate: Rate, company: boolean): Promise<TaxReceiptPlan | undefined> {
  const name = rateTax(rate, company), number = `${name}-${rate.day}`, found = await voucherByNumber(api, number);
  if (found && Math.round(found.totalGrossAmount * 100) !== rate.cents) throw new Error(`In Lexware steht zu diesem Termin schon ein Beleg über ${euro(Math.round(found.totalGrossAmount * 100))}, unter der Nummer ${number}. Hat sich der Betrag geändert, lösch ihn dort bitte zuerst.`);
  if (found?.files?.length) return undefined;
  return { rate, number, name, payee: rate.tax === 'trade' ? 'Gemeinde' : 'Finanzamt', begun: found !== undefined };
}

/** Bucht die Rate ohne Umsatzsteuer, mit dem Bescheid als Anhang. Bezahlt ist sie damit noch nicht. */
export async function bookTaxReceipt(api: Pick<PublicApi, 'get' | 'post' | 'attach'>, logbook: Logbook, { plan, company, paper, trigger }: { plan: TaxReceiptPlan; company: boolean; paper: PaperFile; trigger: Trigger }): Promise<Assigned> {
  const { rate, number, name, payee } = plan, now = await planTaxReceipt(api, rate, company);
  if (!now) throw new Error(`Diesen Beleg gibt es schon, unter der Nummer ${number}.`);
  if (!now.begun && logbook.open().some((e) => 'taxBill' in e && e.taxBill.number === number && recent(e, Date.now()))) throw new Error('Nicht gebucht: Beim letzten Versuch blieb offen, ob es geklappt hat. Versuch es in zehn Minuten noch einmal.');
  const category = (await api.get<{ id: string; name: string; type: string }[]>('/posting-categories')).find((c) => c.type === 'outgo' && c.name === name);
  if (!category) throw new Error(`Die Kategorie ${name} finde ich in Lexware nicht.`);
  const amount = rate.cents / 100, entry = logbook.intend({ taxBill: { number, name, cents: rate.cents, due: rate.day }, subject: `${payee}, ${german(rate.day)}, ${euro(rate.cents)}`, trigger, reason: `Von dir bestätigt. ${describe(name, rate)}.` });
  return logbook.finish(entry, await bookWithFile(api, number, now.begun, {
    type: 'purchaseinvoice', voucherStatus: 'open', voucherDate: noon(rate.day), dueDate: noon(rate.day), totalGrossAmount: amount, totalTaxAmount: 0, taxType: 'gross', useCollectiveContact: true, contactName: payee, remark: describe(name, rate),
    voucherItems: [{ amount, taxAmount: 0, taxRatePercent: 0, categoryId: category.id }],
  }, paper));
}
