import type { Payable } from '../core/assignPayment.ts';
import type { Entry } from '../core/books.ts';
import type { Foreign } from '../core/decide.ts';
import type { TextStore } from '../storage/textStore.ts';
import { readText } from '../core/readText.ts';

/** Offene Belege und dazu die ungeprüften in fremder Währung, deren Text schon gelesen ist. Ihr Eurobetrag steht erst mit der Zahlung fest. */
export async function payables(entries: Entry[], texts: Pick<TextStore, 'reading' | 'ofVoucher'>, ownName: string, rate: (amount: Foreign, date: string) => Promise<number | undefined>): Promise<Payable[]> {
  const result: Payable[] = [];
  for (const entry of entries) {
    if ((entry.openCents ?? 0) > 0) result.push(entry);
    if (entry.status !== 'unchecked') continue;
    // Hat ihn ein Modell abgelesen, gelten seine Angaben.
    const text = texts.ofVoucher(entry.id), read = texts.reading(entry.id) ?? (text === undefined ? undefined : readText(text, ownName));
    const date = read?.date ?? entry.date;
    if (!read?.foreign || !date) continue;
    const euroCents = await rate(read.foreign, date);
    result.push({ ...entry, name: read.supplier ?? entry.name, date, ...(read.number ? { number: read.number } : {}), foreign: { ...read.foreign, ...(euroCents ? { euroCents } : {}) } });
  }
  return result;
}
