/** Zu einem Geschäftsessen gehört, warum und mit wem. */
export interface Meal { occasion: string; guests: string }

/** Lexware fasst in der Beschreibung eines Belegs höchstens 255 Zeichen. Zusammen mit den Wörtern davor passt beides hinein. */
export const mealLimits = { occasion: 80, guests: 150 } as const;

export const isBusinessMeal = (category: string): boolean => /^bewirtung.*geschäftspartner/i.test(category);

const line = (text: string) => text.replace(/\s+/g, ' ').trim();
/** So steht es in Lexware am Beleg. */
export const describeMeal = ({ occasion, guests }: Meal): string => `Anlass: ${line(occasion).replace(/\.$/, '')}. Teilnehmer: ${line(guests)}`;

const labels = /(?<!\p{L})(?:anlass|teilnehmer\p{L}*|bewirtete\p{L}* person\p{L}*|gäste)(?!\p{L})/iu;
/** Ob die Zeile nach ihrer Beschriftung ausgefüllt ist. Ein leerer Vordruck hat dort Striche oder schon die nächste Beschriftung. */
const filled = (text: string, label: RegExp) => text.split(/\r?\n/).some((l) => {
  const value = label.exec(l.normalize('NFC'))?.[1] ?? '';
  return (value.match(/\p{L}/gu)?.length ?? 0) >= 4 && !labels.test(value);
});

/** Ob Anlass und Teilnehmer schon auf dem Beleg stehen. */
export const mealOnReceipt = (text: string): boolean =>
  filled(text, /(?<!\p{L})anlass(?!\p{L})[^:]{0,40}:(.*)$/iu) && filled(text, /(?<!\p{L})(?:teilnehmer\p{L}*|bewirtete\p{L}* person\p{L}*|gäste)(?!\p{L})[^:]{0,40}:(.*)$/iu);

export const mealMissing = 'Zu einem Geschäftsessen gehören Anlass und Teilnehmer. Auf dem Beleg habe ich nicht beides gefunden.';

/** Beim Speichern teilt Lexware ein Geschäftsessen selbst auf: 70 % bleiben in der gewählten Kategorie, 30 % kommen hierher. */
const isOtherPart = (category: string): boolean => /^bewirtung.*nicht abziehbar/i.test(category);

interface Item { category: string; taxPercent: number; grossCents: number; taxCents: number }

/** Fasst die beiden Teile wieder zusammen, wie der Nutzer sie gebucht hat. Beim Aufteilen kann Lexware einen Cent Steuer verlieren, deshalb gilt die Steuer, die sich aus dem Betrag ergibt. */
export function joinMeals<T extends Item>(items: T[]): T[] {
  const parts = items.filter((i) => isOtherPart(i.category));
  return items.filter((i) => !parts.includes(i) || !items.some((m) => belongs(m, i))).map((item) => {
    if (!isBusinessMeal(item.category)) return item;
    const other = parts.find((p) => belongs(item, p));
    const grossCents = item.grossCents + (other?.grossCents ?? 0), taxCents = item.taxCents + (other?.taxCents ?? 0);
    const exact = grossCents - Math.round((grossCents * 100) / (100 + item.taxPercent));
    return { ...item, grossCents, taxCents: Math.abs(exact - taxCents) <= 2 ? exact : taxCents };
  });
}

/** Nur das genaue Verhältnis stammt von Lexware. Was jemand von Hand auf beide Kategorien verteilt hat, bleibt getrennt. */
const belongs = (meal: Item, other: Item) => isBusinessMeal(meal.category) && meal.taxPercent === other.taxPercent && Math.abs((meal.grossCents + other.grossCents) * 0.3 - other.grossCents) <= 1;

/** Die Kategorien eines Belegs, ohne den Teil, den Lexware selbst abgespalten hat. */
export const chosenCategories = (categories: string[]): string[] => [...new Set(categories.some(isBusinessMeal) ? categories.filter((c) => !isOtherPart(c)) : categories)];
