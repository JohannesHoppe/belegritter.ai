import { shiftDay, shiftMonth } from './period.ts';

/** So heißen die Zahlintervalle in Lexware. */
export type Interval = '7 Tage' | '14 Tage' | 'monatlich' | 'vierteljährlich' | 'halbjährlich' | 'jährlich';
export type TaxChoice = '19%' | '7%' | 'Keine';
export interface StandingWish { supplier: string; label: string; cents: number; interval: Interval; /** Der erste Tag, immer in der Zukunft. */ first: string; /** Ohne Angabe gilt, was Lexware zur Kategorie vorgibt. */ tax?: TaxChoice }
const steps: Record<Interval, { days?: number; months?: number }> = { '7 Tage': { days: 7 }, '14 Tage': { days: 14 }, monatlich: { months: 1 }, 'vierteljährlich': { months: 3 }, 'halbjährlich': { months: 6 }, 'jährlich': { months: 12 } };

/** Der Tag im Monat, im Februar notfalls der letzte. */
function dayOfMonth(month: string, day: number): string {
  const last = Number(shiftDay(`${shiftMonth(month, 1)}-01`, -1).slice(8));
  return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** Die erste Ausführung nach dem heutigen Tag. Liegt `start` in der Vergangenheit, zählt der Rhythmus von dort weiter, sonst buchte Lexware beim Aktivieren alles seither nach. */
export function firstAfter(start: string, today: string, interval: Interval): string {
  const { days, months = 1 } = steps[interval];
  let day = start;
  for (let i = 1; day <= today; i++) day = days ? shiftDay(start, days * i) : dayOfMonth(shiftMonth(start.slice(0, 7), months * i), Number(start.slice(8)));
  return day;
}
