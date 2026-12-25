import type { Download, Page } from 'playwright-core';
import { monthLabel, type Period } from '../core/period.ts';
import { openLexware, unknown } from './transactions.ts';

/** Ein Zeitraum, den die BWA in Lexware kennt, mit seinem Namen dort und dem Knopf im Kalender. */
export interface BwaPeriod { label: string; year: number; pick: string }

const monthButtons = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** Lexware kennt einzelne Monate und Quartale. Daneben steht immer das Jahr bis dahin, deshalb beantwortet der letzte Monat auch die Frage nach allem seit Januar. */
export function bwaPeriod({ from, to }: Period): BwaPeriod | undefined {
  const [year, first] = from.split('-').map(Number) as [number, number], [lastYear, last] = to.split('-').map(Number) as [number, number];
  if (year !== lastYear) return undefined;
  if (last - first === 2 && last % 3 === 0) return { label: `${last / 3}. Quartal ${year}`, year, pick: `Q${last / 3}` };
  return first === last || first === 1 ? { label: monthLabel(to), year, pick: monthButtons[last - 1]! } : undefined;
}

/** Lässt Lexware die Basis-BWA als PDF erstellen. Ändert nichts. */
export async function downloadBwa(page: Page, { label, year, pick }: BwaPeriod): Promise<Download> {
  if (year < 2022) throw new Error('Die BWA gibt es in Lexware erst ab 2022.');
  await openLexware(page, '/businessreporting/bwa');
  const period = page.getByPlaceholder('Zeitraum wählen');
  const setUp = page.getByText('Betriebswirtschaftliche Auswertung (BWA) einrichten');
  await period.or(setUp).first().waitFor({ timeout: 20_000 }).catch(() => unknown('Zeitraum der BWA'));
  if (await setUp.isVisible()) throw new Error('Lexware möchte vor der ersten BWA noch Angaben zu deinem Betrieb. Richte sie dort bitte einmal selbst ein, unter Auswertungen, BWA.');
  await period.click({ timeout: 10_000 });
  const calendar = page.getByRole('presentation').filter({ has: page.getByRole('button', { name: 'Vorheriges Jahr' }) });
  for (let i = 0; ; i++) {
    const shown = Number(/20\d\d/.exec(await calendar.innerText({ timeout: 10_000 }))?.[0]);
    if (shown === year) break;
    if (!shown || i === 15) unknown('Jahr im Kalender');
    await calendar.getByRole('button', { name: shown > year ? 'Vorheriges Jahr' : 'Nächstes Jahr' }).click({ timeout: 5000 });
  }
  await calendar.getByRole('button', { name: pick, exact: true }).click({ timeout: 5000 });
  for (let i = 0; await period.inputValue() !== label; i++) {
    if (i === 50) unknown('gewählter Zeitraum');
    await page.waitForTimeout(100);
  }
  // Der Kalender bleibt nach der Wahl offen und verdeckt den Knopf.
  if (await calendar.count() > 0) await page.keyboard.press('Escape');
  await calendar.waitFor({ state: 'detached', timeout: 5000 });
  // Lexware öffnet das PDF in einem neuen Tab. Chrome soll es stattdessen speichern.
  await page.evaluate(() => {
    const open = window.open;
    window.open = (url) => {
      window.open = open;
      const link = Object.assign(document.createElement('a'), { href: String(url), download: '' });
      link.click();
      return null;
    };
  });
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByRole('button', { name: 'PDF herunterladen' }).click({ timeout: 10_000 })]);
  return download;
}
