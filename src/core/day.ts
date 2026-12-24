/** Ein Tag wie `2026-12-24` in deutscher Schreibweise. */
export const german = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');
