import type { Changed, Position } from './changeItems.ts';
import { euro } from './decide.ts';
import { containsName, plain } from './rules.ts';
import type { Discount } from './salesDraft.ts';

/** Was an einem Entwurf anders werden soll, in festen Feldern. `at` zählt die Positionen ab 0. */
export interface ItemsWish {
  change: { at: number; quantity?: number; unitCents?: number; discountPercent?: number }[];
  remove: number[];
  add: { name: string; quantity: number; unit: string; unitCents: number; taxPercent?: number }[];
  /** Auf alles. `{ cents: 0 }` heißt ohne Rabatt, fehlt es, bleibt der alte. */
  discount?: Discount;
}

const german = new Intl.NumberFormat('de-DE');
/** Sätze, die Lexware neben anderen im selben Beleg annimmt. 0 % hat etwa eine Abgabe, die nur weitergereicht wird. */
const germanRates = [0, 7, 19];
const percentage = (p: number) => p >= 0 && p < 100;

/** Wendet die Änderungen an. Was nicht aufgeht, steht in `why`, statt still übergangen zu werden. */
export function applyItems(before: Position[], { change, remove, add, discount }: ItemsWish): Changed | { why: string } {
  const items: (Position | undefined)[] = before.map((i) => ({ ...i })), said: string[] = [], rates = [...new Set(before.map((i) => i.taxPercent))];
  const touched = [...change.map((c) => c.at), ...remove];
  const missing = touched.find((at) => !before[at]);
  if (missing !== undefined) return { why: `Eine Position ${missing + 1} gibt es im Entwurf nicht.` };
  if (new Set(touched).size < touched.length) return { why: 'Dieselbe Position soll zweimal geändert werden.' };
  for (const { at, quantity, unitCents, discountPercent } of change) {
    const item = items[at]!;
    if (quantity !== undefined && !(quantity > 0)) return { why: `Die Menge für „${item.name}“ muss größer als null sein.` };
    if (unitCents !== undefined && !(Number.isInteger(unitCents) && unitCents > 0)) return { why: `Der Preis für „${item.name}“ muss größer als null sein.` };
    if (discountPercent !== undefined && !percentage(discountPercent)) return { why: `Der Rabatt für „${item.name}“ muss zwischen 0 und 100 % liegen.` };
    if (quantity !== undefined && quantity !== item.quantity) { said.push(`${item.name}: Menge ${german.format(quantity)} statt ${german.format(item.quantity)}`); item.quantity = quantity; }
    if (unitCents !== undefined && unitCents !== item.unitCents) { said.push(`${item.name}: ${euro(unitCents)} statt ${euro(item.unitCents)}${/^pauschal/i.test(item.unit) ? '' : ` je ${item.unit}`}`); item.unitCents = unitCents; }
    if (discountPercent !== undefined && discountPercent !== (item.discountPercent ?? 0)) { said.push(discountPercent === 0 ? `${item.name}: ohne Rabatt` : `${item.name}: ${german.format(discountPercent)} % Rabatt`); item.discountPercent = discountPercent; }
  }
  for (const at of remove) { said.push(`Ohne: ${before[at]!.name}`); items[at] = undefined; }
  const added: Position[] = [];
  for (const { name, quantity, unit, unitCents, taxPercent } of add) {
    if (!name.trim() || !(quantity > 0) || !(Number.isInteger(unitCents) && unitCents > 0)) return { why: 'Eine neue Position braucht Bezeichnung, Menge und Preis über 0.' };
    const rate = taxPercent ?? (rates.length === 1 ? rates[0] : undefined);
    // Weist der Beleg nirgends Umsatzsteuer aus, darf der Betrieb womöglich keine berechnen.
    const possible = rates.some((r) => r > 0) ? [...new Set([...rates, ...germanRates])].sort((x, y) => x - y) : rates;
    if (rate === undefined || !possible.includes(rate)) return { why: `Für „${name.trim()}“ fehlt der Steuersatz. Möglich ${possible.length === 1 ? 'ist' : 'sind'} hier ${possible.map((r) => `${r} %`).join(' oder ')}.` };
    added.push({ name: name.trim(), quantity, unit: unit.trim() || 'pauschal', unitCents, taxPercent: rate });
    said.push(`Neu: ${name.trim()}${rates.includes(rate) ? '' : rate === 0 ? ', ohne Umsatzsteuer' : `, mit ${rate} % Umsatzsteuer`}`);
  }
  if (discount?.percent !== undefined && !percentage(discount.percent)) return { why: 'Der Rabatt auf alles muss zwischen 0 und 100 % liegen.' };
  if (discount?.cents !== undefined && !(Number.isInteger(discount.cents) && discount.cents >= 0)) return { why: 'Der Rabatt auf alles darf nicht negativ sein.' };
  if (discount) said.push(discount.percent ? `Rabatt auf alles: ${german.format(discount.percent)} %` : discount.cents ? `Rabatt auf alles: ${euro(discount.cents)}` : 'Ohne Rabatt auf alles');
  if (said.length === 0) return { why: 'So steht es schon im Entwurf, es ändert sich nichts.' };
  if (added.length === 0 && items.every((i) => !i)) return { why: 'Dann bliebe keine Position übrig.' };
  return { items, added, ...(discount ? { discount } : {}), said };
}

/** Wie `ItemsWish`, nur mit den Bezeichnungen statt der Stellen. Für eine Vorlage, deren Positionen vorher niemand gesehen hat. */
export interface NamedItemsWish { change: { item: string; quantity?: number; unitCents?: number; discountPercent?: number }[]; remove: string[]; add: ItemsWish['add']; discount?: Discount }

/** Findet zu jeder Bezeichnung die eine Position. Sonst nennt `why` alle, damit der nächste Versuch passt. */
export function atPlaces(before: Position[], { change, remove, add, discount }: NamedItemsWish): ItemsWish | { why: string } {
  const place = (item: string): number => {
    const exact = before.flatMap((p, at) => (plain(p.name) === plain(item) ? [at] : [])), near = exact.length > 0 ? exact : before.flatMap((p, at) => (containsName(p.name, item) ? [at] : []));
    return near.length === 1 ? near[0]! : -1;
  };
  const unknown = [...change.map((c) => c.item), ...remove].find((item) => place(item) < 0);
  if (unknown !== undefined) return { why: `„${unknown}“ ist in der Vorlage keine eindeutige Position. Dort stehen: ${before.map((p) => `${p.name} (${german.format(p.quantity)} ${p.unit})`).join('; ')}` };
  return { change: change.map(({ item, ...now }) => ({ at: place(item), ...now })), remove: remove.map(place), add, ...(discount ? { discount } : {}) };
}
