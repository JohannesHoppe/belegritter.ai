import { countedInMonth, isCredit, isExpense, type Entry } from '../core/books.ts';
import { monthsIn } from '../core/period.ts';
import { readShares, settled, type Known } from '../lexware/readBooks.ts';
import type { PublicApi } from '../lexware/publicApi.ts';
import { categoriesLike } from './binder.ts';

/** `categories` und `names`: Was davon gezählt wurde, damit der Nutzer sieht, ob es das Gemeinte ist. */
export interface Spent { count: number; cents: number; categories: string[]; names: string[] }

/** So viele Belege liest er auf einmal, danach sieht der Nutzer, wie weit er ist. */
const portion = 50;
/** Mehr als zwei Anfragen in der Sekunde erlaubt Lexware nicht, mit Antwortzeit sind es weniger. */
const perMinute = 90;

/** Summiert die gebuchten Ausgaben einer Kategorie. Welche Kategorie ein Beleg hat, steht nur an ihm selbst, deshalb liest es jeden einmal einzeln. Ändert in Lexware nichts. */
export async function spentOn(api: Pick<PublicApi, 'get'>, known: Known, entries: Entry[], { from, to, category }: { from: string; to: string; category: string }, step: (text: string, work: () => Promise<void>) => Promise<void>, mayContinue: () => void = () => {}): Promise<Spent> {
  // Erst die Kategorie: Gibt es sie nicht, soll niemand minutenlang darauf warten.
  const { wanted, names } = await categoriesLike(api, category);
  const counted = monthsIn({ from, to }).flatMap((m) => countedInMonth(entries, m)).filter((e) => isExpense(e.type)), sharesOf = new Map(counted.map((e) => [e.id, settled(e) ? known.of(e.id, e.updated ?? '') : undefined]));
  const unread = counted.filter((e) => !sharesOf.get(e.id));
  for (let at = 0; at < unread.length; at += portion) {
    const minutes = Math.ceil((unread.length - at) / perMinute);
    await step(`Ich lese, unter welcher Kategorie deine Ausgaben stehen${unread.length > portion ? `: ${at} von ${unread.length} fertig, noch etwa ${minutes === 1 ? 'eine Minute' : `${minutes} Minuten`}` : ''}.`, async () => {
      for (const entry of unread.slice(at, at + portion)) {
        mayContinue();
        sharesOf.set(entry.id, await readShares(api, entry, settled(entry) ? known : undefined));
      }
    });
  }
  const found = counted.flatMap((entry) => {
    const shares = sharesOf.get(entry.id)!.filter((s) => wanted.has(s.categoryId));
    return shares.length > 0 ? [{ entry, shares, cents: (isCredit(entry.type) ? -1 : 1) * shares.reduce((sum, s) => sum + s.cents, 0) }] : [];
  });
  return { count: found.length, cents: found.reduce((sum, f) => sum + f.cents, 0), categories: [...new Set(found.flatMap((f) => f.shares.map((s) => names.get(s.categoryId)!)))], names: [...new Set(found.map((f) => f.entry.name))] };
}
