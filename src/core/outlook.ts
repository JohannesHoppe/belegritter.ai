import { shiftDay } from './period.ts';
import type { RegularCost } from './regular.ts';
import { monthsLater } from './taxNotices.ts';

/** Weiter sieht er nicht voraus. */
const outlookDays = 365;

export interface Payment { day: string; cents: number; what: string }
export interface OutlookGiven {
  today: string;
  /** Was heute auf den Konten liegt. */
  cents: number;
  /** Rechnungen von Lieferanten und Steuern, positiv. Was schon fällig war, zählt heute. */
  due: Payment[];
  regular: RegularCost[];
  /** Was im Schnitt jeden Monat sonst noch abgeht, etwa für Material und Tanken. */
  otherMonthly: number;
  /** Offene Rechnungen an Kunden. */
  income: Payment[];
}
/** `until` ist der letzte Tag, an dem das Geld noch reicht. Fehlt er, reicht es länger als ein Jahr. `next` ist, was am Tag danach zu viel wird. */
export interface Reach { until?: string; next?: string }
export interface Outlook extends Reach { /** Wenn alle offenen Rechnungen pünktlich bezahlt werden. */ paid?: Reach }

/**
 * Bis wann das Geld reicht, wenn nichts Neues hereinkommt. Rechnet Tag für Tag.
 * Die übrigen Ausgaben enthalten im Schnitt auch bezahlte Lieferantenrechnungen. Deshalb gehen offene Rechnungen eines Monats davon ab, sonst zählten sie doppelt.
 */
export function outlook(given: OutlookGiven): Outlook {
  const { income } = given, plain = reach(given, []);
  return { ...plain, ...(income.length > 0 && plain.until ? { paid: reach(given, income) } : {}) };
}

function reach({ today, cents, due, regular, otherMonthly }: OutlookGiven, income: Payment[]): Reach {
  const end = shiftDay(today, outlookDays), onDay = (p: Payment) => (p.day < today ? today : p.day);
  const planned = [...due, ...regular.flatMap((r) => days(r, today, end).map((day): Payment => ({ day, cents: r.cents, what: r.name })))];
  const out = Map.groupBy(planned, onDay), into = Map.groupBy(income, onDay);
  const billed = Map.groupBy(due, (p) => onDay(p).slice(0, 7));
  let left = cents;
  if (left < 0) return { until: shiftDay(today, -1) };
  for (let day = today; day <= end; day = shiftDay(day, 1)) {
    const month = day.slice(0, 7), length = Number(shiftDay(monthsLater(`${month}-01`, 1), -1).slice(8));
    const other = Math.max(0, otherMonthly - (billed.get(month) ?? []).reduce((sum, p) => sum + p.cents, 0)) / length;
    const bills = [...(out.get(day) ?? [])].sort((a, b) => b.cents - a.cents);
    left += (into.get(day) ?? []).reduce((sum, p) => sum + p.cents, 0) - other - bills.reduce((sum, p) => sum + p.cents, 0);
    // Der Anteil je Tag ist gerundet, ein halber Cent ist noch kein Minus.
    if (left < -0.5) return { until: shiftDay(day, -1), ...(bills[0] ? { next: bills[0].what } : {}) };
  }
  return {};
}

function days({ next, every }: RegularCost, today: string, end: string): string[] {
  const found: string[] = [];
  // Ist die nächste Abbuchung schon ein paar Tage überfällig, kommt sie heute.
  for (let n = 0; ; n++) {
    const day = monthsLater(next, n * every);
    if (day > end) return found;
    if (n === 0 || day >= today) found.push(day);
  }
}

/** So viele Monate zählen für den Schnitt. */
const usualMonths = 6;

/** Der Schnitt der letzten ganzen Monate. Ein einzelner großer Kauf soll ihn nicht verzerren, deshalb zählt der mittlere Monat. `from` ist der erste bekannte Tag. Liegt dazwischen kein ganzer Monat, weiß er es nicht. */
export function usualMonth(lines: { date: string; cents: number }[], today: string, from: string): number | undefined {
  const all = Array.from({ length: usualMonths }, (_, i) => monthsLater(`${today.slice(0, 7)}-01`, -1 - i).slice(0, 7)).filter((m) => `${m}-01` >= from);
  const sums = all.map((m) => lines.filter((l) => l.date.startsWith(m)).reduce((sum, l) => sum - l.cents, 0)).sort((a, b) => a - b);
  if (sums.length === 0) return undefined;
  const half = sums.length / 2;
  return Math.max(0, Math.round(sums.length % 2 ? sums[Math.floor(half)]! : (sums[half - 1]! + sums[half]!) / 2));
}
