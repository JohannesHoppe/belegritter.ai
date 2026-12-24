/** Kontoumsätze auf der Kommandozeile: von Hand erfassen als Datei für den Import in Lexware, ansehen, welcher Beleg zu welchem Umsatz gehört, und beides in Lexware verknüpfen. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { openBrowser } from './browser.ts';
import { assignPayments, type Assignment, type Payable } from './core/assignPayment.ts';
import { parseBankCsv, parseBankLine, toBankCsv, type BankLine } from './core/bankFile.ts';
import type { Entry } from './core/books.ts';
import { euro, type Foreign } from './core/decide.ts';
import { readText } from './core/readText.ts';
import { resolveOpen } from './lexware/bookVoucher.ts';
import { PublicApi } from './lexware/publicApi.ts';
import { readEntries } from './lexware/readBooks.ts';
import { assignTransaction, checkAccount, enterCash, importTransactions, readTransactions, resolveMovements, type Assigned, type Transaction } from './lexware/transactions.ts';
import { inEuro } from './rates/ecb.ts';
import { checkMayWrite } from './receipts.ts';
import { defaultDatabasePath, defaultLogbookPath, parseSettings } from './settings.ts';
import { Logbook } from './storage/logbook.ts';
import { TextStore } from './storage/textStore.ts';

const usage = `So geht es:
  npm run umsatz -- schreiben umsaetze.csv "05.11.2026; Turmfunk; Rechnung 0815; -39,90" "…"
      Schreibt eine Datei für Lexware: Finanzen → Konten → drei Punkte am Konto → Umsätze importieren.
  npm run umsatz -- zuordnen umsaetze.csv
      Zeigt, welcher Beleg zu welchem Umsatz gehört. Ohne Datei nehme ich die Umsätze, die schon in Lexware stehen. Ändert nichts.
  npm run umsatz -- importieren umsaetze.csv "Name des Kontos"
      Liest die Datei gleich in Lexware ein, in ein Konto ohne Bankanbindung. Was dort schon steht, hält mich auf.
  npm run umsatz -- kasse "05.11.2026; Turmfunk; Rechnung 0815; -39,90"
      Trägt die Barzahlung eines Belegs ins Kassenbuch ein. Mit einer Kategorie am Ende geht es ohne Beleg:
      "05.11.2026; Ich; Wechselgeld eingelegt; +100,00; Privateinlagen"
  npm run umsatz -- verknuepfen
      Verknüpft Eindeutiges im Lexware-Fenster. Du siehst zu; mit Strg+C oder dem Schließen des Fensters hältst du mich an.
Der API-Schlüssel steht in einer Datei, die BELEGRITTER_KEY_FILE nennt. Für das Fenster gelten --testkonto und --unsichtbar.`;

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

/** Ein Umsatz wie auf der Bank, wahlweise mit einer Kategorie dahinter. */
export function parseCashLine(text: string, today: string): { line: BankLine; category?: string } {
  const parts = text.split(';');
  const category = parts.length === 5 ? parts.pop()!.trim() : undefined;
  if (category === '') throw new Error('Nach dem letzten Strichpunkt fehlt die Kategorie.');
  return { line: parseBankLine(parts.join(';'), today), ...(category ? { category } : {}) };
}

/** Verknüpft, was eindeutig ist, einen Umsatz nach dem anderen. Bei unklarem Ergebnis ist sofort Schluss. */
export async function linkClear(transactions: Transaction[], assignments: Assignment[], link: (transaction: Transaction, ids: string[], reason: string) => Promise<Assigned>, show: (text: string) => void): Promise<void> {
  for (const [i, a] of assignments.entries()) {
    const transaction = transactions[i]!;
    if (a.kind !== 'vouchers' || !a.sure) {
      show(describe(transaction, a));
      continue;
    }
    let result: Assigned;
    try {
      result = await link(transaction, a.ids, a.message);
    } catch (error) {
      show(`${heading(transaction)}\n  ${(error as Error).message}`);
      continue;
    }
    show(`${heading(transaction)}\n  ${result.outcome === 'done' ? `Verknüpft und nachgesehen: ${a.message}` : `${result.outcome === 'failed' ? 'Nicht verknüpft' : 'Unklar, ob verknüpft'}: ${result.detail}`}`);
    if (result.outcome === 'unclear') return show('Ich höre hier auf. Bitte sieh in Lexware nach; beim nächsten Start prüfe ich es selbst noch einmal.');
  }
}

const heading = (l: BankLine) => `${l.date.split('-').reverse().join('.')}  ${l.name}  ${euro(l.cents)}`;
const describe = (l: BankLine, a: Assignment) => `${heading(l)}\n  ${a.kind === 'vouchers' && a.sure ? 'Eindeutig' : a.kind === 'none' ? 'Offen' : 'Rückfrage'}: ${a.message}`;

