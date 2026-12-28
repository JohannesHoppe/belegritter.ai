import { german } from './day.ts';
import { euro } from './decide.ts';
import type { BankLine } from './bankFile.ts';
import { shiftDay } from './period.ts';

/** Ein Bankkonto oder die Kasse, wie es am Ende eines Monats in den Büchern steht. */
export interface Balance { account: string; cash: boolean; /** Saldenvortrag zum Jahresbeginn. */ openingCents: number; bookedCents: number }
/** Eine Bewegung auf dem Konto. `openCents`: was davon noch keinem Beleg und keiner Kategorie zugeordnet ist und deshalb in den Büchern fehlt. */
export type Moved = BankLine & { openCents: number };

export interface Compared { openCount: number; openCents: number; /** Was auf dem Auszug stehen müsste. */ expectedCents: number; /** So viel mehr oder weniger steht wirklich da. */ gapCents?: number; clues: string[] }

const near = (l: BankLine) => `${l.name || l.purpose || 'ohne Namen'}, ${german(l.date)}, ${euro(l.cents)}`;

/** Rechnet vor, was am Stichtag auf dem Auszug stehen müsste, und sucht bei einer Abweichung nach dem Grund. */
export function compareBalance({ openingCents, bookedCents, cash }: Balance, lines: Moved[], day: string, actualCents?: number): Compared {
  // Was vor dem 1. Januar war, steckt schon im Saldenvortrag.
  const until = lines.filter((l) => l.date <= day && l.date >= `${day.slice(0, 4)}-01-01`), open = until.filter((l) => l.openCents !== 0);
  const openCents = open.reduce((s, l) => s + l.openCents, 0), expectedCents = bookedCents + openCents;
  const base = { openCount: open.length, openCents, expectedCents, clues: [] };
  if (actualCents === undefined) return base;
  const gapCents = actualCents - expectedCents, clues: string[] = [];
  if (gapCents === 0) return { ...base, gapCents };
  const twin = until.find((l, i) => l.cents === -gapCents && until.findIndex((o) => o.cents === l.cents && o.date === l.date && o.name === l.name && o.purpose === l.purpose) !== i);
  if (twin) clues.push(`${cash ? 'Dieser Eintrag' : 'Dieser Umsatz'} steht zweimal da und könnte doppelt sein: ${near(twin)}.`);
  // Bank und Lexware können denselben Umsatz auf zwei Seiten des Monatsendes führen.
  const later = lines.find((l) => l.date > day && l.date <= shiftDay(day, 5) && l.cents === gapCents);
  if (later) clues.push(`Genau dieser Betrag steht in Lexware erst nach dem Stichtag: ${near(later)}.`);
  const edge = until.find((l) => l !== twin && l.date >= shiftDay(day, -5) && l.cents === -gapCents);
  if (edge && !twin) clues.push(`Genau dieser Betrag steht in Lexware kurz vor dem Stichtag, auf dem Auszug vielleicht erst danach: ${near(edge)}.`);
  if (openingCents === 0) clues.push(`Für ${day.slice(0, 4)} ist in Lexware kein Anfangsbestand eingetragen. Stand am 1. Januar schon Geld ${cash ? 'in der Kasse' : 'auf dem Konto'}, fehlt genau das. Trag es in Lexware als Saldenvortrag ein.`);
  if (clues.length === 0 || (clues.length === 1 && openingCents === 0)) clues.push(cash ? `Vielleicht fehlt ein Eintrag über ${euro(gapCents)}, oder einer steht mit falschem Betrag da.` : `Vielleicht fehlt ein Umsatz über ${euro(gapCents)}. Hol die neuesten Umsätze von der Bank und vergleich dann noch einmal.`);
  return { ...base, gapCents, clues };
}
