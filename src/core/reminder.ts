import { amountsIn } from './commands.ts';
import { german } from './day.ts';
import { euro } from './decide.ts';
import { shiftDay } from './period.ts';

/** Eine Erinnerung ist freundlich und nennt keine Folgen. Eine Mahnung setzt eine Frist und darf eine Gebühr verlangen. */
export interface ReminderWish { kind: 'reminder' | 'dunning'; feeCents: number; payUntil?: string }
/** Was dem Kunden schon geschrieben wurde. */
export interface Letter { id: string; title: string; date: string }

/** So viel Zeit gibt eine Mahnung, wenn der Nutzer nichts anderes sagt. */
export const usualDays = 14;
const words: Record<string, number> = { einer: 1, eine: 1, einem: 1, zwei: 2, drei: 3, vier: 4 };

/** Liest Art, Gebühr und Frist aus dem Satz. Was er nicht versteht, darf er nicht stillschweigend weglassen. */
export function reminderIn(text: string, today: string): ReminderWish | { unclear: string } {
  const wantsFee = /gebühr|mahnkosten/iu.test(text) && !/ohne (?:mahn)?gebühr|keine (?:mahn)?gebühr/iu.test(text);
  const near = wantsFee ? [/(\d[\d.]*(?:,\d{1,2})? ?(?:€|euro))(?: \p{L}+)? (?:mahn)?(?:gebühr|kosten)/iu, /(?:gebühr|kosten)(?: (?:von|über|in höhe von|:))?:? ?(\d[\d.]*(?:,\d{1,2})? ?(?:€|euro))/iu].map((r) => r.exec(text)?.[1]).find(Boolean) : undefined;
  const all = amountsIn(text), feeCents = wantsFee ? (near ? amountsIn(near)[0]! : all.length === 1 ? all[0]! : 0) : 0;
  if (wantsFee && feeCents <= 0) return { unclear: 'Wie hoch soll die Mahngebühr sein? Sag es mir bitte noch einmal mit dem Betrag, etwa: Mahn die Schmiede Amboss mit 5 € Gebühr.' };
  const kind = wantsFee || (/mahn/iu.test(text) && !/erinner/iu.test(text)) ? 'dunning' : 'reminder';

  const span = /(?<!\p{L})(\d{1,3}|einer?|einem|zwei|drei|vier) (tage?n?|wochen?)(?!\p{L})/iu.exec(text), day = /(?:bis|frist)[^\d]{0,12}(\d{1,2})\.(\d{1,2})\.(\d{4})?(?!\d)/iu.exec(text);
  const count = span ? (words[span[1]!.toLowerCase()] ?? Number(span[1])) * (/^w/i.test(span[2]!) ? 7 : 1) : 0;
  let payUntil = kind === 'dunning' ? shiftDay(today, usualDays) : undefined;
  if (day) {
    const [, d, m, y] = day, inYear = (year: string) => `${year}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`;
    // Ohne Jahr ist der nächste solche Tag gemeint: Im Dezember liegt der 10.1. im neuen Jahr.
    payUntil = inYear(y ?? today.slice(0, 4));
    if (!y && payUntil <= today) payUntil = inYear(String(Number(today.slice(0, 4)) + 1));
    if (new Date(`${payUntil}T12:00:00Z`).toISOString().slice(0, 10) !== payUntil || payUntil <= today || payUntil > shiftDay(today, 100)) return { unclear: 'Bis wann soll der Kunde zahlen? Nenn mir bitte einen Tag in den nächsten Wochen, etwa: bis zum 15.1.' };
  } else if (count > 0 && /frist|bis|innerhalb|binnen|zeit|(?<!\p{L})in(?!\p{L})/iu.test(text)) payUntil = shiftDay(today, count);
  return { kind, feeCents, ...(payUntil ? { payUntil } : {}) };
}

export interface ReminderFacts { number: string; date: string; due: string; openCents: number; earlier: Letter[] }

/** Überschrift, Text und Summe des Schreibens. Genau das sieht der Nutzer vor seinem Ja. */
export function writeReminder({ kind, feeCents, payUntil }: ReminderWish, { number, date, due, openCents, earlier }: ReminderFacts): { title: string; introduction: string; totalCents: number } {
  const totalCents = openCents + feeCents, dunned = earlier.filter((l) => /mahnung/i.test(l.title)).length, last = earlier.at(-1);
  const facts = `Unsere Rechnung ${number} vom ${german(date)} war am ${german(due)} fällig.`;
  const until = payUntil ? `bis zum ${german(payUntil)}` : 'in den nächsten Tagen';
  if (kind === 'reminder') return { title: 'Zahlungserinnerung', introduction: `${facts} Offen sind noch ${euro(openCents)}. Sicher ist es nur untergegangen: Bitte überweisen Sie den Betrag ${until}.`, totalCents };
  return {
    title: dunned === 0 ? 'Mahnung' : `${dunned + 1}. Mahnung`, totalCents,
    introduction: `${facts} ${last ? `Trotz unseres Schreibens vom ${german(last.date)} sind` : 'Bisher sind'} noch ${euro(openCents)} offen. ${feeCents > 0 ? `Dazu kommt eine Mahngebühr von ${euro(feeCents)}. ` : ''}Bitte überweisen Sie ${euro(totalCents)} ${until}.`,
  };
}
