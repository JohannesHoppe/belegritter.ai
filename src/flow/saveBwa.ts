import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { downloadBwa, type BwaPeriod } from '../lexware/bwa.ts';
import { putIntoInbox } from './inbox.ts';

export interface Bwa { label: string; file: string; /** Die Summen des Zeitraums, wie sie in der Datei stehen. */ sums: string[] }

const wanted = ['Summe der Betriebseinnahmen', 'Summe der Betriebsausgaben', 'Vorläufiges betriebliches Ergebnis'];

/** Legt die BWA in den Ordner `folder` und liest nach, ob sie den gewünschten Zeitraum zeigt. */
export async function saveBwa(page: Page, period: BwaPeriod, { folder, readFile: read }: { folder: string; readFile: (file: Uint8Array) => Promise<string> }): Promise<Bwa> {
  const part = join(tmpdir(), `belegritter-${randomUUID()}.pdf`);
  try {
    const download = await downloadBwa(page, period);
    await download.saveAs(part);
    const content = await readFile(part);
    const text = (await read(content)).replace(/[ \u00a0]+/g, ' ');
    if (!new RegExp(`BWA \\| ${period.label.replace('.', '\\.')}`).test(text)) throw new Error(`Lexware hat eine andere Auswertung geliefert als die für ${period.label}. Ich habe sie nicht abgelegt.`);
    const sums = wanted.flatMap((name) => { const value = new RegExp(`${name} (-?[\\d.]+,\\d{2} €)`).exec(text)?.[1]; return value ? [`${name}: ${value}`] : []; });
    return { label: period.label, file: await putIntoInbox(folder, download.suggestedFilename(), content), sums };
  } finally {
    await rm(part, { force: true });
  }
}
