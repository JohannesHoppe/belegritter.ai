import { german } from './day.ts';
import { euro } from './decide.ts';
import type { BankLine } from './bankFile.ts';
import { shiftDay } from './period.ts';

/** Ein Bankkonto oder die Kasse, wie es am Ende eines Monats in den Büchern steht. */
export interface Balance { account: string; cash: boolean; /** Saldenvortrag zum Jahresbeginn. */ openingCents: number; bookedCents: number }
/** Eine Bewegung auf dem Konto. `openCents`: was davon noch keinem Beleg und keiner Kategorie zugeordnet ist und deshalb in den Büchern fehlt. */
export type Moved = BankLine & { openCents: number };

/** Ein Betrag, auch im Minus. Das Eurozeichen darf fehlen, wenn Cent dabeistehen. */
export function balanceIn(text: string): number | undefined {
  const all = [...text.matchAll(/(?<![\d.,])([-−–]\s?)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2})(?!\d)\s*(?:€|euro)?|\s*(?:€|euro))(\s*(?:im minus|soll|miese))?/giu)];
  if (all.length !== 1) return undefined;
  const [, minus, whole, part = '0', after] = all[0]!;
  const cents = Number(whole!.replaceAll('.', '')) * 100 + Number(part);
  return minus || after || /(?<!\p{L})(?:minus|im soll|überzogen)(?!\p{L})/iu.test(text) ? -cents : cents;
}

const what = String.raw`(?:konto|bank|kassen)(?:stand|stände|saldo|salden|bestand)|(?<!\p{L})saldo|(?<!\p{L})kontoauszug|(?<!\p{L})(?:bank|konto|konten|kasse) und (?:bücher|buchhaltung)`;
/** Das entscheidet der Code: Wer nach dem Kontostand fragt, will nie einen Beleg oder eine Zahlung sehen. */
export const meansBalance = (text: string): boolean => new RegExp(`${what}|(?:stimmt|passt|wie ?viel|vergleich\\p{L}*)(?:\\s+\\S+){0,5}\\s+kasse(?!\\p{L})`, 'iu').test(text)
  && /stimm|pass|vergleich|abgleich|prüf|wie (?:hoch|viel|ist|steht|sind)|wieviel|was (?:ist|steht)|€|euro|\d,\d\d/iu.test(text) && !/(?<!\p{L})(?:regel|merk|notier|eingelesen|einlesen|lade|import)/iu.test(text);
/** Antwortet der Nutzer nur mit dem Betrag von seinem Auszug? */
export const answersBalance = (text: string): boolean => text.length <= 80 && balanceIn(text) !== undefined && !text.includes('?') && !/(?<!\p{L})(?:zeig|such|buch|schreib|stell|mahn|erinner|verschick|überweis|rechnung|beleg|ausgegeben|bezahlt|abgehoben|regel|km)/iu.test(text);

export interface Compared { openCount: number; openCents: number; /** Was auf dem Auszug stehen müsste. */ expectedCents: number; /** So viel mehr oder weniger steht wirklich da. */ gapCents?: number; clues: string[] }

const near = (l: BankLine) => `${l.name || l.purpose || 'ohne Namen'}, ${german(l.date)}, ${euro(l.cents)}`;

/** Rechnet vor, was am Stichtag auf dem Auszug stehen müsste, und sucht bei einer Abweichung nach dem Grund. */
export function compareBalance({ openingCents, bookedCents, cash }: Balance, lines: Moved[], day: string, actualCents?: number): Compared {
  const until = lines.filter((l) => l.date <= day), open = until.filter((l) => l.openCents !== 0);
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
