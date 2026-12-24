/** Kontoumsätze auf der Kommandozeile: von Hand erfassen als Datei für den Import in Lexware, und ansehen, welcher Beleg zu welchem Umsatz gehört. Ändert nichts in Lexware. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { assignPayments, type Payable } from './core/assignPayment.ts';
import { parseBankCsv, parseBankLine, toBankCsv } from './core/bankFile.ts';
import type { Entry } from './core/books.ts';
import { euro, type Foreign } from './core/decide.ts';
import { readText } from './core/readText.ts';
import { PublicApi } from './lexware/publicApi.ts';
import { readEntries } from './lexware/readBooks.ts';
import { inEuro } from './rates/ecb.ts';
import { defaultDatabasePath } from './settings.ts';
import { TextStore } from './storage/textStore.ts';

const usage = `So geht es:
  npm run umsatz -- schreiben umsaetze.csv "05.11.2026; Turmfunk; Rechnung 0815; -39,90" "…"
      Schreibt eine Datei für Lexware: Finanzen → Konten → drei Punkte am Konto → Umsätze importieren.
  npm run umsatz -- zuordnen umsaetze.csv
      Zeigt, welcher Beleg zu welchem Umsatz gehört. Der API-Schlüssel steht in einer Datei, die BELEGRITTER_KEY_FILE nennt.`;

/** Offene Belege und dazu die ungeprüften in fremder Währung, deren Text schon gelesen ist. Ihr Eurobetrag steht erst mit der Zahlung fest. */
export async function payables(entries: Entry[], textOf: (id: string) => string | undefined, ownName: string, rate: (amount: Foreign, date: string) => Promise<number | undefined>): Promise<Payable[]> {
  const result: Payable[] = [];
  for (const entry of entries) {
    if ((entry.openCents ?? 0) > 0) result.push(entry);
    if (entry.status !== 'unchecked') continue;
    const text = textOf(entry.id);
    const read = text === undefined ? undefined : readText(text, ownName);
    const date = read?.date ?? entry.date;
    if (!read?.foreign || !date) continue;
    const euroCents = await rate(read.foreign, date);
    result.push({ ...entry, name: read.supplier ?? entry.name, date, ...(read.number ? { number: read.number } : {}), foreign: { ...read.foreign, ...(euroCents ? { euroCents } : {}) } });
  }
  return result;
}

if (import.meta.main) {
  const [command, file, ...lines] = process.argv.slice(2);
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  try {
    if (command === 'schreiben' && file && lines.length > 0) {
      const parsed = lines.map((l) => parseBankLine(l, today));
      // Lexware prüft beim Import nicht auf Doppelte. Eine vorhandene Datei könnte schon eingelesen sein.
      await writeFile(file, toBankCsv(parsed), { flag: 'wx', mode: 0o600 }).catch((error: NodeJS.ErrnoException) => { throw error.code === 'EEXIST' ? new Error(`${file} gibt es schon. Bitte einen neuen Namen nehmen, damit kein Umsatz doppelt in Lexware landet.`) : error; });
      console.log(`${file} enthält ${parsed.length} ${parsed.length === 1 ? 'Umsatz' : 'Umsätze'}, zusammen ${euro(parsed.reduce((s, l) => s + l.cents, 0))}.\nBeim Import ordnest du die Spalten so zu, wie sie heißen. Die Kopfzeile meldet Lexware als nicht importierten Umsatz, das ist in Ordnung.\nImportiere jede Datei nur einmal: Lexware erkennt Doppelte nicht und kann sie nur ausblenden.`);
    } else if (command === 'zuordnen' && file && lines.length === 0) {
      const keyFile = process.env.BELEGRITTER_KEY_FILE;
      if (!keyFile) throw new Error(usage);
      const parsed = parseBankCsv(await readFile(file, 'utf8'), today);
      const api = new PublicApi((await readFile(keyFile, 'utf8')).trim());
      const { companyName } = await api.get<{ companyName: string }>('/profile');
      const path = process.env.BELEGRITTER_DATENBANK ?? defaultDatabasePath();
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      const texts = new TextStore(path);
      const open = await payables(await readEntries(api), (id) => texts.ofVoucher(id), companyName, inEuro);
      texts.close();
      assignPayments(parsed, open).forEach((a, i) => {
        const l = parsed[i]!;
        console.log(`${l.date.split('-').reverse().join('.')}  ${l.name}  ${euro(l.cents)}\n  ${a.kind === 'vouchers' && a.sure ? 'Eindeutig' : a.kind === 'none' ? 'Offen' : 'Rückfrage'}: ${a.message}`);
      });
    } else throw new Error(usage);
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
