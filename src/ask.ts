/** Lesende Auskünfte auf der Kommandozeile. Ändert in Lexware nichts. */
import { readFile } from 'node:fs/promises';
import { countedInMonth, monthReport, openInvoices, reviewBooks } from './core/books.ts';
import { showDebtors, showFindings, showMonth } from './core/showBooks.ts';
import { PublicApi } from './lexware/publicApi.ts';
import { readContacts, readEntries, readTaxCents, type Reader } from './lexware/readBooks.ts';

const usage = `So geht es:
  npm run auskunft -- bestand            Ist mein Lexware in Ordnung?
  npm run auskunft -- offen              Wer schuldet mir Geld?
  npm run auskunft -- monat 2026-11 30   Wie lief der November? Rücklage mit 30 % Einkommensteuer (wahlweise)
Der API-Schlüssel steht in einer Datei, die BELEGRITTER_KEY_FILE nennt.`;

export async function answer(api: Reader, args: string[], today: string): Promise<string> {
  const [question, month = '', percent, ...rest] = args;
  if (rest.length > 0) throw new Error(usage);
  if (question === 'bestand' && args.length === 1) return showFindings(reviewBooks(await readEntries(api), await readContacts(api), today));
  if (question === 'offen' && args.length === 1) return showDebtors(openInvoices(await readEntries(api), today));
  if (question === 'monat' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && (percent === undefined || (/^\d{1,2}$/.test(percent)))) {
    const entries = await readEntries(api);
    const taxes = await readTaxCents(api, countedInMonth(entries, month));
    return showMonth(monthReport(entries, month, taxes, percent === undefined ? undefined : Number(percent)));
  }
  throw new Error(usage);
}

if (import.meta.main) {
  try {
    const keyFile = process.env.BELEGRITTER_KEY_FILE;
    if (!keyFile) throw new Error(usage);
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
    console.log(await answer(new PublicApi((await readFile(keyFile, 'utf8')).trim()), process.argv.slice(2), today));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
