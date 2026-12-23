/** Lädt die erfundenen Belege in das Testkonto. Schreibt nur, wenn das Konto dem Übungsbetrieb gehört und leer ist. */
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { createReceipts } from './erzeugen.ts';
import { openTestAccount } from './testkonto.ts';

const api = await openTestAccount();
const existing = await api.get<{ totalElements: number }>('/voucherlist?voucherType=any&voucherStatus=any&size=1');
if (existing.totalElements > 0) throw new Error(`Das Testkonto enthält schon ${existing.totalElements} Belege. Nichts hochgeladen.`);

for (const path of await createReceipts()) {
  const { voucherId } = await api.upload(new Uint8Array(await readFile(path)), basename(path), 'application/pdf');
  console.log(basename(path), voucherId);
}
