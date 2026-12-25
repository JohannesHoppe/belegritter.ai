import { count } from './words.ts';

export interface MorningFacts {
  /** So viele Belege hat Belegritter seit der letzten Meldung allein gebucht. */
  booked: number;
  /** So viele Zahlungen hat er seitdem allein zugeordnet oder nach einer Regel gebucht. */
  payments: number;
  questions: number;
  receipts: number;
  /** So viele Zahlungen warten nur noch auf ein Ja. */
  toConfirm: number;
  /** Zu so vielen Abbuchungen liegt in Lexware kein Beleg. */
  withoutReceipt: number;
  overdue: { count: number; text: string };
  /** Zahlungen, die nach einer Regel fehlen, je ein Satz. */
  missing: string[];
}

/** Die Kurzmeldung am Morgen, je Zeile ein Satz. Leer heißt: nichts zu sagen. */
export function morningLines({ booked, payments, questions, receipts, toConfirm, withoutReceipt, overdue, missing }: MorningFacts): string[] {
  return [
    ...(booked > 0 ? [`${count(booked, 'Beleg habe', 'Belege habe')} ich seit der letzten Meldung gebucht.`] : []),
    ...(payments > 0 ? [`${count(payments, 'Zahlung habe', 'Zahlungen habe')} ich seitdem zugeordnet.`] : []),
    ...(questions > 0 ? [`${count(questions, 'Rückfrage wartet', 'Rückfragen warten')} auf deine Antwort.`] : []),
    ...(receipts > 0 ? [`${count(receipts, 'Beleg ist', 'Belege sind')} noch nicht gebucht.`] : []),
    ...(toConfirm > 0 ? [`${count(toConfirm, 'Zahlung wartet', 'Zahlungen warten')} nur noch auf dein Ja.`] : []),
    ...(withoutReceipt > 0 ? [`Zu ${count(withoutReceipt, 'Abbuchung', 'Abbuchungen')} fehlt ein Beleg.`] : []),
    ...(overdue.count > 0 ? [`${count(overdue.count, 'Rechnung ist', 'Rechnungen sind')} überfällig, zusammen ${overdue.text}.`] : []),
    ...missing,
  ];
}
