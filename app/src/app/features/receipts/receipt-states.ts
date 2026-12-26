import type { ReceiptRow } from '@protocol';

type ReceiptView = 'open' | 'done' | 'left' | 'none';

/** Wie der Stand eines Belegs heißt und unter welcher Auswahl er steht. */
const RECEIPT_STATES: Record<
  ReceiptRow['state'],
  { label: string; chip: string; view: ReceiptView }
> = {
  waiting: { label: 'Wartet', chip: '', view: 'open' },
  question: { label: 'Frage offen', chip: 'chip-warn', view: 'open' },
  doubtful: { label: 'Würde fragen', chip: 'chip-warn', view: 'open' },
  clear: { label: 'Eindeutig', chip: 'chip-accent', view: 'open' },
  booked: { label: 'Gebucht', chip: 'chip-done', view: 'done' },
  left: { label: 'Bei dir', chip: 'chip-muted', view: 'left' },
};

/** Was der Nutzer für erledigt erklärt hat, wartet auf niemanden und steht nur unter allen Belegen. */
export function receiptState(r: ReceiptRow): { label: string; chip: string; view: ReceiptView } {
  return r.finished
    ? { label: 'Erledigt', chip: 'chip-muted', view: 'none' }
    : RECEIPT_STATES[r.state];
}
