import { answered, appears } from './loading.ts';
import { isDeepStrictEqual } from 'node:util';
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
/** So viele Exporte dieses Monats sind gescheitert, mit dem Grund, den Lexware nennt. */
const failures = async (page: Page, month: string) => (await exportsOf(page, month).locator('.text-danger').allInnerTexts()).map((t) => t.trim().replace(/\s+/g, ' '));
const links = async (page: Page, month: string) => exportsOf(page, month).locator('a[href]').evaluateAll((all) => all.map((a) => a.getAttribute('href') ?? ''));

const advisorConnected = 'Dein Lexware ist mit der Steuerkanzlei verbunden und könnte die Daten sofort übertragen und festschreiben. Diesen Export starte bitte selbst.';

/** Beide Auskünfte, aus denen die Seite ihre Liste der Exporte zeichnet. */
const exportLists = (page: Page) => Promise.all(['/file-exports-for-common-list', '/export-engine/v100/jobs'].map((end) => answered(page, (url) => url.pathname.endsWith(end))));

async function openExports(page: Page): Promise<void> {
  // Ohne „#/“ am Ende, denn damit lüde der Browser eine schon offene Seite nicht neu.
  await openLexware(page, '/dataexport/export/');
  // Ist die Kanzlei angebunden, liegt vielleicht deren Reiter vorn, und der hat keinen solchen Knopf.
  await page.getByRole('button', { name: 'Export starten' }).or(page.getByText(connected)).first().waitFor({ timeout: 20_000 }).catch(() => unknown('Export starten'));
}

/**
 * Lässt Lexware die Belege eines Monats mit Buchungsvorschlägen als ZIP-Datei zusammenstellen, bei vielen Belegen als mehrere. `start` läuft unmittelbar vor dem Klick.
 * Übertragen wird nichts. Ist eine Kanzlei angebunden oder fragt Lexware etwas nach, hält er an.
 */
export async function exportForAdvisor(page: Page, month: string, { start = () => {}, mayContinue = () => {}, waitMs = 300_000, pauseMs = 5000, settleMs = 1000 }: { start?: () => void; mayContinue?: () => void; waitMs?: number; pauseMs?: number; /** In diesem Abstand sieht er nach, ob sich die Liste noch ändert. */ settleMs?: number } = {}): Promise<Download[]> {
  const lists = exportLists(page);
  // Wer vorher anhält, wartet auf keine Liste mehr.
  lists.catch(() => {});
  await openExports(page);
  if (connected.test(await page.locator('body').innerText())) throw new Error(advisorConnected);
  await chooseMonth(page, month);
  await choose(page, 'exportDocImages');
  // Die Liste der Exporte lädt nach dem Knopf. Zu früh gelesen, gälte ein alter Export als der neue.
  const listed = async () => [await links(page, month), await failures(page, month)] as const;
  await lists.catch(() => unknown('Liste der früheren Exporte'));
  let known = await listed();
  for (let same = 0, looked = 0; same < 5; looked++) {
    if (looked === 30) unknown('Liste der Exporte, sie kommt nicht zur Ruhe');
    await page.waitForTimeout(settleMs);
    const now = await listed();
    same = isDeepStrictEqual(now, known) ? same + 1 : 0;
    known = now;
  }
  const before = new Set(known[0]), failed = known[1].length;

  mayContinue();
  // Seit dem Öffnen kann eine Kanzlei dazugekommen sein.
  if (connected.test(await page.locator('body').innerText())) throw new Error(advisorConnected);
  start();
  await page.getByRole('button', { name: 'Export starten' }).click({ timeout: 10_000 });
  for (const deadline = Date.now() + waitMs; ;) {
    await page.waitForTimeout(pauseMs);
    if (await page.getByRole('dialog').first().isVisible()) throw new Error('Lexware fragt vor dem Export etwas nach. Ich habe nichts bestätigt. Sieh es dir dort bitte selbst an.');
    if (await page.getByText('Der ausgewählte Zeitraum enthält keine Belege').isVisible()) throw new NothingToExport('Lexware findet in diesem Monat keine Belege für den Export.');
    // Die Seite zeigt von selbst nicht verlässlich, dass der Export fertig ist.
    const again = exportLists(page);
    again.catch(() => {});
    await openExports(page);
    // Vorher ist die Liste leer, auch wenn die Datei längst da ist.
    await again.catch(() => unknown('Liste der Exporte'));
    await appears(exportsOf(page, month), 5000);
    const running = await exportsOf(page, month).filter({ hasText: 'Export läuft' }).count() > 0;
    const fresh = running ? [] : (await links(page, month)).filter((href) => !before.has(href));
    const downloads: Download[] = [];
    for (const href of fresh) {
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), exportsOf(page, month).locator(`a[href="${href}"]`).click({ timeout: 10_000 })]);
      downloads.push(download);
    }
    if (downloads.length > 0) return downloads;
    const why = await failures(page, month);
    if (!running && why.length > failed) throw new Error(`Lexware hat den Export nicht geschafft: ${why[0]}`);
    if (Date.now() > deadline) throw new Error('Lexware ist mit dem Export noch nicht fertig. Du findest ihn später dort unter Einstellungen, Export, ganz unten.');
    mayContinue();
  }
}

/** Eine klare Absage: Es ist kein Export entstanden. */
export class NothingToExport extends Error {}

/** Der runde Knopf selbst liegt unsichtbar hinter seiner Beschriftung. */
async function choose(page: Page, id: string): Promise<void> {
  const option = page.locator(`#${id}`);
  if (!await option.isChecked({ timeout: 10_000 })) await page.locator(`label[for=${id}]`).click({ timeout: 5000 });
  if (!await option.isChecked()) unknown(`Auswahl ${id}`);
}

async function chooseMonth(page: Page, month: string): Promise<void> {
  // Lexware merkt sich die letzte Wahl. Beim individuellen Zeitraum gibt es den Kalender nicht.
  await choose(page, 'selectionModeQuick');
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
