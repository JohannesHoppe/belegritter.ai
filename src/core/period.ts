import { dayIn } from './commands.ts';

/** Ein Zeitraum in ganzen Monaten als JJJJ-MM, beide eingeschlossen. */
export interface Period { from: string; to: string }

const names = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
const counts: Record<string, number> = { zwei: 2, drei: 3, vier: 4, sechs: 6, zwölf: 12 };
const ordinals = ['erste', 'zweite', 'dritte', 'vierte'];
const iso = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

/** „November 2026“ zu `2026-11`. */
export function monthLabel(month: string): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const name = names[number - 1]!;
  return `${name[0]!.toUpperCase()}${name.slice(1)} ${year}`;
}

/** Liest den Zeitraum aus einem Satz. Das macht der Code und nicht das Modell, denn ein falscher Monat fiele kaum auf. */
export function periodIn(text: string, today: string): Period | undefined {
  const t = text.toLowerCase();
  const now = today.slice(0, 7), year = Number(today.slice(0, 4));
  const found: string[] = [];
  // Ohne Jahr ist der jüngste Monat gemeint, der schon begonnen hat.
  const past = (month: number) => (iso(year, month) > now ? iso(year - 1, month) : iso(year, month));
  const named = [...t.matchAll(new RegExp(`(?<!\\p{L})(${names.join('|')})s?(?:\\s+(20\\d\\d))?(?![\\p{L}\\d])`, 'gu'))];
  // „Oktober und November 2025“: Das Jahr am Ende gilt für beide.
  const lastYear = named.at(-1)?.[2] ?? (/(letzt|vorig|vergangen)\S* jahr|\bvorjahr/.test(t) ? String(year - 1) : undefined);
  for (const [, name, own] of named) {
    const month = names.indexOf(name!) + 1, given = own ?? lastYear;
    found.push(given ? iso(Number(given), month) : past(month));
  }
  for (const [, y, m] of t.matchAll(/(?<![\d.-])(20\d\d)-(0[1-9]|1[0-2])(?![\d-])/g)) found.push(`${y}-${m}`);
  for (const [, m, y] of t.matchAll(/(?<![\d.\/])(0?[1-9]|1[0-2])[./](20\d\d)(?!\d)/g)) found.push(iso(Number(y), Number(m)));
  if (found.length > 0) {
    // „November bis Februar“ ohne Jahr reicht über den Jahreswechsel, daher zählt die kleinste und die größte Angabe nur bei „bis“ in der Reihenfolge des Satzes.
    if (/\bbis\b/.test(t) && found.length === 2 && found[0]! > found[1]!) {
      const from = shiftMonth(found[0]!, -12);
      return named.some((n) => n[2]) ? undefined : { from, to: found[1]! };
    }
    found.sort();
    return { from: found[0]!, to: found.at(-1)! };
  }
  if (/(letzt|vorig|vergangen)\S* monat(?!e)|\bvormonat/.test(t)) return { from: shiftMonth(now, -1), to: shiftMonth(now, -1) };
  if (/(dies|aktuell|laufend)\S* monat(?!e)/.test(t)) return { from: now, to: now };
  const several = /(?:letzten|vergangenen|vorigen) (\d{1,2}|zwei|drei|vier|sechs|zwölf) monate/.exec(t);
  if (several) return { from: shiftMonth(now, -(counts[several[1]!] ?? Number(several[1]))), to: shiftMonth(now, -1) };

  const said = /(?<![\d.,])(20\d\d)(?![\d.,]*\d|\s*(?:€|euro))/.exec(t)?.[1];
  const whichYear = said ? Number(said) : /(letzt|vorig|vergangen)\S* jahr|\bvorjahr/.test(t) ? year - 1 : undefined;
  const quarter = /\bq([1-4])\b|\b([1-4])\. quartal/.exec(t);
  const spoken = ordinals.findIndex((o) => new RegExp(`\\b${o}\\S? quartal`).test(t)) + 1;
  const current = Math.ceil(Number(today.slice(5, 7)) / 3);
  const q = Number(quarter?.[1] ?? quarter?.[2] ?? 0) || spoken;
  const three = (y: number, n: number): Period => ({ from: iso(y, n * 3 - 2), to: iso(y, n * 3) });
  if (q) return three(whichYear ?? (iso(year, q * 3 - 2) > now ? year - 1 : year), q);
  if (/(letzt|vorig|vergangen)\S* quartal/.test(t)) return current === 1 ? three(year - 1, 4) : three(year, current - 1);
  if (/dies\S* quartal/.test(t)) return three(year, current);
  const half = /(?<!\p{L})(erste|zweite|1\.|2\.)[snrm]? (?:halbjahr|jahreshälfte)/u.exec(t)?.[1];
  if (half) {
    const second = half === 'zweite' || half === '2.', from = second ? 7 : 1;
    const y = whichYear ?? (iso(year, from) > now ? year - 1 : year);
    return { from: iso(y, from), to: iso(y, from + 5) };
  }
  if (whichYear) return { from: iso(whichYear, 1), to: iso(whichYear, 12) };
  if (/dies\S* jahr/.test(t)) return { from: iso(year, 1), to: now };
  return undefined;
}

/** Tage als JJJJ-MM-TT, beide eingeschlossen. */
export interface Days { from: string; to: string }

export function shiftDay(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
}

/** Wie `periodIn`, aber auf den Tag genau: „gestern“, „letzte Woche“, „am 14.12.“. Eine Woche beginnt am Montag. */
export function daysIn(text: string, today: string): Days | undefined {
  const t = text.toLowerCase();
  const one = (day: string): Days => ({ from: day, to: day });
  const said = [...text.matchAll(/(?<![\d.])\d{1,2}\.\d{1,2}\.(?:\d{4})?(?!\d)/g)].flatMap(([day]) => dayIn(day) ?? []);
  if (said.length > 0) {
    // „1.12. bis 5.12.2025“: Das Jahr am Ende gilt für beide. Ohne Jahr ist der jüngste Tag gemeint, der schon war.
    const year = said.at(-1)!.length === 10 ? said.at(-1)!.slice(0, 4) : undefined;
    const days = said.map((d) => (d.length === 10 ? d : `${year ?? Number(today.slice(0, 4)) - (d > today.slice(5) ? 1 : 0)}-${d}`)).sort();
    return { from: days[0]!, to: days.at(-1)! };
  }
  if (/(?<!\p{L})vorgestern(?!\p{L})/u.test(t)) return one(shiftDay(today, -2));
  if (/(?<!\p{L})gestern(?!\p{L})/u.test(t)) return one(shiftDay(today, -1));
  if (/(?<!\p{L})heute(?!\p{L})/u.test(t)) return one(today);
  const monday = shiftDay(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  if (/(letzt|vorig|vergangen)\S* woche(?!n)/.test(t)) return { from: shiftDay(monday, -7), to: shiftDay(monday, -1) };
  if (/(dies|laufend)\S* woche(?!n)/.test(t)) return { from: monday, to: today };
  const several = /(?:letzten|vergangenen|vorigen) (\d{1,3}|zwei|drei|vier|sechs|zwölf) (tagen?|wochen)/.exec(t);
  if (several) return { from: shiftDay(today, 1 - (counts[several[1]!] ?? Number(several[1])) * (several[2] === 'wochen' ? 7 : 1)), to: today };
  const months = periodIn(text, today);
  return months && { from: `${months.from}-01`, to: shiftDay(`${shiftMonth(months.to, 1)}-01`, -1) };
}
