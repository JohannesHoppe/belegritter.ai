import { german } from './day.ts';
import { euro } from './decide.ts';

/** Was an einem Tag auf einem Weg hereinkam, brutto in Cent. `tips` ist Trinkgeld, das Mitarbeitenden gehört. */
export interface TakingsPart { at19: number; at7: number; /** Nur bei Betrieben, die keine Umsatzsteuer ausweisen. */ untaxed: number; tips: number }
/** Die Tageseinnahmen, wie sie auf dem Kassenbericht stehen. */
export interface Takings { date: string; cash: TakingsPart; card: TakingsPart; /** Wer die Kartenzahlungen auszahlt. */ provider: string; /** `card` ist keine Kartenzahlung, sondern der Betrag aus einer Abrechnung, die `provider` gesammelt auszahlt, etwa ein Abrechnungszentrum oder ein Portal. */ pooled?: true; /** Wofür das Geld war, in den Worten des Nutzers. Steht in Lexware als Beschreibung am Beleg. */ note?: string }
export type Side = 'cash' | 'card';
export interface TakingsItem { category: string; taxPercent: number; cents: number; taxCents: number }

export const takingsCategory = 'Einnahmen', smallCategory = 'Einnahmen als Kleinunternehmer', tipsCategory = 'Durchlaufende Posten';

export const partCents = ({ at19, at7, untaxed, tips }: TakingsPart): number => at19 + at7 + untaxed + tips;

/** Die Positionen des Belegs. Die Umsatzsteuer steckt in den Beträgen. Für steuerfreie Leistungen, etwa in einer Praxis, hat Lexware keine eigene Kategorie, dann sind es Einnahmen mit 0 %. */
export function takingsItems({ at19, at7, untaxed, tips }: TakingsPart, untaxedAs = smallCategory): TakingsItem[] {
  const item = (category: string, cents: number, taxPercent = 0) => ({ category, taxPercent, cents, taxCents: Math.round((cents * taxPercent) / (100 + taxPercent)) });
  return [item(takingsCategory, at19, 19), item(takingsCategory, at7, 7), item(untaxedAs, untaxed), item(tipsCategory, tips)].filter((i) => i.cents > 0);
}

/** Wie die Einnahmen gegenüber dem Nutzer heißen. Eine Praxis oder ein Vermieter hat keine Tageseinnahmen. */
export const takingsName = ({ date, provider, pooled }: Pick<Takings, 'date' | 'provider' | 'pooled'>): string => (pooled ? `Einnahmen aus der Abrechnung von ${provider} vom ${german(date)}` : `Tageseinnahmen vom ${german(date)}`);

/** Je Tag und Weg gibt es eine Nummer. Daran erkennt Belegritter, dass der Tag schon gebucht ist. */
export const takingsNumber = (date: string, side: Side): string => `KASSE-${date}${side === 'card' ? '-KARTE' : ''}`;

/** Berichtigt wird ein bar bezahlter Tag mit eigenen Belegen über den Unterschied, fortlaufend gezählt. */
export const correctionNumber = (date: string, n: number): string => `${takingsNumber(date, 'cash')}-K${n}`;

/** Was zu dem Gebuchten dazukommt und was davon abgeht, damit `items` herauskommt. */
export function difference(booked: { category: string; taxPercent: number; cents: number }[], items: TakingsItem[]): { more: TakingsItem[]; less: TakingsItem[] } {
  const more: TakingsItem[] = [], less: TakingsItem[] = [], key = (i: { category: string; taxPercent: number }) => `${i.taxPercent} ${i.category}`;
  for (const [, rows] of Map.groupBy([...items.map((i) => ({ ...i })), ...booked.map((i) => ({ ...i, cents: -i.cents }))], key)) {
    const cents = rows.reduce((sum, r) => sum + r.cents, 0), size = Math.abs(cents), { category, taxPercent } = rows[0]!;
    if (cents !== 0) (cents > 0 ? more : less).push({ category, taxPercent, cents: size, taxCents: Math.round((size * taxPercent) / (100 + taxPercent)) });
  }
  return { more, less };
}

export const isTakings = (number?: string): boolean => /^KASSE-\d{4}-\d{2}-\d{2}/.test(number ?? '');

export const describeItem = ({ category, taxPercent, cents }: TakingsItem): string => `${category === tipsCategory ? 'Trinkgeld für Mitarbeitende' : category} ${euro(cents)}${taxPercent > 0 ? ` mit ${taxPercent} % Umsatzsteuer` : ''}`;
