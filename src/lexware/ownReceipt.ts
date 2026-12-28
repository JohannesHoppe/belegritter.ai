import { isDeepStrictEqual } from 'node:util';
import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { describeOwn, ownNumber, ownPaper, type OwnReceipt } from '../core/ownReceipt.ts';
import { targetCategory } from '../core/targetCategory.ts';
import { isBusinessMeal } from '../core/businessMeal.ts';
import { isPrivate } from '../core/rules.ts';
import { explain } from '../core/words.ts';
import { textPdf } from '../documents/textPdf.ts';
import { recent, type Logbook, type Trigger } from '../storage/logbook.ts';
import { certainlyNot, noon, type PublicApi } from './publicApi.ts';
import type { Assigned } from './transactions.ts';
import { voucherByNumber } from './trip.ts';

type Reader = Pick<PublicApi, 'get'>;
/** `begun`: Der Beleg steht schon in Lexware, nur die Datei fehlt noch. */
export interface OwnPlan { own: OwnReceipt; category: string; number: string; begun: boolean }

const outgoing = async (api: Reader) => (await api.get<{ id: string; name: string; type: string }[]>('/posting-categories')).filter((c) => c.type === 'outgo');

/** Gibt dem Eigenbeleg eine freie Nummer oder findet ihn wieder. Liest nur. */
export async function planOwn(api: Reader, own: OwnReceipt, wanted: string, today: string): Promise<OwnPlan> {
  if (own.date > today) throw new Error('Der Tag liegt in der Zukunft. Wann hast du bezahlt?');
  const category = targetCategory(wanted, (await outgoing(api)).map((c) => c.name));
  if (isPrivate(category)) throw new Error('Für Privates brauchst du keinen Beleg.');
  if (isBusinessMeal(category)) throw new Error('Ein Geschäftsessen buche ich nur mit der Rechnung aus dem Restaurant.');
  for (let n = 1; ; n++) {
    const number = ownNumber(own.date, n), found = await voucherByNumber(api, number);
    if (!found) return { own, category, number, begun: false };
    if (found.remark !== describeOwn(own) || Math.round(found.totalGrossAmount * 100) !== own.cents) continue;
    if (found.files?.length) throw new Error(`Diesen Eigenbeleg gibt es schon, unter der Nummer ${number}.`);
    return { own, category, number, begun: true };
  }
}

/** Bucht die Ausgabe ohne Umsatzsteuer und hängt den Eigenbeleg an. Bezahlt ist sie damit noch nicht. */
export async function bookOwn(api: Pick<PublicApi, 'get' | 'post' | 'attach'>, logbook: Logbook, { plan, company, today, trigger }: { plan: OwnPlan; company: string; today: string; trigger: Trigger }): Promise<Assigned> {
  const { own, category, number } = plan;
  if (!isDeepStrictEqual(await planOwn(api, own, category, today), plan)) throw new Error('Nicht gebucht: In Lexware hat sich inzwischen etwas geändert. Sag es mir bitte noch einmal.');
  // Die Beschreibung kommt vom Nutzer und lautet beim zweiten Mal oft anders. Tag und Betrag bleiben gleich.
  if (!plan.begun && logbook.open().some((e) => 'own' in e && e.own.date === own.date && e.own.cents === own.cents && recent(e, Date.now()))) throw new Error('Nicht gebucht: Beim letzten Versuch blieb offen, ob es geklappt hat. Versuch es in zehn Minuten noch einmal.');
  const categoryId = (await outgoing(api)).find((c) => c.name === category)!.id, amount = own.cents / 100;
  const entry = logbook.intend({ own: { ...own, number, category }, subject: `${own.payee}, ${german(own.date)}, ${euro(own.cents)}`, trigger, reason: `Von dir bestätigt. ${describeOwn(own)}` });
  let written = plan.begun, result: Assigned = { outcome: 'done', detail: '' };
  try {
    const id = (await voucherByNumber(api, number))?.id ?? (await api.post<{ id: string }>('/vouchers', {
      type: 'purchaseinvoice', voucherStatus: 'open', voucherNumber: number, voucherDate: noon(own.date), dueDate: noon(own.date), totalGrossAmount: amount, totalTaxAmount: 0, taxType: 'gross', useCollectiveContact: true, contactName: own.payee, remark: describeOwn(own),
      voucherItems: [{ amount, taxAmount: 0, taxRatePercent: 0, categoryId }],
    })).id;
    written = true;
    await api.attach(id, textPdf(ownPaper(own, number, company, today)), `Eigenbeleg ${number}.pdf`, 'application/pdf');
  } catch (error) {
    result = { outcome: !written && certainlyNot(error) ? 'failed' : 'unclear', detail: explain(error) };
  }
  return logbook.finish(entry, result);
}
