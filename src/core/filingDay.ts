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

/** Nur was in ganz Deutschland gilt und auf einen Tag um den Zehnten oder Fünfzehnten fallen kann: Ostermontag, Himmelfahrt und Pfingstmontag. */
const isHoliday = (day: string) => [1, 39, 50].some((after) => shiftDay(easter(Number(day.slice(0, 4))), after) === day);

/** Fällt ein Termin auf Samstag, Sonntag oder Feiertag, gilt der nächste Werktag (§ 108 AO). */
export function workingDay(day: string): string {
  let on = day;
  while ([0, 6].includes(new Date(on).getUTCDay()) || isHoliday(on)) on = shiftDay(on, 1);
  return on;
}

/** Bis wann die Voranmeldung für diesen Monat da sein muss: am zehnten Tag danach (§ 18 UStG). */
export const filingDay = (month: string, extended = false): string => workingDay(`${shiftMonth(month, extended ? 2 : 1)}-10`);

/** Die Termine, nach denen jemand heute fragt. Ein Modell übersieht leicht, dass der Zehnte ein Sonntag ist oder dass die Frist ohne Verlängerung schon vorbei ist. */
export const filingDays = (today: string): string[] => [-2, -1, 0].map((by) => {
  const month = shiftMonth(today.slice(0, 7), by);
  const due = (extended: boolean) => { const day = filingDay(month, extended); return `${german(day)}${day < today ? ' (schon vorbei)' : ''}`; };
  return `${monthLabel(month)}: ${due(false)}, nur mit Dauerfristverlängerung ${due(true)}`;
});

/** Steuertermine der nächsten zehn Wochen. Welche davon den Betrieb treffen, steht in seinen Bescheiden, deshalb nennt jeder seine Bedingung. */
export function taxDays(today: string): string[] {
  const until = shiftDay(today, 70), found: { day: string; what: string }[] = [];
  for (let by = -1; by <= 3; by++) {
    const month = shiftMonth(today.slice(0, 7), by), number = Number(month.slice(5)), year = month.slice(0, 4);
    const before = shiftMonth(month, -1), quarter = Number(before.slice(5)) % 3 === 0 ? `, bei vierteljährlicher Abgabe das ${Number(before.slice(5)) / 3}. Quartal ${before.slice(0, 4)}` : '';
    const tenth = filingDay(before);
    found.push({ day: tenth, what: `Umsatzsteuer-Voranmeldung ${monthLabel(before)}${quarter}, mit Dauerfristverlängerung erst am ${german(filingDay(before, true))}` });
    // § 48 Abs. 2 UStDV: bis zum gesetzlichen Tag der ersten Voranmeldung des Jahres.
    if (number === 2) found.push({ day: tenth, what: `Sondervorauszahlung zur Umsatzsteuer für ${year}, nur mit Dauerfristverlängerung und monatlicher Abgabe` });
    // § 37 Abs. 1 EStG, für die Körperschaftsteuer gilt er über § 31 KStG.
    if (number % 3 === 0) found.push({ day: tenth, what: 'Vorauszahlung Einkommensteuer, bei einer GmbH oder UG Körperschaftsteuer, falls das Finanzamt eine festgesetzt hat' });
    // § 19 Abs. 1 GewStG
    if (number % 3 === 2) found.push({ day: workingDay(`${month}-15`), what: 'Vorauszahlung Gewerbesteuer, falls die Gemeinde eine festgesetzt hat' });
  }
  return found.filter(({ day }) => day >= today && day <= until).sort((a, b) => a.day.localeCompare(b.day)).map(({ day, what }) => `${german(day)}: ${what}`);
}
