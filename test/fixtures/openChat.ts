import type { Page } from 'playwright-core';

/**
 * Öffnet das Gespräch und wartet, bis sein Eingabefeld angeschlossen ist. Auch die Übersicht hat ein solches Feld, und `composer` heißt nur das im Gespräch.
 * Beim Seitenwechsel steht es ein paar Millisekunden da, bevor Angular es anschließt. Kein Mensch tippt so schnell, ein Test schon, und dann ginge der Satz verloren.
 */
export async function openChat(page: Page): Promise<void> {
  await page.getByTestId('nav-gespraech').click();
  await page.locator('app-chat-input.composer textarea:is(.ng-untouched, .ng-touched)').waitFor();
}
