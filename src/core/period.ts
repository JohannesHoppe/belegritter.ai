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
  const lastYear = named.at(-1)?.[2];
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
  if (whichYear) return { from: iso(whichYear, 1), to: iso(whichYear, 12) };
  if (/dies\S* jahr/.test(t)) return { from: iso(year, 1), to: now };
  return undefined;
}
