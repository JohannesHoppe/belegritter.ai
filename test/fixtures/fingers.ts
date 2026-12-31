/** Prüft, was `finger.js` zu einem Fingertipp ohne Wirkung mitgeschrieben hat. Safari unter iOS 26 bricht manche Berührung selbst ab, dann tippt auch ein Mensch noch einmal. Alles andere ist ein Fehler der App. */
export function checkLostTap(fingers: string[]): void {
  const came = fingers.flatMap((one) => /^[\d.]+ s (pointer\w+|click) /.exec(one)?.[1] ?? []);
  if (came.includes('click')) throw new Error('Der Fingertipp kam an, und die App tat nichts.');
  if (!came.includes('pointercancel')) throw new Error(`Der Fingertipp verschwand, ohne dass Safari ihn abbrach. Angekommen: ${came.join(', ') || 'nichts'}.`);
}
