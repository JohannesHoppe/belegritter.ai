/** Prüft, was `finger.js` zu einem Fingertipp ohne Wirkung mitgeschrieben hat. Safari unter iOS 26 bricht manche Berührung selbst ab, dann tippt auch ein Mensch noch einmal. Alles andere ist ein Fehler der App. */
export function checkLostTap(fingers: string[]): void {
  const came = fingers.flatMap((one) => /^[\d.]+ s (pointer\w+|click) /.exec(one)?.[1] ?? []);
  if (came.includes('click')) throw new Error('Der Fingertipp kam an, und die App tat nichts.');
  if (!came.includes('pointercancel')) throw new Error(`Der Fingertipp verschwand, ohne dass Safari ihn abbrach. Angekommen: ${came.join(', ') || 'nichts'}.`);
}

const parts = (lines: string[]) => lines.flatMap((line) => { const found = /^([\d.]+) s (.+) \[(\w+)\]$/.exec(line); return found ? [{ at: Number(found[1]), what: found[2]!, page: found[3]! }] : []; });

/** Das Kennzeichen der Seite, die gerade offen ist, sobald sie fertig geladen ist. Was ältere Seiten gemeldet haben, zählt nicht. */
export function loadedPage(lines: string[]): string | undefined {
  const all = parts(lines), page = all.filter((one) => one.what === 'Seite beginnt').at(-1)?.page;
  const has = (what: string) => all.some((one) => one.page === page && one.what === what);
  return page !== undefined && has('pageshow') && !has('pagehide') ? page : undefined;
}

/** Wo der letzte Finger aufsetzte und wie viele Sekunden nach dem Ende des Ladens. Negativ: Die Seite lud noch. */
export function lastTap(lines: string[]): { page: string; afterLoading: number | undefined } | undefined {
  const all = parts(lines), tap = all.filter((one) => one.what.startsWith('pointerdown ')).at(-1);
  if (!tap) return undefined;
  const shown = all.find((one) => one.page === tap.page && one.what === 'pageshow');
  return { page: tap.page, afterLoading: shown && Math.round((tap.at - shown.at) * 10) / 10 };
}
