import type { Download, Page } from 'playwright-core';
import { monthLabel, shiftMonth } from '../core/period.ts';
import { openLexware, unknown } from './transactions.ts';

const kind = 'Belegbilder mit Buchungsvorschlag';
const monthNames = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
/** Mit einer Anbindung an die Kanzlei überträgt derselbe Knopf sofort und schreibt dabei fest. */
const connected = /Datenübertragung an Steuerkanzlei|DATEV-Datenservice|ADDISON|Agenda Connect/i;

/** Die fertigen Exporte dieses Monats. Sie stehen unten auf der Seite und bleiben dort einige Tage. */
function exportsOf(page: Page, month: string) {
  const last = new Date(Date.parse(`${shiftMonth(month, 1)}-01`) - 86_400_000).toISOString().slice(8, 10);
  const [year, m] = [month.slice(2, 4), month.slice(5)];
  return page.locator('.card').filter({ hasText: kind }).filter({ hasText: `Daten vom 01.${m}.${year} bis ${last}.${m}.${year}` });
}
const links = async (page: Page, month: string) => exportsOf(page, month).locator('a[href]').evaluateAll((all) => all.map((a) => a.getAttribute('href') ?? ''));

async function openExports(page: Page): Promise<void> {
  // Ohne „#/“ am Ende, denn damit lüde der Browser eine schon offene Seite nicht neu.
  await openLexware(page, '/dataexport/export/');
  await page.getByRole('button', { name: 'Export starten' }).waitFor({ timeout: 20_000 }).catch(() => unknown('Export starten'));
}

/**
 * Lässt Lexware die Belege eines Monats mit Buchungsvorschlägen als ZIP-Datei zusammenstellen. `start` läuft unmittelbar vor dem Klick.
 * Übertragen wird nichts. Ist eine Kanzlei angebunden oder fragt Lexware etwas nach, hält er an.
 */
export async function exportForAdvisor(page: Page, month: string, { start = () => {}, mayContinue = () => {}, waitMs = 300_000, pauseMs = 5000 }: { start?: () => void; mayContinue?: () => void; waitMs?: number; pauseMs?: number } = {}): Promise<Download> {
  await openExports(page);
  if (connected.test(await page.locator('body').innerText())) throw new Error('Dein Lexware ist mit der Steuerkanzlei verbunden und könnte die Daten sofort übertragen und festschreiben. Diesen Export starte bitte selbst.');
  await chooseMonth(page, month);
  await page.locator('#exportDocImages').check({ timeout: 5000 });
  const before = new Set(await links(page, month));

  mayContinue();
  start();
  await page.getByRole('button', { name: 'Export starten' }).click({ timeout: 10_000 });
  for (const deadline = Date.now() + waitMs; ;) {
    await page.waitForTimeout(pauseMs);
    if (await page.getByRole('dialog').first().isVisible()) throw new Error('Lexware fragt vor dem Export etwas nach. Ich habe nichts bestätigt. Sieh es dir dort bitte selbst an.');
    if (await page.getByText('Der ausgewählte Zeitraum enthält keine Belege').isVisible()) throw new Error('Lexware findet in diesem Monat keine Belege für den Export.');
    // Die Seite zeigt von selbst nicht verlässlich, dass der Export fertig ist.
    await openExports(page);
    const fresh = (await links(page, month)).find((href) => !before.has(href));
    if (fresh) {
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), exportsOf(page, month).locator(`a[href="${fresh}"]`).click({ timeout: 10_000 })]);
      return download;
    }
    if (Date.now() > deadline) throw new Error('Lexware ist mit dem Export noch nicht fertig. Du findest ihn später dort unter Einstellungen, Export, ganz unten.');
    mayContinue();
  }
}

async function chooseMonth(page: Page, month: string): Promise<void> {
  const shown = page.locator('input[type=text][readonly]').first();
  const label = monthLabel(month);
  if (await shown.inputValue({ timeout: 10_000 }) === label) return;
  await shown.click();
  const calendar = page.locator('#calendar-dropdown');
  const year = Number(month.slice(0, 4));
  for (let i = 0; ; i++) {
    const at = Number(await calendar.locator('.yearDisplay').innerText({ timeout: 5000 }));
    if (at === year) break;
    if (!at || i === 15) unknown('Jahr im Kalender');
    await calendar.locator(at > year ? 'a:has(.bi-caret-left-fill)' : 'a:has(.bi-caret-right-fill)').click({ timeout: 5000 });
  }
  await calendar.getByText(monthNames[Number(month.slice(5)) - 1]!, { exact: true }).click({ timeout: 5000 });
  for (let i = 0; await shown.inputValue() !== label; i++) {
    if (i === 20) unknown('gewählter Monat');
    await page.waitForTimeout(100);
  }
}
