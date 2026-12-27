import type { Locator, Page, Response } from 'playwright-core';

/** So zeigt Lexware, dass noch Daten kommen: graue Flächen oder ein Ladekreis. Der Kreis in einem Knopf gehört zu etwas anderem, etwa zum Abruf bei der Bank. */
export const placeholders = (page: Page): Locator => page.locator('.MuiSkeleton-root:not(button *), [role=progressbar]:not(button *)').filter({ visible: true });

/**
 * Ob in einer Liste mindestens eine Zeile steht. Wartet auf die Zeile. „Leer“ gilt erst, wenn Lexware keine Platzhalter mehr zeigt und danach `emptyMs` lang nichts kommt.
 * Auf ein Ende des Netzverkehrs wartet hier nichts: Eine einzige Abfrage, die sich ständig wiederholt, hielte ihn sonst für immer auf.
 */
export async function hasRows(rows: Locator, emptyMs: number, limitMs = 60_000): Promise<boolean> {
  const loading = placeholders(rows.page());
  for (const until = Date.now() + limitMs; Date.now() < until;) {
    // Vorher nachsehen: Verschwinden die Platzhalter erst am Ende des Wartens, kommen die Zeilen gerade.
    const settled = await loading.count() === 0;
    if (await rows.first().waitFor({ state: 'attached', timeout: emptyMs }).then(() => true, () => false)) return true;
    if (settled && await loading.count() === 0) return false;
  }
  throw new Error('Lexware zeigt die Liste auch nach einer Minute noch nicht. Versuch es bitte gleich noch einmal.');
}

/**
 * Hört mit, bis Lexware selbst eine ganz bestimmte Auskunft bekommen hat. Ruft nichts ab. Vor dem Schritt aufrufen, der sie auslöst, und danach darauf warten.
 * Nur für das, was fehlen darf und kein eigenes Element dafür hat, etwa eine Warnung. Sonst ist das erwartete Element die bessere Wahl.
 */
export const answered = (page: Page, which: (url: URL, response: Response) => boolean, timeout = 30_000): Promise<void> => listen(page, which, timeout, async () => {});
/** Wie `answered`, dazu was in der Auskunft steht. */
export const overheard = (page: Page, which: (url: URL, response: Response) => boolean, timeout = 30_000): Promise<unknown> => listen(page, which, timeout, (r) => r.json() as Promise<unknown>);

function listen<T>(page: Page, which: (url: URL, response: Response) => boolean, timeout: number, take: (r: Response) => Promise<T>): Promise<T> {
  const answer = page.waitForResponse((r) => which(new URL(r.url()), r), { timeout }).then(async (r) => {
    await r.finished();
    if (!r.ok()) throw new Error(`Auskunft mit ${r.status()} abgelehnt`);
    return take(r);
  });
  // Scheitert schon der Schritt davor, wartet niemand mehr auf die Auskunft. Wer wartet, bekommt den Fehler trotzdem.
  answer.catch(() => {});
  return answer;
}

/** Ob etwas erscheint, dessen Daten schon da sind. Es fehlt höchstens noch das Zeichnen. */
export const appears = (what: Locator, timeout = 1500): Promise<boolean> => what.first().waitFor({ state: 'attached', timeout }).then(() => true, () => false);
