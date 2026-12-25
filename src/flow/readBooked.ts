import { chosenCategories } from '../core/businessMeal.ts';
import { collectiveContact, settledStates } from '../core/books.ts';
import type { Booked } from '../core/decide.ts';
import { minEvidence } from '../core/learn.ts';
import { containsName, plain, type Rule } from '../core/rules.ts';
import { readEntries } from '../lexware/readBooks.ts';
import type { PublicApi } from '../lexware/publicApi.ts';

/** Zwei Jahre mit einer Rechnung im Monat und einigen dazwischen. So bleibt auch der Jahresabschluss des Steuerberaters sichtbar. */
const perSupplier = 30;
/** So viele zeigen meist schon, ob es bei einem Lieferanten überhaupt eine Regel gibt. */
const firstLook = 10;
/** Bei zwei Anfragen je Sekunde sind das rund drei Minuten. */
const enough = 300;

/**
 * Was in Lexware schon auf Kategorien gebucht ist, als Grundlage für Regelvorschläge. Es zählen die letzten zwei Jahre, denn ältere Gewohnheiten sagen wenig über heute.
 * Jeder Beleg kostet eine Anfrage. Deshalb kommen die Lieferanten mit den meisten Belegen zuerst dran, denn bei ihnen spart eine Regel am meisten, und wer zu wenige für einen Vorschlag hat, gar nicht.
 */
export async function readBooked(api: Pick<PublicApi, 'get'>, today: string, rules: Rule[] = [], mayContinue: () => void = () => {}, declined: string[] = []): Promise<Booked[]> {
  const from = `${Number(today.slice(0, 4)) - 2}${today.slice(4)}`;
  const categories = new Map((await api.get<{ id: string; name: string }[]>('/posting-categories')).map((c) => [c.id, c.name]));
  const entries = (await readEntries(api)).filter((e) => e.type === 'purchaseinvoice' && settledStates.includes(e.status) && e.name && !collectiveContact.test(e.name) && (e.date ?? '') >= from);
  const bySupplier = Map.groupBy(entries.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')), (e) => plain(e.name));
  // Wer schon eine Regel hat oder keine bekommen soll, kommt zuletzt dran. Sonst bliebe bei vielen Lieferanten für die übrigen nie etwas übrig.
  const known = (group: typeof entries) => Number(declined.includes(plain(group[0]!.name)) || rules.some((r) => r.type === 'book' && r.when.suppliers?.some((name) => containsName(group[0]!.name, name))));
  const chosen: typeof entries = [];
  const groups = [...bySupplier.values()].filter((g) => g.length >= minEvidence).sort((a, b) => known(a) - known(b) || b.length - a.length);
  // Erst von allen einige, dann mehr. Sonst belegten wenige Lieferanten, bei denen keine Regel herauskommt, jedes Mal alle Plätze.
  for (const [from, to] of [[0, firstLook], [firstLook, perSupplier]] as const) for (const group of groups) if (chosen.length < enough) chosen.push(...group.slice(from, to));
  const result: Booked[] = [];
  for (const entry of chosen) {
    mayContinue();
    const { voucherItems } = await api.get<{ voucherItems: { categoryId: string }[] }>(`/vouchers/${entry.id}`);
    result.push({
      id: entry.id, kind: 'invoice', supplier: entry.name, grossCents: entry.grossCents, ibans: [], positions: [], ...(entry.number ? { number: entry.number } : {}), ...(entry.date ? { date: entry.date } : {}),
      categories: chosenCategories(voucherItems.map((i) => categories.get(i.categoryId) ?? i.categoryId)),
    });
  }
  return result;
}
