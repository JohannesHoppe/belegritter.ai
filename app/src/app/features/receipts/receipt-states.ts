import type { ReceiptRow } from '@protocol';

/** Wie der Stand eines Belegs heißt und unter welcher Auswahl er steht. */
export const RECEIPT_STATES: Record<
  ReceiptRow['state'],
  { label: string; chip: string; view: 'open' | 'done' | 'left' }
> = {
  waiting: { label: 'Wartet', chip: '', view: 'open' },
  question: { label: 'Frage offen', chip: 'chip-warn', view: 'open' },
  doubtful: { label: 'Würde fragen', chip: 'chip-warn', view: 'open' },
  clear: { label: 'Eindeutig', chip: 'chip-accent', view: 'open' },
  booked: { label: 'Gebucht', chip: 'chip-done', view: 'done' },
  left: { label: 'Bei dir', chip: 'chip-muted', view: 'left' },
};
