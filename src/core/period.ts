import { dayIn } from './commands.ts';

/** Ein Zeitraum in ganzen Monaten als JJJJ-MM, beide eingeschlossen. */
export interface Period { from: string; to: string }

export const monthNames = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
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
  const name = monthNames[number - 1]!;
  return `${name[0]!.toUpperCase()}${name.slice(1)} ${year}`;
}

/** „ab März“, „seit 2025“: bis heute. */
const openEnd = new RegExp(`(?<!\\p{L})(?:ab|seit)\\s+(?:dem|der|den|anfang|beginn|mitte|ende|gestern|vorgestern|(?:vor)?letzt\\S*|vorig\\S*|vergangen\\S*|dies\\S*|${monthNames.join('|')}|q[1-4]|h[12]|\\d{1,2}\\.|0?\\d/|20\\d\\d)(?!\\p{L})(?!\\s*[\\d.,]*\\s*(?:€|euro))|(?<!\\p{L})bis (?:heute|jetzt)(?!\\p{L})`, 'u');
const short: Record<string, string> = { jan: 'januar', feb: 'februar', mär: 'märz', mrz: 'märz', maerz: 'märz', apr: 'april', jun: 'juni', jul: 'juli', aug: 'august', sep: 'september', sept: 'september', okt: 'oktober', nov: 'november', dez: 'dezember' };

/** Kleingeschrieben und mit vollen Monatsnamen. „August“ ist hinter „von“ und vor einem weiteren Namen ein Vorname. */
const spelledOut = (text: string) => text.normalize('NFC').replace(/(?<!\p{L})(von|an|bei) August (?=\p{Lu}\p{L})(?!Bis)/gu, '$1 ').toLowerCase()
  .replace(new RegExp(`(?<!\\p{L})(${Object.keys(short).join('|')})(?!\\p{L})\\.?`, 'gu'), (_, name: string) => short[name]!);

/** Liest den Zeitraum aus einem Satz. Das macht der Code und nicht das Modell, denn ein falscher Monat fiele kaum auf. */
export function periodIn(text: string, today: string): Period | undefined {
  const now = today.slice(0, 7), t = spelledOut(text), found = closed(t, today);
  if (!found || !openEnd.test(t)) return found;
  if (found.from > now) return undefined;
  return { from: found.from, to: found.to > now || !/(?<!\p{L})bis(?!\p{L})(?! (?:heute|jetzt))/u.test(t) ? now : found.to };
}

/** Nennt der Satz überhaupt einen Monat, ein Quartal oder ein Jahr? */
export const namesTime = (text: string) => new RegExp(`(?<!\\p{L})(?:${monthNames.join('|')})(?!\\p{L})|quartal|halbjahr|(?<![\\d.,])20\\d\\d(?![\\d.,]*\\d|\\s*(?:€|euro))`, 'u').test(spelledOut(text));