if (import.meta.main) {
  const options = process.argv.slice(2).filter((a) => a.startsWith('--'));
  const [command, file, ...lines] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  try {
    if (command === 'schreiben' && file && lines.length > 0) {
      const parsed = lines.map((l) => parseBankLine(l, today));
      // Lexware prüft beim Import nicht auf Doppelte. Eine vorhandene Datei könnte schon eingelesen sein.
      await writeFile(file, toBankCsv(parsed), { flag: 'wx', mode: 0o600 }).catch((error: NodeJS.ErrnoException) => { throw error.code === 'EEXIST' ? new Error(`${file} gibt es schon. Bitte einen neuen Namen nehmen, damit kein Umsatz doppelt in Lexware landet.`) : error; });
      console.log(`${file} enthält ${parsed.length} ${parsed.length === 1 ? 'Umsatz' : 'Umsätze'}, zusammen ${euro(parsed.reduce((s, l) => s + l.cents, 0))}.\nBeim Import ordnest du die Spalten so zu, wie sie heißen. Die Kopfzeile meldet Lexware als nicht importierten Umsatz, das ist in Ordnung.\nImportiere jede Datei nur einmal: Lexware erkennt Doppelte nicht und kann sie nur ausblenden.`);
    } else if ((command === 'zuordnen' && lines.length === 0) || (command === 'verknuepfen' && !file) || (command === 'importieren' && file && lines.length === 1) || (command === 'kasse' && file && lines.length === 0)) {
      const settings = parseSettings(options);
      const keyFile = process.env.BELEGRITTER_KEY_FILE;
      if (!keyFile) throw new Error(usage);
      const api = new PublicApi((await readFile(keyFile, 'utf8')).trim());
      const { companyName } = await api.get<{ companyName: string }>('/profile');
      const path = process.env.BELEGRITTER_DATENBANK ?? defaultDatabasePath();
      const logPath = process.env.BELEGRITTER_LOGBUCH ?? defaultLogbookPath();
      for (const p of [path, logPath]) await mkdir(dirname(p), { recursive: true, mode: 0o700 });
      const open = async () => {
        const texts = new TextStore(path);
        try { return await payables(await readEntries(api), (id) => texts.ofVoucher(id), companyName, inEuro); } finally { texts.close(); }
      };
      if (command === 'zuordnen' && file) {
        const parsed = parseBankCsv(await readFile(file, 'utf8'), today);
        assignPayments(parsed, await open()).forEach((a, i) => console.log(describe(parsed[i]!, a)));
      } else {
        const write = command !== 'zuordnen';
        if (write) checkMayWrite(companyName);
        const logbook = new Logbook(logPath);
        const browser = await openBrowser(settings);
        browserWork: try {
          if (write) for (const { entry, outcome } of await resolveOpen(api, logbook)) console.log(`Logbucheintrag ${entry} nachgeprüft: ${outcome === 'done' ? 'erledigt' : outcome === 'failed' ? 'nicht ausgeführt' : 'weiter unklar, bitte in Lexware ansehen'}.`);
          const page = browser.context.pages()[0] ?? await browser.context.newPage();
          await checkAccount(page, companyName);
          if (write) for (const { entry, outcome } of await resolveMovements(page, logbook)) console.log(`Logbucheintrag ${entry} nachgeprüft: ${outcome === 'done' ? 'erledigt' : outcome === 'failed' ? 'nicht ausgeführt' : 'weiter unklar, bitte in Lexware ansehen'}.`);
          const tell = ({ outcome, detail }: Assigned) => console.log(outcome === 'done' ? 'Eingetragen und nachgesehen.' : `${outcome === 'failed' ? 'Nicht eingetragen' : 'Unklar, ob eingetragen'}: ${detail}`);
          const trigger = { kind: 'user', device: 'desktop' } as const;
          if (command === 'importieren') {
            tell(await importTransactions(page, logbook, { account: lines[0]!, lines: parseBankCsv(await readFile(file!, 'utf8'), today), trigger }));
            break browserWork;
          }
          if (command === 'kasse') {
            const { line, category } = parseCashLine(file!, today);
            const found = category ? undefined : assignPayments([line], await open())[0]!;
            if (found) console.log(describe(line, found));
            if (found && (found.kind !== 'vouchers' || !found.sure || found.ids.length !== 1)) throw new Error('Nicht eingetragen: Ein eindeutiger Beleg fehlt. Ohne Beleg brauche ich am Ende eine Kategorie.');
            tell(await enterCash(page, api, logbook, { date: line.date, cents: line.cents, trigger, for: found?.kind === 'vouchers' ? { voucherId: found.ids[0]!, reason: found.message } : { category: category!, note: line.purpose } }));
            break browserWork;
          }
          const all = await readTransactions(page);
          const transactions = all.filter((t) => t.state === 'open');
          const suggested = all.filter((t) => t.state === 'suggested').length;
          console.log(`${all.length} Umsätze in Lexware, ${transactions.length} ohne Zuordnung${suggested > 0 ? `, ${suggested} mit einem Vorschlag von Lexware, den du dort selbst annimmst oder ablehnst` : ''}.`);
          const assignments = assignPayments(transactions, await open());
          if (write) await linkClear(transactions, assignments, (transaction, voucherIds, reason) => assignTransaction(page, api, logbook, { transaction, voucherIds, reason, trigger: { kind: 'user', device: 'desktop' } }), console.log);
          else assignments.forEach((a, i) => console.log(describe(transactions[i]!, a)));
        } finally {
          await browser.close();
          logbook.close();
        }
      }
    } else throw new Error(usage);
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
