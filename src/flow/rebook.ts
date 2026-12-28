import { isDeepStrictEqual } from 'node:util';
import { isAsset } from '../core/assets.ts';
import { describeMeal, isBusinessMeal, mealOnReceipt, type Meal } from '../core/businessMeal.ts';
import { settledStates, type Entry } from '../core/books.ts';
import { euro } from '../core/decide.ts';
import { targetCategory } from '../core/targetCategory.ts';
import { wishOf } from '../core/words.ts';
import { bookVoucher, NotBooked, readState, resolveOpen, stillUnclear, type Booked, paymentUnclear } from '../lexware/bookVoucher.ts';
import type { PublicApi } from '../lexware/publicApi.ts';
import type { Logbook, LogEntry, VoucherState } from '../storage/logbook.ts';

/** Eine Umbuchung, so wie der Nutzer sie vor dem Ja sieht. */
export interface RebookPlan { voucherId: string; supplier: string; number?: string; items: VoucherState['items']; from: string; to: string; credit: boolean; meal?: Meal; /** Anlass und Teilnehmer fehlen noch. */ needsMeal?: true }

const refuse = (why: string): never => { throw new NotBooked(`Nicht umgebucht: ${why}`); };
/** Hier änderte sich mit der Kategorie auch die Umsatzsteuer. Welche dann gilt, entscheidet nicht Belegritter. */
export const otherTax = /privat|§\s?13b|innergemeinschaftlich|umsatzsteuer|vorsteuer/i;

/** Sieht nach, wie der Beleg heute gebucht ist und wie er danach wäre. Ändert nichts. */
export async function planRebook(api: Pick<PublicApi, 'get'>, entry: Entry, category: string, { meal, text = '' }: { meal?: Meal; /** Der gelesene Text des Belegs. */ text?: string } = {}): Promise<RebookPlan> {
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const { state, type, number } = await readState(api, entry.id, categories);
  if (!settledStates.includes(state.status)) refuse('Der Beleg ist noch gar nicht gebucht. Sag mir: Buche die neuen Belege.');
  if (state.status !== 'open') refuse('Der Beleg ist schon bezahlt oder mit einer Zahlung verknüpft. Sag mir zuerst, dass ich die Zuordnung der Zahlung lösen soll.');
  const [from, ...more] = [...new Set(state.items.map((i) => i.category))];
  if (!from || more.length > 0) return refuse(`Der Beleg ist auf mehrere Kategorien aufgeteilt: ${[from, ...more].join(', ')}. Ändere ihn bitte in Lexware.`);
  const to = targetCategory(category, categories.filter((c) => c.type === 'outgo').map((c) => c.name));
  if (to === from) refuse(`Der Beleg steht schon auf ${from}.`);
  if (otherTax.test(from) || otherTax.test(to)) refuse(`Bei ${otherTax.test(to) ? to : from} ändert sich auch die Umsatzsteuer. Buch das bitte in Lexware um.`);
  if (state.items.length > 1 && isAsset(to)) refuse('Auf eine Kategorie des Anlagevermögens nimmt Lexware nur Belege mit einer einzigen Position.');
  const eaten = isBusinessMeal(to) && !state.remark?.trim() && !mealOnReceipt(text);
  return { ...(eaten ? meal ? { meal } : { needsMeal: true as const } : {}), voucherId: entry.id, supplier: entry.name || 'Unbekannter Lieferant', ...(number ? { number } : {}), items: state.items, from, to, credit: type === 'purchasecreditnote' };
}

/** Bucht um, was der Nutzer gesehen und bestätigt hat. Beträge und Steuersätze bleiben, wie sie sind. */
export async function rebook(api: Pick<PublicApi, 'get' | 'put'>, logbook: Logbook, plan: RebookPlan, sentence: string): Promise<Booked> {
  if (plan.needsMeal) refuse('Zu einem Geschäftsessen gehören Anlass und Teilnehmer.');
  await resolveOpen(api, logbook);
  const unclear = paymentUnclear(logbook, plan.voucherId);
  if (unclear) refuse(stillUnclear(unclear));
  if (!isDeepStrictEqual((await readState(api, plan.voucherId)).state.items, plan.items)) refuse('Der Beleg ist in Lexware inzwischen anders gebucht. Ich lasse ihn, wie er ist.');
  const earlier = logbook.list().filter((e): e is LogEntry => 'voucherId' in e && e.voucherId === plan.voucherId && e.outcome === 'done' && !isDeepStrictEqual(e.before.items, e.after.items)).at(-1);
  return bookVoucher(api, logbook, {
    voucherId: plan.voucherId, supplier: plan.supplier, ...(plan.meal ? { remark: describeMeal(plan.meal) } : {}), trigger: { kind: 'user', device: 'desktop' }, reason: wishOf(sentence), ...(earlier ? { corrects: earlier.id } : {}),
    shares: plan.items.map(({ taxPercent, grossCents, taxCents }) => ({ category: plan.to, taxPercent, taxCents, grossCents: plan.credit ? -grossCents : grossCents, rule: '' })),
  });
}

export const describeItems = (items: VoucherState['items']) => items.map((i) => `${euro(i.grossCents)} mit ${i.taxPercent} % Umsatzsteuer`).join(', ');
