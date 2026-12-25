import { isDeepStrictEqual } from 'node:util';
import { settledStates, type Entry } from '../core/books.ts';
import { euro } from '../core/decide.ts';
import { containsName, plain } from '../core/rules.ts';
import { bookVoucher, NotBooked, readState, resolveOpen, type Booked } from '../lexware/bookVoucher.ts';
import type { PublicApi } from '../lexware/publicApi.ts';
import type { Logbook, LogEntry, VoucherState } from '../storage/logbook.ts';

/** Eine Umbuchung, so wie der Nutzer sie vor dem Ja sieht. */
export interface RebookPlan { voucherId: string; supplier: string; number?: string; items: VoucherState['items']; from: string; to: string; credit: boolean }

const refuse = (why: string): never => { throw new NotBooked(`Nicht umgebucht: ${why}`); };
/** Hier änderte sich mit der Kategorie auch die Umsatzsteuer. Welche dann gilt, entscheidet nicht Belegritter. */
const otherTax = /privat|§\s?13b|innergemeinschaftlich|umsatzsteuer|vorsteuer/i;

/** Die Kategorie, auf die umgebucht werden soll. Zuerst zählt, was wörtlich im Satz steht, dann ein Teil des Namens, wie „Bewirtung“. */
export function targetCategory(text: string, names: string[], current: string, said?: string): string {
  const written = names.filter((n) => containsName(text, n)), others = written.filter((n) => n !== current);
  // „Miete/Pacht“ enthält „Miete“: Gemeint ist der längere Name.
  const full = others.filter((n) => !others.some((o) => o !== n && containsName(o, n)));
  if (full.length === 1) return full[0]!;
  if (full.length > 1) return refuse(`In deinem Satz stehen mehrere Kategorien: ${full.join(', ')}. Nenn mir bitte nur die richtige.`);
  const after = /(?<!\p{L})(?:auf|als|unter|zu)\s+([\p{L}\d-]{4,})(?!.*(?<!\p{L})(?:auf|als|unter|zu)\s+\p{L})/iu.exec(text)?.[1];
  for (const word of [after, said]) {
    if (!word) continue;
    const near = names.filter((n) => plain(n).includes(plain(word)));
    if (near.length === 1) return near[0]!;
    if (near.length > 1) return refuse(`Zu „${word}“ passen mehrere Kategorien: ${near.slice(0, 8).join(', ')}. Sag es mir bitte noch einmal mit dem ganzen Namen.`);
  }
  if (written.includes(current)) return current;
  return refuse(said ? `Die Kategorie „${said}“ finde ich in Lexware nicht.` : 'Auf welche Kategorie? Sag es mir bitte noch einmal, etwa: Buch den Beleg von Rabenpost auf Porto um.');
}

/** Sieht nach, wie der Beleg heute gebucht ist und wie er danach wäre. Ändert nichts. */
export async function planRebook(api: Pick<PublicApi, 'get'>, entry: Entry, text: string, said?: string): Promise<RebookPlan> {
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const { state, type, number } = await readState(api, entry.id, categories);
  if (!settledStates.includes(state.status)) refuse('Der Beleg ist noch gar nicht gebucht. Sag mir: Buche die neuen Belege.');
  if (state.status !== 'open') refuse('Der Beleg ist schon bezahlt oder mit einer Zahlung verknüpft. Sag mir zuerst, dass ich die Zuordnung der Zahlung lösen soll.');
  const [from, ...more] = [...new Set(state.items.map((i) => i.category))];
  if (!from || more.length > 0) return refuse(`Der Beleg ist auf mehrere Kategorien aufgeteilt: ${[from, ...more].join(', ')}. Ändere ihn bitte in Lexware.`);
  const to = targetCategory(text, categories.filter((c) => c.type === 'outgo').map((c) => c.name), from, said);
  if (to === from) refuse(`Der Beleg steht schon auf ${from}.`);
  if (otherTax.test(from) || otherTax.test(to)) refuse(`Bei ${otherTax.test(to) ? to : from} ändert sich auch die Umsatzsteuer. Buch das bitte in Lexware um.`);
  return { voucherId: entry.id, supplier: entry.name || 'Unbekannter Lieferant', ...(number ? { number } : {}), items: state.items, from, to, credit: type === 'purchasecreditnote' };
}

/** Bucht um, was der Nutzer gesehen und bestätigt hat. Beträge und Steuersätze bleiben, wie sie sind. */
export async function rebook(api: Pick<PublicApi, 'get' | 'put'>, logbook: Logbook, plan: RebookPlan, sentence: string): Promise<Booked> {
  await resolveOpen(api, logbook);
  if (logbook.unresolved().length > 0) refuse('Im Logbuch steht eine Buchung mit unklarem Ergebnis. Erst wenn sie geklärt ist, geht es weiter.');
  if (!isDeepStrictEqual((await readState(api, plan.voucherId)).state.items, plan.items)) refuse('Der Beleg ist in Lexware inzwischen anders gebucht. Ich lasse ihn, wie er ist.');
  const earlier = logbook.list().filter((e): e is LogEntry => 'voucherId' in e && e.voucherId === plan.voucherId && e.outcome === 'done' && !isDeepStrictEqual(e.before.items, e.after.items)).at(-1);
  return bookVoucher(api, logbook, {
    voucherId: plan.voucherId, supplier: plan.supplier, trigger: { kind: 'user', device: 'desktop' }, reason: `Du hast geschrieben: „${sentence}“`, ...(earlier ? { corrects: earlier.id } : {}),
    shares: plan.items.map(({ taxPercent, grossCents, taxCents }) => ({ category: plan.to, taxPercent, taxCents, grossCents: plan.credit ? -grossCents : grossCents, rule: '' })),
  });
}

export const describeItems = (items: VoucherState['items']) => items.map((i) => `${euro(i.grossCents)} mit ${i.taxPercent} % Umsatzsteuer`).join(', ');
