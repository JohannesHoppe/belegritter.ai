import type { BankLine } from './bankFile.ts';
import { shiftDay } from './period.ts';
import { companyKey, fold } from './rules.ts';
import { monthsLater } from './taxNotices.ts';

/** Eine Abbuchung, die immer wiederkommt: Miete, Versicherung, Telefon. */
export interface RegularCost { name: string; /** Positiv. Schwankt der Betrag, der höchste der letzten drei. */ cents: number; varies?: true; /** Abstand in Monaten. */ every: 1 | 3 | 6 | 12; last: string; next: string; /** Kennungen der Umsätze, aus denen er es schließt. */ ids: string[] }

type Line = BankLine & { id: string };

/** So viele Tage liegen zwischen zwei Abbuchungen. Wochenenden und Feiertage verschieben sie. */
const rhythms = [{ every: 1, from: 24, to: 38, least: 3 }, { every: 3, from: 80, to: 102, least: 3 }, { every: 6, from: 168, to: 198, least: 2 }, { every: 12, from: 350, to: 382, least: 2 }] as const;
/** So viele Tage darf die nächste Abbuchung auf sich warten lassen, bis sie als gekündigt gilt. */
const graceDays = 12;
/** Bis zu diesem Unterschied ist es noch dieselbe Leistung, etwa nach einer Preiserhöhung. */
const sameUpTo = 1.15;
/** Strom oder Telefon schwanken. Liegt der höchste Betrag weiter über dem kleinsten, sind es verschiedene Einkäufe. */
const variesUpTo = 2.5;

const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

function rhythmOf(lines: Line[]): (typeof rhythms)[number] | undefined {
  const gaps = lines.slice(1).map((l, i) => gap(lines[i]!.date, l.date));
  return rhythms.find(({ from, to, least }) => lines.length >= least && gaps.every((g) => g >= from && g <= to));
}

/** Teilt nach Beträgen auf: Bei einem Telefonanbieter laufen oft mehrere Verträge. */
function byAmount(lines: Line[]): Line[][] {
  const groups: Line[][] = [];
  for (const line of [...lines].sort((a, b) => b.cents - a.cents)) {
    const group = groups.at(-1);
    if (group && line.cents / group[0]!.cents <= sameUpTo) group.push(line); else groups.push([line]);
  }
  return groups.map((g) => g.sort((a, b) => a.date.localeCompare(b.date)));
}

/** Der jüngste Teil, der im Takt liegt. Was davor war, etwa eine doppelte Abbuchung im ersten Monat, stört nicht. */
function inRhythm(lines: Line[]): { lines: Line[]; every: RegularCost['every'] } | undefined {
  for (let start = 0; start < lines.length - 1; start++) {
    const recent = lines.slice(start), rhythm = rhythmOf(recent);
    if (rhythm) return { lines: recent, every: rhythm.every };
  }
  return undefined;
}

/**
 * Findet feste Kosten in den Umsätzen. `until` ist der jüngste Tag, bis zu dem Umsätze bekannt sind: Fehlt bis dahin die nächste Abbuchung, läuft der Vertrag wohl nicht mehr.
 * `skip` nimmt aus, was anderswo zählt, etwa Steuern und Umbuchungen auf eigene Konten.
 */
export function findRegular(all: readonly Line[], until: string, skip: (line: Line) => boolean = () => false): RegularCost[] {
  const out = all.filter((l) => l.cents < 0 && l.name.trim() !== '' && !skip(l)), found: RegularCost[] = [];
  for (const [, lines] of Map.groupBy(out, (l) => fold(companyKey(l.name) || l.name))) {
    const used = new Set<string>();
    const take = (group: Line[]): boolean => {
      const run = inRhythm(group);
      if (!run) return false;
      const last = run.lines.at(-1)!, next = monthsLater(last.date, run.every);
      for (const l of group) used.add(l.id);
      if (shiftDay(next, graceDays) < until) return true;
      const recent = run.lines.slice(-3).map((l) => -l.cents), cents = Math.max(...recent);
      found.push({ name: last.name, cents, ...(Math.min(...recent) < cents ? { varies: true as const } : {}), every: run.every, last: last.date, next, ids: run.lines.map((l) => l.id) });
      return true;
    };
    for (const group of byAmount(lines)) take(group);
    const rest = lines.filter((l) => !used.has(l.id)).sort((a, b) => a.date.localeCompare(b.date)), recent = rest.slice(-6).map((l) => -l.cents);
    if (recent.length > 0 && Math.max(...recent) <= Math.min(...recent) * variesUpTo) take(rest);
  }
  return found.sort((a, b) => monthly(b) - monthly(a) || a.name.localeCompare(b.name, 'de'));
}

/** Auf den Monat umgelegt. */
export const monthly = ({ cents, every }: Pick<RegularCost, 'cents' | 'every'>): number => Math.round(cents / every);
