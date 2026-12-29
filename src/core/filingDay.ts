import { german } from './day.ts';
import { monthLabel, shiftDay, shiftMonth } from './period.ts';

/** Ostersonntag nach der Gaußschen Osterformel in der Fassung für jedes Jahr des gregorianischen Kalenders. */
function easter(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const sum = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return new Date(Date.UTC(year, Math.floor(sum / 31) - 1, (sum % 31) + 1)).toISOString().slice(0, 10);
}

/** Nur was in ganz Deutschland gilt und auf einen Tag um den Zehnten fallen kann: Ostermontag, Himmelfahrt und Pfingstmontag. */
const isHoliday = (day: string) => [1, 39, 50].some((after) => shiftDay(easter(Number(day.slice(0, 4))), after) === day);

/** Bis wann die Voranmeldung für diesen Monat da sein muss: am zehnten Tag danach (§ 18 UStG). Fällt er auf Samstag, Sonntag oder Feiertag, gilt der nächste Werktag (§ 108 AO). */
export function filingDay(month: string, extended = false): string {
  let day = `${shiftMonth(month, extended ? 2 : 1)}-10`;
  while ([0, 6].includes(new Date(day).getUTCDay()) || isHoliday(day)) day = shiftDay(day, 1);
  return day;
}

/** Die Termine, nach denen jemand heute fragt. Ein Modell übersieht leicht, dass der Zehnte ein Sonntag ist. */
export const filingDays = (today: string): string[] => [-2, -1, 0].map((by) => {
  const month = shiftMonth(today.slice(0, 7), by);
  return `${monthLabel(month)}: ${german(filingDay(month))}, mit Dauerfristverlängerung ${german(filingDay(month, true))}`;
});
