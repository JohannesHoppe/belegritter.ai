/** Der Tag eines Zeitpunkts nach deutscher Uhr, ohne Angabe der heutige. */
export const dayOf = (at: string | Date = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date(at));

/** Ein Tag wie `2026-12-24` in deutscher Schreibweise. */
export const german = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');
