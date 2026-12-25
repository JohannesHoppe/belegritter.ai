import { amountsIn, dayIn } from './commands.ts';
import { monthNames, shiftDay, shiftMonth } from './period.ts';

/** So heißen die Zahlintervalle in Lexware. */
export type Interval = '7 Tage' | '14 Tage' | 'monatlich' | 'vierteljährlich' | 'halbjährlich' | 'jährlich';
export type TaxChoice = '19%' | '7%' | 'Keine';
export interface StandingWish { supplier: string; label: string; cents: number; interval: Interval; /** Der erste Tag, immer in der Zukunft. */ first: string; /** Ohne Angabe gilt, was Lexware zur Kategorie vorgibt. */ tax?: TaxChoice }

/** Solche Abstände kennt Lexware nicht. */
const oddInterval = /zwei-?monatlich|zwei-?jährlich|(?:zwei|drei|vier|fünf|sechs|zehn|\d+)-?\s?mal (?:im|pro|jeden|jede|in der) (?:monat|woche|jahr)|alle (?:\S+) (?:tage|wochen|monate|jahre)/;
const intervals: [RegExp, Interval][] = [
  [/dreimonatlich|(vier|4)-?\s?mal (im|pro) jahr/, 'vierteljährlich'], [/sechsmonatlich|(zwei|2)-?\s?mal (im|pro) jahr/, 'halbjährlich'],
  [/alle (zwei|2) wochen|(zwei|2)-?wöchentlich|14 tage/, '14 Tage'], [/wöchentlich|(jede|pro) woche|7 tage/, '7 Tage'],
  [/viertelj(ahr|ährlich)|quartal|alle (drei|3) monate/, 'vierteljährlich'], [/halb(es )?j(ahr|ährlich)|alle (sechs|6) monate/, 'halbjährlich'],
  [/monatlich|(jeden|pro|im) monat|jeweils zum/, 'monatlich'], [/jährlich|(jedes|pro|im) jahr/, 'jährlich'],
];
const steps: Record<Interval, { days?: number; months?: number }> = { '7 Tage': { days: 7 }, '14 Tage': { days: 14 }, monatlich: { months: 1 }, 'vierteljährlich': { months: 3 }, 'halbjährlich': { months: 6 }, 'jährlich': { months: 12 } };

/** Der Tag im Monat, im Februar notfalls der letzte. */
function dayOfMonth(month: string, day: number): string {
  const last = Number(shiftDay(`${shiftMonth(month, 1)}-01`, -1).slice(8));
  return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** „15. März“, „März 2027“: wie `dayIn`, nur mit ausgeschriebenem Monat. Ohne Tag gilt der erste. */
function spelledDay(text: string): string | undefined {
  const [, day = '1', name, year] = new RegExp(`(?:(?<![\\d.,])(\\d{1,2})\\.\\s*)?(?<!\\p{L})(${monthNames.join('|')})(?!\\p{L})(?:\\s+(20\\d\\d))?`, 'iu').exec(text) ?? [];
  if (!name) return undefined;
  return `${year ? `${year}-` : ''}${String(monthNames.indexOf(name.toLowerCase()) + 1).padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/** Die erste Ausführung nach dem heutigen Tag. Läge sie in der Vergangenheit, buchte Lexware beim Aktivieren alles seither nach. */
export function firstAfter(text: string, today: string, interval: Interval): string | undefined {
  const said = dayIn(text) ?? spelledDay(text), { days, months = 1 } = steps[interval];
  if (said) {
    const thisYear = `${today.slice(0, 4)}-${said}`;
    // „ab März“, im Dezember gesagt, meint den nächsten März. Liegt der Tag erst kurz zurück, zählt der Rhythmus von dort weiter.
    const start = said.length === 10 ? said : thisYear <= shiftDay(today, -183) && /(?<!\p{L})ab(?!\p{L})/iu.test(text) ? `${Number(today.slice(0, 4)) + 1}-${said}` : thisYear;
    if (Number.isNaN(Date.parse(start)) || dayOfMonth(start.slice(0, 7), Number(start.slice(8))) !== start) return undefined;
    let day = start;
    for (let i = 1; day <= today; i++) day = days ? shiftDay(start, days * i) : dayOfMonth(shiftMonth(start.slice(0, 7), months * i), Number(start.slice(8)));
    return day;
  }
  // „2. Etage, immer am 15.“ meint den 15.
  const only = (/(?<!\p{L})(?:am|zum|ab dem|vom)\s+(\d{1,2})\.(?!\d)/iu.exec(text) ?? /(?<![\d.,])(\d{1,2})\.(?!\s*\d)/.exec(text))?.[1];
  const day = only ? Number(only) : 1;
  if (day < 1 || day > 31) return undefined;
  const now = today.slice(0, 7), here = dayOfMonth(now, day);
  return here > today ? here : dayOfMonth(shiftMonth(now, 1), day);
}

/** Der Rhythmus in einem klein geschriebenen Satz. „zweimal im Monat“ enthält „im Monat“ und zählt nur, wenn Lexware die ganze Angabe kennt. */
export function intervalIn(text: string): Interval | undefined {
  const exact = intervals.find(([words]) => words.test(text)), odd = oddInterval.exec(text)?.[0];
  return odd === undefined || exact?.[0].exec(odd)?.[0] === odd ? exact?.[1] : undefined;
}

/** Liest Betrag, Rhythmus, Tag und Steuer aus dem Satz. Das macht der Code und nicht das Modell. Zurück kommt der Wunsch oder die Frage, die noch offen ist. */
export function standingIn(text: string, today: string, supplier?: string, label?: string): StandingWish | string {
  const t = text.toLowerCase(), amounts = amountsIn(text);
  if (!supplier) return 'An wen geht die Zahlung? Sag es mir bitte noch einmal mit dem Namen, wie er in deinen Kontakten steht.';
  if (!label) return 'Wofür ist die Zahlung? Sag es mir bitte noch einmal dazu, etwa: Büromiete.';
  if (amounts.length !== 1 || amounts[0] === 0) return 'Wie hoch ist die Zahlung jedes Mal? Sag es mir bitte noch einmal mit genau einem Betrag.';
  const interval = intervalIn(t);
  if (!interval) return 'Wie oft kommt die Zahlung? Sag es mir bitte noch einmal, etwa: jeden Monat am 1.';
  const first = firstAfter(text, today, interval);
  if (!first) return 'Den Tag verstehe ich nicht. Sag es mir bitte noch einmal, etwa: jeden Monat am 1.';
  const percent = /(?<!\d)(19|7)\s?(%|prozent)/.exec(t)?.[1];
  const tax: TaxChoice | undefined = /(?:ohne|keine) (?:(?:umsatz|mehrwert)?steuer|mwst|ust)(?!\p{L})|steuerfrei/u.test(t) ? 'Keine' : percent === '19' ? '19%' : percent === '7' ? '7%' : undefined;
  return { supplier, label: label.charAt(0).toLocaleUpperCase('de') + label.slice(1), cents: amounts[0]!, interval, first, ...(tax ? { tax } : {}) };
}
