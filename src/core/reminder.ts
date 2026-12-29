import { german } from './day.ts';
import { euro } from './decide.ts';

/** Eine Erinnerung ist freundlich und nennt keine Folgen. Eine Mahnung setzt eine Frist und darf eine Gebühr verlangen. */
export interface ReminderWish { kind: 'reminder' | 'dunning'; feeCents: number; payUntil?: string; /** Was der Kunde außerdem wissen soll, etwa warum sein Abzug nicht gilt. Beträge und Fristen setzt der Belegritter selbst ein. */ note?: string }
/** Was dem Kunden schon geschrieben wurde. */
export interface Letter { id: string; title: string; date: string }

/** So viel Zeit gibt eine Mahnung, wenn der Nutzer nichts anderes sagt. */
export const usualDays = 14;

export interface ReminderFacts { number: string; date: string; due: string; openCents: number; /** Was die Rechnung ursprünglich verlangt. */ grossCents?: number; earlier: Letter[] }

/** Überschrift, Text und Summe des Schreibens. Genau das sieht der Nutzer vor seinem Ja. */
export function writeReminder({ kind, feeCents, payUntil, note }: ReminderWish, { number, date, due, openCents, grossCents = openCents, earlier }: ReminderFacts): { title: string; introduction: string; totalCents: number } {
  const totalCents = openCents + feeCents, dunned = earlier.filter((l) => /mahnung/i.test(l.title)).length, last = earlier.at(-1);
  const facts = `Unsere Rechnung ${number} vom ${german(date)} war am ${german(due)} fällig.`;
  const partly = grossCents > openCents, told = note ? `${note} ` : '';
  const open = partly ? `${euro(openCents)} von ${euro(grossCents)}` : euro(openCents);
  const until = payUntil ? `bis zum ${german(payUntil)}` : 'in den nächsten Tagen';
  // Wer einen Teil bezahlt hat, hat die Rechnung nicht vergessen.
  if (kind === 'reminder') return { title: 'Zahlungserinnerung', introduction: `${facts} Offen sind noch ${open}. ${note || partly ? told : 'Sicher ist es nur untergegangen: '}Bitte überweisen Sie den ${partly ? 'Rest' : 'Betrag'} ${until}.`, totalCents };
  return {
    title: dunned === 0 ? 'Mahnung' : `${dunned + 1}. Mahnung`, totalCents,
    introduction: `${facts} ${last ? `Trotz unseres Schreibens vom ${german(last.date)} sind` : 'Bisher sind'} noch ${open} offen. ${told}${feeCents > 0 ? `Dazu kommt eine Mahngebühr von ${euro(feeCents)}. ` : ''}Bitte überweisen Sie ${euro(totalCents)} ${until}.`,
  };
}
