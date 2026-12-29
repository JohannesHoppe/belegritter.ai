import { countedInMonth, isCredit, isExpense, type Entry } from '../core/books.ts';
import { shiftMonth } from '../core/period.ts';
import type { PublicApi } from '../lexware/publicApi.ts';
import { categoriesLike, inCategories, type Voucher } from './binder.ts';

/** `categories` und `names`: Was davon gezählt wurde, damit der Nutzer sieht, ob es das Gemeinte ist. */
export interface Spent { count: number; cents: number; categories: string[]; names: string[] }

/** Summiert die gebuchten Ausgaben einer Kategorie. Welche Kategorie ein Beleg hat, steht nur an ihm selbst, deshalb liest es jeden einzeln. Ändert nichts. */
export async function spentOn(api: Pick<PublicApi, 'get'>, entries: Entry[], { from, to, category }: { from: string; to: string; category: string }, mayContinue: () => void = () => {}): Promise<Spent> {
  const { wanted, names } = await categoriesLike(api, category), found: { entry: Entry; cents: number }[] = [], used = new Set<string>();
  const months: string[] = [];
  for (let m = from; m <= to; m = shiftMonth(m, 1)) months.push(m);
  for (const entry of months.flatMap((m) => countedInMonth(entries, m)).filter((e) => isExpense(e.type))) {
    mayContinue();
    const voucher = await api.get<Voucher>(`/vouchers/${entry.id}`), { items, cents } = inCategories(voucher, wanted);
    if (items.length === 0) continue;
    for (const i of items) used.add(names.get(i.categoryId)!);
    found.push({ entry, cents: (isCredit(entry.type) ? -1 : 1) * cents });
  }
  return { count: found.length, cents: found.reduce((sum, f) => sum + f.cents, 0), categories: [...used], names: [...new Set(found.map((f) => f.entry.name))] };
}
