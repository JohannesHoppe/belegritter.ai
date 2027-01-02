import type { TransactionRow } from '@protocol';

/** Wozu eine Zahlung passt, in der Liste und in der Ansicht mit denselben Worten. */
export const fitsTo = (t: Pick<TransactionRow, 'match' | 'state' | 'settled'>): string =>
  t.match?.message ??
  (t.state === 'assigned'
    ? 'Schon zugeordnet.'
    : t.settled
      ? 'Schon woanders gebucht.'
      : 'Noch kein passender Beleg gefunden.');
