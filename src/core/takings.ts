import { euro } from './decide.ts';

/** Was an einem Tag auf einem Weg hereinkam, brutto in Cent. `tips` ist Trinkgeld, das Mitarbeitenden gehört. */
export interface TakingsPart { at19: number; at7: number; /** Nur bei Kleinunternehmern. */ untaxed: number; tips: number }
/** Die Tageseinnahmen, wie sie auf dem Kassenbericht stehen. */
export interface Takings { date: string; cash: TakingsPart; card: TakingsPart; /** Wer die Kartenzahlungen auszahlt. */ provider: string; /** Wofür das Geld war, in den Worten des Nutzers. Steht in Lexware als Beschreibung am Beleg. */ note?: string }
export type Side = 'cash' | 'card';
export interface TakingsItem { category: string; taxPercent: number; cents: number; taxCents: number }

export const takingsCategory = 'Einnahmen', smallCategory = 'Einnahmen als Kleinunternehmer', tipsCategory = 'Durchlaufende Posten';

export const partCents = ({ at19, at7, untaxed, tips }: TakingsPart): number => at19 + at7 + untaxed + tips;

/** Die Positionen des Belegs. Die Umsatzsteuer steckt in den Beträgen. */
export function takingsItems({ at19, at7, untaxed, tips }: TakingsPart): TakingsItem[] {
  const item = (category: string, cents: number, taxPercent = 0) => ({ category, taxPercent, cents, taxCents: Math.round((cents * taxPercent) / (100 + taxPercent)) });
  return [item(takingsCategory, at19, 19), item(takingsCategory, at7, 7), item(smallCategory, untaxed), item(tipsCategory, tips)].filter((i) => i.cents > 0);
}

/** Je Tag und Weg gibt es eine Nummer. Daran erkennt Belegritter, dass der Tag schon gebucht ist. */
export const takingsNumber = (date: string, side: Side): string => `KASSE-${date}${side === 'card' ? '-KARTE' : ''}`;

export const isTakings = (number?: string): boolean => /^KASSE-\d{4}-\d{2}-\d{2}/.test(number ?? '');

export const describeItem = ({ category, taxPercent, cents }: TakingsItem): string => `${category === tipsCategory ? 'Trinkgeld für Mitarbeitende' : category} ${euro(cents)}${taxPercent > 0 ? ` mit ${taxPercent} % Umsatzsteuer` : ''}`;
