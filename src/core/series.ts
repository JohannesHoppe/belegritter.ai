import { german } from './day.ts';
import { firstAfter, intervalIn, type Interval } from './standing.ts';

/** Eine Serie von Rechnungen an einen Kunden. */
export interface SeriesWish { interval: Interval; /** Der erste Tag, immer in der Zukunft. */ first: string; last?: string }

const often = /(?<!\p{L})(?:jede[ns]? (?:monat|woche|quartal|jahr|halbjahr)|(?:pro|im) (?:monat|quartal|jahr)|(?:viertel|halb)?jährlich|(?:zwei|2-)?wöchentlich|monatlich|regelmäßig|alle \S+ (?:wochen|monate|tage))(?!\p{L})/iu;
const other = /(?<!\p{L})(?:zeig|öffne|verschick|versend|schicke?|mahn|erinner|storn|lösch|beende|stopp|regel|merk|notier|warum|wieso|dauerbeleg|bekomme|erhalte|(?:rechnung|beleg)\p{L}* (?:von|vom)(?!\p{L}))/iu;
/** Kleine Modelle verwechseln die Serie an Kunden mit einer einzelnen Rechnung oder mit einer eigenen laufenden Ausgabe. */
export const meansSeries = (text: string): boolean => !other.test(text) && !text.trim().endsWith('?')
  && (/(?<!\p{L})(?:serien|abo-?)rechnung/iu.test(text) || (often.test(text) && /(?<!\p{L})(?:rechne\p{L}*(?!\p{L}).*(?<!\p{L})ab(?!\p{L})|abrechne|abzurechnen|in rechnung|(?:stell|schreib)\p{L}* .*rechnung)/iu.test(text)));

/** Liest Rhythmus, ersten und letzten Tag. Zurück kommt der Wunsch oder die Frage, die noch offen ist. */
export function seriesIn(text: string, today: string): SeriesWish | string {
  const until = /(?<!\p{L})bis (?:einschließlich |zum |inklusive )*(?:(\d{1,2})\.(\d{1,2})\.(\d{4}))?/iu.exec(text), rest = until ? text.replace(until[0], ' ') : text;
  const interval = intervalIn(rest.toLowerCase());
  if (!interval) return 'Wie oft soll die Rechnung kommen? Sag es mir bitte noch einmal, etwa: jeden Monat am 1.';
  const first = firstAfter(rest, today, interval);
  if (!first) return 'Den ersten Tag verstehe ich nicht. Sag es mir bitte noch einmal, etwa: jeden Monat am 1.';
  if (!until) return { interval, first };
  const [, day, month, year] = until, last = year && `${year}-${month!.padStart(2, '0')}-${day!.padStart(2, '0')}`;
  if (!last || Number.isNaN(Date.parse(last))) return 'Bis wann soll die Serie laufen? Sag es mir bitte noch einmal mit dem ganzen Datum, etwa: bis zum 31.12.2027.';
  if (last < first) return `Die Serie endete dann vor der ersten Rechnung am ${german(first)}. Sag es mir bitte noch einmal.`;
  return { interval, first, last };
}
