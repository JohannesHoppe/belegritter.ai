import { count } from './words.ts';

export interface MorningFacts {
  /** So viele Belege hat Belegritter seit der letzten Meldung allein gebucht. */
  booked: number;
  /** So viele Zahlungen hat er seitdem allein zugeordnet oder nach einer Regel gebucht. */
  payments: number;
  questions: number;
  receipts: number;
  overdue: { count: number; text: string };
  /** Zahlungen, die nach einer Regel fehlen, je ein Satz. */
  missing: string[];
}

/** Die Kurzmeldung am Morgen, je Zeile ein Satz. Leer heißt: nichts zu sagen. */
export function morningLines({ booked, payments, questions, receipts, overdue, missing }: MorningFacts): string[] {
  return [
    ...(booked > 0 ? [`${count(booked, 'Beleg habe', 'Belege habe')} ich seit der letzten Meldung gebucht.`] : []),
    ...(payments > 0 ? [`${count(payments, 'Zahlung habe', 'Zahlungen habe')} ich seitdem zugeordnet.`] : []),
    ...(questions > 0 ? [`${count(questions, 'Rückfrage wartet', 'Rückfragen warten')} auf deine Antwort.`] : []),
    ...(receipts > 0 ? [`${count(receipts, 'Beleg ist', 'Belege sind')} noch nicht gebucht.`] : []),
    ...(overdue.count > 0 ? [`${count(overdue.count, 'Rechnung ist', 'Rechnungen sind')} überfällig, zusammen ${overdue.text}.`] : []),
    ...missing,
  ];
}