/** Der Zeitraum ohne Rücksicht auf ein offenes Ende. */
function closed(t: string, today: string): Period | undefined {
  const now = today.slice(0, 7), year = Number(today.slice(0, 4));
  const found: string[] = [];
  // Ohne Jahr ist der jüngste Monat gemeint, der schon begonnen hat.
  const past = (month: number) => (iso(year, month) > now ? iso(year - 1, month) : iso(year, month));
  const named = [...t.matchAll(new RegExp(`(?<!\\p{L})(${monthNames.join('|')})s?(?:\\s+(20\\d\\d))?(?![\\p{L}\\d])`, 'gu'))];
  // „Oktober und November 2025“: Das Jahr am Ende gilt für beide.
  const lastYear = named.at(-1)?.[2] ?? (/(letzt|vorig|vergangen)\S* jahr|\bvorjahr/.test(t) ? String(year - 1) : undefined);
  for (const [, name, own] of named) {
    const month = monthNames.indexOf(name!) + 1, given = own ?? lastYear;
    found.push(given ? iso(Number(given), month) : past(month));
  }
  for (const [, y, m] of t.matchAll(/(?<![\d.-])(20\d\d)-(0[1-9]|1[0-2])(?![\d-])/g)) found.push(`${y}-${m}`);
  for (const [, m, y] of t.matchAll(/(?<![\d.\/])(0?[1-9]|1[0-2])[./](20\d\d)(?!\d)/g)) found.push(iso(Number(y), Number(m)));
  if (found.length > 0) {
    const [start, end] = named;
    // „November 2024 bis Februar“ endet im nächsten Februar danach.
    if (/\bbis\b/.test(t) && named.length === 2 && found.length === 2 && start![2] && !end![2]) {
      const to = `${start![2]}-${found[1]!.slice(5)}`;
      return { from: found[0]!, to: to < found[0]! ? shiftMonth(to, 12) : to };
    }
    // „November bis Februar“ ohne Jahr reicht über den Jahreswechsel, daher zählt die kleinste und die größte Angabe nur bei „bis“ in der Reihenfolge des Satzes.
    if (/\bbis\b/.test(t) && found.length === 2 && found[0]! > found[1]!) {
      // „November bis Februar 2026“ beginnt im Jahr davor. Steht auch am Anfang ein Jahr, widerspricht sich der Satz.
      return named.length !== 2 || start![2] ? undefined : { from: shiftMonth(found[0]!, -12), to: found[1]! };
    }
    // „alles bis März“ nennt keinen Anfang. Geraten wäre die Mappe zu klein.
    if (new Set(found).size === 1 && /(?<!\p{L})bis(?: (?:zum|einschließlich|anfang|mitte|ende))*\s+(?!heute|jetzt)[\p{L}\d]/u.test(t) && !/(?<!\p{L})(?:ab|seit|vo[nm])(?!\p{L})/u.test(t)) return undefined;
    found.sort();
    return { from: found[0]!, to: found.at(-1)! };
  }
  if (/vorletzt\S* monat(?!e)/.test(t)) return { from: shiftMonth(now, -2), to: shiftMonth(now, -2) };
  if (/(letzt|vorig|vergangen)\S* monat(?!e)|\bvormonat/.test(t)) return { from: shiftMonth(now, -1), to: shiftMonth(now, -1) };
  if (/(dies|aktuell|laufend)\S* monat(?!e)/.test(t)) return { from: now, to: now };
  const several = /(?:letzten|vergangenen|vorigen) (\d{1,2}|zwei|drei|vier|sechs|zwölf) monate/.exec(t);
  if (several) return { from: shiftMonth(now, -(counts[several[1]!] ?? Number(several[1]))), to: shiftMonth(now, -1) };

  const said = /(?<![\d.,])(20\d\d)(?![\d.,]*\d|\s*(?:€|euro))/.exec(t)?.[1];
  const whichYear = said ? Number(said) : /vorletzt\S* jahr/.test(t) ? year - 2 : /(letzt|vorig|vergangen)\S* jahr|\bvorjahr/.test(t) ? year - 1 : undefined;
  const quarter = /\bq([1-4])\b|\b([1-4])\.\s?quartal|quartal ([1-4])\b/.exec(t);
  const spoken = ordinals.findIndex((o) => new RegExp(`\\b${o}\\S? quartal`).test(t)) + 1;
  const current = Math.ceil(Number(today.slice(5, 7)) / 3);
  const q = Number(quarter?.[1] ?? quarter?.[2] ?? quarter?.[3] ?? 0) || spoken;
  const three = (y: number, n: number): Period => ({ from: iso(y, n * 3 - 2), to: iso(y, n * 3) });
  if (q) return three(whichYear ?? (iso(year, q * 3 - 2) > now ? year - 1 : year), q);
  if (/vorletzt\S* quartal/.test(t)) return current <= 2 ? three(year - 1, current + 2) : three(year, current - 2);
  if (/(letzt|vorig|vergangen)\S* quartal/.test(t)) return current === 1 ? three(year - 1, 4) : three(year, current - 1);
  if (/dies\S* quartal/.test(t)) return three(year, current);
  const half = /(?<!\p{L})(erste|zweite|1\.|2\.)[snrm]? (?:halbjahr|jahreshälfte)/u.exec(t)?.[1] ?? /\bh([12])\b/.exec(t)?.[1];
  if (half) {
    const second = half === 'zweite' || half.startsWith('2'), from = second ? 7 : 1;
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
  const t = spelledOut(text).replace(new RegExp(`(?<!\\d)(\\d{1,2})\\.\\s*(${monthNames.join('|')})(?!\\p{L})(?:\\s+(20\\d\\d))?`, 'gu'), (_, day: string, name: string, year?: string) => `${day}.${monthNames.indexOf(name) + 1}.${year ?? ''}`);
  const until = (days: Days): Days => (openEnd.test(t) && days.from <= today ? { ...days, to: today } : days);
  const one = (day: string): Days => ({ from: day, to: day });
  // „1. bis 5.12.“: Der Monat am Ende gilt für beide.
  const whole = t.replace(/(?<![\d.])(\d{1,2})\.?\s*(?:bis(?: zum)?|–|-)\s*(\d{1,2})\.(\d{1,2}\.(?:\d{4})?)(?!\d)/g, '$1.$3 bis $2.$3');
  const said = [...whole.matchAll(/(?<![\d.])\d{1,2}\.\d{1,2}\.(?:\d{4})?(?!\d)/g)].flatMap(([day]) => dayIn(day) ?? []);
  if (said.length > 0) {
    // „1.12. bis 5.12.2025“: Das Jahr am Ende gilt für beide. Ohne Jahr ist der jüngste Tag gemeint, der schon war.
    const year = said.at(-1)!.length === 10 ? said.at(-1)!.slice(0, 4) : undefined;
    const days = said.map((d) => (d.length === 10 ? d : `${year ?? Number(today.slice(0, 4)) - (d > today.slice(5) ? 1 : 0)}-${d}`));
    // „30.12. bis 2.1.2027“ beginnt im Jahr davor.
    if (days.length === 2 && year && said[0]!.length !== 10 && days[0]! > days[1]!) days[0] = `${Number(year) - 1}-${said[0]!}`;
    days.sort();
    return { from: days[0]!, to: days.length === 1 && openEnd.test(t) && days[0]! <= today ? today : days.at(-1)! };
  }
  if (/(?<!\p{L})vorgestern(?!\p{L})/u.test(t)) return until(one(shiftDay(today, -2)));
  if (/(?<!\p{L})gestern(?!\p{L})/u.test(t)) return until(one(shiftDay(today, -1)));
  if (/(?<!\p{L})heute(?!\p{L})/u.test(t)) return one(today);
  const monday = shiftDay(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  if (/vorletzt\S* woche(?!n)/.test(t)) return until({ from: shiftDay(monday, -14), to: shiftDay(monday, -8) });
  if (/(letzt|vorig|vergangen)\S* woche(?!n)/.test(t)) return until({ from: shiftDay(monday, -7), to: shiftDay(monday, -1) });
  if (/(dies|laufend)\S* woche(?!n)/.test(t)) return { from: monday, to: today };
  const several = /(?:letzten|vergangenen|vorigen) (\d{1,3}|zwei|drei|vier|sechs|zwölf) (tagen?|wochen)/.exec(t);
  if (several) return { from: shiftDay(today, 1 - (counts[several[1]!] ?? Number(several[1])) * (several[2] === 'wochen' ? 7 : 1)), to: today };
  const months = periodIn(text, today);
  return months && { from: `${months.from}-01`, to: shiftDay(`${shiftMonth(months.to, 1)}-01`, -1) };
}
