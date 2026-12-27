import { isDeepStrictEqual } from 'node:util';
import { german } from '../core/day.ts';
import { shiftDay } from '../core/period.ts';
import { euro } from '../core/decide.ts';
import { partCents, takingsItems, takingsNumber, type Side, type Takings, type TakingsItem } from '../core/takings.ts';
import { explain } from '../core/words.ts';
import { recent, type Logbook, type Trigger } from '../storage/logbook.ts';
import { certainlyNot, noon, type PublicApi } from './publicApi.ts';
import type { Assigned } from './transactions.ts';
import { voucherByNumber } from './trip.ts';

type Reader = Pick<PublicApi, 'get'>;
/** Ein Beleg des Plans. `id` steht da, wenn es ihn in Lexware schon gibt. */
export interface TakingsVoucher { side: Side; number: string; name: string; cents: number; items: TakingsItem[]; id?: string; paid?: true }
export interface TakingsPlan { takings: Takings; vouchers: TakingsVoucher[] }

/** Die Auszahlung des Kartenanbieters kommt meist nach Tagen. Bis dahin ist der Beleg nicht überfällig. */
const cardDays = 14;

/** Sieht nach, was von diesem Tag schon gebucht ist. Liest nur. */
export async function planTakings(api: Reader, takings: Takings, today: string): Promise<TakingsPlan> {
  const { date, cash, card, provider } = takings;
  if (date > today) throw new Error('Der Tag liegt in der Zukunft. Sag es mir bitte noch einmal, wenn du die Kasse abgerechnet hast.');
  const { smallBusiness, taxType } = await api.get<{ smallBusiness?: boolean; taxType?: string }>('/profile'), small = smallBusiness || taxType === 'vatfree';
  if (small && [cash, card].some((p) => p.at7 + p.at19 > 0)) throw new Error('In Lexware ist eingestellt, dass du keine Umsatzsteuer ausweist. Nenn mir die Einnahmen bitte ohne Steuersatz.');
  if (!small && cash.untaxed + card.untaxed > 0) throw new Error('Wie viel davon hat 7 % und wie viel 19 % Umsatzsteuer? Das steht auf deinem Kassenbericht.');
  const vouchers: TakingsVoucher[] = [];
  for (const [side, part, name] of [['cash', cash, 'Tageseinnahmen bar'], ['card', card, provider]] as const) {
    const cents = partCents(part), number = takingsNumber(date, side), items = takingsItems(part);
    if (cents === 0) continue;
    if (!name) throw new Error('Wer zahlt dir die Kartenzahlungen aus? Nenn mir bitte den Anbieter, so wie er auf deinem Kontoauszug steht.');
    const found = await voucherByNumber(api, number);
    if (found && Math.round(found.totalGrossAmount * 100) !== cents) throw new Error(`Für den ${german(date)} stehen in Lexware schon ${euro(Math.round(found.totalGrossAmount * 100))}, unter der Nummer ${number}. Stimmt das nicht, ändere den Beleg bitte dort.`);
    vouchers.push({ side, number, name, cents, items, ...(found ? { id: found.id, ...(found.voucherStatus === 'open' ? {} : { paid: true as const }) } : {}) });
  }
  if (vouchers.length === 0) throw new Error('Wie viel hast du eingenommen? Nenn mir bitte die Beträge vom Kassenbericht, bar und mit Karte getrennt.');
  if (vouchers.every((v) => v.id && (v.side === 'card' || v.paid))) throw new Error(`Die Tageseinnahmen vom ${german(date)} sind schon gebucht.`);
  return { takings, vouchers };
}

/** Legt die Belege des Plans an, soweit sie fehlen, und gibt sie mit ihrer Kennung zurück. Ins Kassenbuch kommt der bare erst danach. */
export async function createTakings(api: Pick<PublicApi, 'get' | 'post'>, logbook: Logbook, { plan, today, trigger }: { plan: TakingsPlan; today: string; trigger: Trigger }): Promise<Assigned & { vouchers: TakingsVoucher[] }> {
  const { takings: { date, note } } = plan, about = note ? `: ${note}` : '', fresh = await planTakings(api, plan.takings, today);
  if (!isDeepStrictEqual(fresh, plan)) throw new Error('Nicht gebucht: In Lexware hat sich inzwischen etwas geändert. Sag es mir bitte noch einmal.');
  if (plan.vouchers.every((v) => v.id)) return { outcome: 'done', detail: '', vouchers: plan.vouchers };
  const earlier = logbook.takings().filter((e) => e.takings.date === date && (e.outcome ?? 'unclear') === 'unclear');
  if (earlier.some((e) => recent(e, Date.now()))) throw new Error('Nicht gebucht: Beim letzten Versuch blieb offen, ob es geklappt hat. Versuch es in zehn Minuten noch einmal.');
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const idOf = (name: string) => {
    const found = categories.find((c) => c.type === 'income' && c.name === name);
    if (!found) throw new Error(`Nicht gebucht: Die Kategorie „${name}“ gibt es in diesem Konto nicht.`);
    return found.id;
  };
  const missing = plan.vouchers.filter((v) => !v.id).map((v) => ({ ...v, body: v.items.map((i) => ({ amount: i.cents / 100, taxAmount: i.taxCents / 100, taxRatePercent: i.taxPercent, categoryId: idOf(i.category) })) }));

  const entry = logbook.intend({ takings: { date, vouchers: missing.map(({ number, cents }) => ({ number, cents })) }, subject: `Tageseinnahmen vom ${german(date)}, ${euro(missing.reduce((sum, v) => sum + v.cents, 0))}${about}`, trigger, reason: 'Du hast die Beträge genannt und zugestimmt.' });
  const made = new Map<string, string>();
  let result: Assigned;
  try {
    for (const { number, name, side, cents, items, body } of missing) {
      const { id } = await api.post<{ id: string }>('/vouchers', {
        type: 'salesinvoice', voucherStatus: 'open', voucherNumber: number, voucherDate: noon(date), dueDate: noon(side === 'card' ? shiftDay(date, cardDays) : date), totalGrossAmount: cents / 100, totalTaxAmount: items.reduce((sum, i) => sum + i.taxCents, 0) / 100,
        taxType: 'gross', useCollectiveContact: true, contactName: name, remark: `Tageseinnahmen ${side === 'card' ? 'mit Karte' : 'bar'}${about}`.slice(0, 255), voucherItems: body,
      });
      made.set(number, id);
      const { totalGrossAmount } = await api.get<{ totalGrossAmount: number }>(`/vouchers/${id}`);
      if (Math.round(totalGrossAmount * 100) !== cents) throw new Error(`${number} lautet in Lexware auf einen anderen Betrag.`);
    }
    result = { outcome: 'done', detail: '' };
  } catch (error) {
    result = { outcome: made.size === 0 && certainlyNot(error) ? 'failed' : 'unclear', detail: explain(error) };
  }
  result = await logbook.finish(entry, result);
  if (result.outcome === 'done') for (const { id } of earlier) logbook.conclude(id, 'done', 'Beim nächsten Versuch fertig gebucht.');
  return { ...result, vouchers: plan.vouchers.map((v) => (made.has(v.number) ? { ...v, id: made.get(v.number)! } : v)) };
}
