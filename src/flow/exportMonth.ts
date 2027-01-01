import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { monthLabel } from '../core/period.ts';
import { zipNames } from '../documents/zip.ts';
import { exportForAdvisor, NothingToExport } from '../lexware/advisorExport.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import { putIntoInbox } from './inbox.ts';
import { explain } from '../core/words.ts';

export interface AdvisorExport { month: string; /** Meist eine. Viele Belege verteilt Lexware auf mehrere. */ files: string[]; /** Belege in allen Dateien zusammen. */ count: number; /** So viele gebuchte Belege führt Lexware in diesem Monat. */ expected: number }

/** Holt die Dateien für die Steuerkanzlei in den Ordner `folder` und zählt nach, ob alle Belege darin sind. */
export async function exportMonth(page: Page, logbook: Logbook, { month, expected, folder, trigger, ...how }: { month: string; expected: number; folder: string; trigger: Trigger; mayContinue?: () => void; waitMs?: number; pauseMs?: number; settleMs?: number }): Promise<AdvisorExport> {
  let entry: number | undefined;
  const part = join(tmpdir(), `belegritter-${randomUUID()}.zip`);
  try {
    const downloads = await exportForAdvisor(page, month, { ...how, start: () => { entry = logbook.intend({ month, subject: `${monthLabel(month)} für die Steuerkanzlei`, trigger, reason: 'Datei zum Herunterladen, übertragen wurde nichts.' }); } });
    let count = 0;
    const files: string[] = [];
    for (const download of downloads) {
      await download.saveAs(part);
      const content = await readFile(part);
      count += zipNames(content).filter((n) => n.endsWith('.xml') && n !== 'document.xml').length;
      files.push(await putIntoInbox(folder, download.suggestedFilename(), content));
    }
    logbook.conclude(entry!, 'done', count === expected ? '' : `${count} statt ${expected} Belege in der Datei.`);
    return { month, files, count, expected };
  } catch (error) {
    if (entry !== undefined) logbook.conclude(entry, error instanceof NothingToExport ? 'failed' : 'unclear', explain(error));
    throw error;
  } finally {
    await rm(part, { force: true });
  }
}
