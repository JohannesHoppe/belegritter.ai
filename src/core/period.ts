/** Ein Zeitraum in ganzen Monaten als JJJJ-MM, beide eingeschlossen. */
export interface Period { from: string; to: string }

export const monthNames = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

export function monthsIn({ from, to }: Period): string[] {
  const months: string[] = [];
  for (let m = from; m <= to; m = shiftMonth(m, 1)) months.push(m);
  return months;
}

/** „November 2026“ zu `2026-11`. */
export function monthLabel(month: string): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const name = monthNames[number - 1]!;
  return `${name[0]!.toUpperCase()}${name.slice(1)} ${year}`;
}

/** Steht an einem Ende, wenn der Zeitraum dort offen ist. */
export const openPeriod: Period = { from: '0000-01', to: '9999-12' };

/** Tage als JJJJ-MM-TT, beide eingeschlossen. */
export interface Days { from: string; to: string }

export function shiftDay(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
}

export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Ob es diesen Tag gibt. `Date.parse` allein macht aus dem 30. Februar den 2. März. */
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
