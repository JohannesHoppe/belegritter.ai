import { german } from './day.ts';
import { euro } from './decide.ts';
import { monthLabel, shiftDay } from './period.ts';

/** Eine Steuer, die noch zu zahlen ist: eine Rate aus dem Bescheid oder ein offener Beleg vom Finanzamt. */
export interface DueTax { id: string; name: string; /** JJJJ-MM-TT */ day: string; cents: number; vat?: true }
export interface TaxNotice { key: string; topic: string; text: string }

const soonDays = 5, warnDays = 4;
/** So weit voraus zählt, was ohnehin bald vom Konto geht. */
export const plannedDays = 14;

/** Wenige Tage bevor die Kanzlei die Daten des Vormonats haben will, solange sie noch nicht exportiert sind. */
export function handoverNotice(day: number | undefined, today: string, exported: (month: string) => boolean): TaxNotice[] {
  const month = monthsLater(`${today.slice(0, 7)}-01`, -1).slice(0, 7), left = (day ?? 0) - Number(today.slice(8));
  if (day === undefined || left < 0 || left > 3 || exported(month)) return [];
  return [{ key: `kanzlei:${month}`, topic: 'verspaetet', text: `Deine Kanzlei möchte die Daten für ${monthLabel(month)} bis zum ${day}. haben. Soll ich nachsehen, was noch fehlt, und sie danach in Lexware exportieren?` }];
}

/** Derselbe Tag `n` Monate später, höchstens der letzte des Monats (§ 188 Abs. 3 BGB). */
export function monthsLater(day: string, n: number): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number), last = new Date(Date.UTC(year, month - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + n, Math.min(date, last))).toISOString().slice(0, 10);
}

/** § 240 Abs. 1 AO: 1 % je angefangenem Monat, vom auf 50 € abgerundeten Betrag. */
export const surchargeCents = (cents: number, months: number): number => Math.floor(cents / 5000) * 50 * months;

/** Was der Belegritter zu fälligen Steuern von sich aus sagt. Die meisten kennen ihre Termine und schieben bewusst. Er fragt deshalb einmal vorher, meldet sich, sobald Geld da ist (`freeCents`), und bevor es teurer wird. Dazwischen bleibt er still. */
export function taxNotices(due: DueTax[], today: string, freeCents?: number): TaxNotice[] {
  const late = due.filter((d) => d.day < today).sort((a, b) => a.day.localeCompare(b.day)), soon = due.filter((d) => d.day >= today && d.day <= shiftDay(today, soonDays));
  return [
    ...late.filter((d) => freeCents !== undefined && freeCents >= d.cents).map((d) => ({ key: `luft:${d.id}`, topic: 'verspaetet', text: `Auf deinem Konto ist wieder Luft. ${d.name}: ${euro(d.cents)}, fällig war der ${german(d.day)}. Überweist du das jetzt, wächst der Säumniszuschlag nicht weiter.` })),
    ...late.flatMap((d) => {
      let months = 1;
      while (monthsLater(d.day, months) < today) months++;
      const until = monthsLater(d.day, months), extra = surchargeCents(d.cents, 1);
      if (extra === 0 || until > shiftDay(today, warnDays)) return [];
      return [{
        key: `monat:${d.id}:${months}`, topic: d.vat || months === 1 ? 'verspaetet' : 'steuer_stunden',
        text: `${d.name}: ${euro(d.cents)}, fällig war der ${german(d.day)}. Überweist du bis zum ${german(until)}, sparst du dir weitere ${euro(extra)} Säumniszuschlag.${d.vat ? ' Bei der Umsatzsteuer kann zu spätes Zahlen außerdem ein Bußgeld kosten.' : months > 1 ? ' Reicht es gerade nicht, lassen sich Vorauszahlungen manchmal senken oder stunden. Frag mich gern danach und besprich es mit deinem Steuerberater.' : ''}`,
      }];
    }),
    ...soon.map((d) => ({ key: `bald:${d.id}`, topic: 'verspaetet', text: `${d.name}: ${euro(d.cents)}, fällig ${d.day === today ? 'ist sie heute' : `am ${german(d.day)}`}. Passt es gerade nicht, sag mir Bescheid, dann sehen wir uns an, was geht.` })),
  ];
}
