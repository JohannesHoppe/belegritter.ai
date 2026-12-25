import type { ReceiptRow } from '@protocol';

/** Wie der Stand eines Belegs heißt. `done` heißt, Belegritter hat damit nichts mehr zu tun. */
export const RECEIPT_STATES: Record<
  ReceiptRow['state'],
  { label: string; chip: string; done: boolean }
> = {
  waiting: { label: 'Wartet', chip: '', done: false },
  question: { label: 'Frage offen', chip: 'chip-warn', done: false },
  doubtful: { label: 'Würde fragen', chip: 'chip-warn', done: false },
  clear: { label: 'Eindeutig', chip: 'chip-accent', done: false },
  booked: { label: 'Gebucht', chip: 'chip-muted', done: true },
  left: { label: 'Machst du selbst', chip: 'chip-muted', done: true },
};
