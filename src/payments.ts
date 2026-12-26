/** Kontoumsätze auf der Kommandozeile: von Hand erfassen als Datei für den Import in Lexware, ansehen, welcher Beleg zu welchem Umsatz gehört, und beides in Lexware verknüpfen. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { openBrowser } from './browser.ts';
import { assignPayments, careful, markManual, type Assignment } from './core/assignPayment.ts';
import { parseBankCsv, parseBankLine, toBankCsv, type BankLine } from './core/bankFile.ts';
import { german, dayOf } from './core/day.ts';
import { euro } from './core/decide.ts';
import { isPaypalFile, parsePaypal } from './core/paypalFile.ts';
import { payables } from './flow/payables.ts';
import { resolveOpen } from './lexware/bookVoucher.ts';
import { PublicApi } from './lexware/publicApi.ts';
import { readEntries } from './lexware/readBooks.ts';
import { assignTransaction, checkAccount, enterCash, importTransactions, NotSignedIn, readTransactions, resolveMovements, restCents, type Assigned, type Transaction } from './lexware/transactions.ts';
import { inEuro } from './rates/ecb.ts';
import { parseSettings, storagePaths } from './settings.ts';
import { count, oneOrMany } from './core/words.ts';
import { holdLock } from './storage/lock.ts';
import { Logbook } from './storage/logbook.ts';
import { checkMayWrite } from './storage/permissionStore.ts';
import { TextStore } from './storage/textStore.ts';

const usage = `So geht es:
  npm run umsatz -- schreiben umsaetze.csv "05.11.2026; Turmfunk; Rechnung 0815; -39,90" "…"
      Schreibt eine Datei für Lexware: Finanzen → Konten → drei Punkte am Konto → Umsätze importieren.
  npm run umsatz -- zuordnen umsaetze.csv
      Zeigt, welcher Beleg zu welchem Umsatz gehört. Ohne Datei nehme ich die Umsätze, die schon in Lexware stehen. Ändert nichts.
  npm run umsatz -- importieren umsaetze.csv "Name des Kontos"
      Liest die Datei gleich in Lexware ein, in ein Konto ohne Bankanbindung. Was dort schon steht, hält mich auf.
      Statt der eigenen Datei geht auch der Bericht von PayPal als CSV. Seine Gebühren werden dabei eigene Umsätze.
  npm run umsatz -- kasse "05.11.2026; Turmfunk; Rechnung 0815; -39,90"
      Trägt die Barzahlung eines Belegs ins Kassenbuch ein. Mit einer Kategorie am Ende geht es ohne Beleg:
      "05.11.2026; Ich; Wechselgeld eingelegt; +100,00; Privateinlagen"
  npm run umsatz -- verknuepfen
      Verknüpft Eindeutiges im Lexware-Fenster. Du siehst zu; mit Strg+C oder dem Schließen des Fensters hältst du mich an.
Der API-Schlüssel steht in einer Datei, die BELEGRITTER_KEY_FILE nennt. Für das Fenster gelten --testkonto und --unsichtbar.`;

/** Ein Umsatz wie auf der Bank, wahlweise mit einer Kategorie dahinter. */
export function parseCashLine(text: string, today: string): { line: BankLine; category?: string } {
  const parts = text.split(';');
  const category = parts.length === 5 ? parts.pop()!.trim() : undefined;
  if (category === '') throw new Error('Nach dem letzten Strichpunkt fehlt die Kategorie.');
  return { line: parseBankLine(parts.join(';'), today), ...(category ? { category } : {}) };
}

/** Verknüpft, was eindeutig ist, einen Umsatz nach dem anderen. Sind zwei hintereinander unklar, hakt Lexware selbst, dann ist Schluss. */
export async function linkClear(transactions: Transaction[], assignments: Assignment[], link: (transaction: Transaction, ids: string[], reason: string) => Promise<Assigned>, show: (text: string) => void): Promise<void> {
  let unclear = 0;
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
    unclear = result.outcome === 'unclear' ? unclear + 1 : 0;
    if (unclear > 1) return show('Ich höre hier auf. Bitte sieh in Lexware nach; beim nächsten Start prüfe ich es selbst noch einmal.');
  }
}

const heading = (l: BankLine) => `${german(l.date)}  ${l.name}  ${euro(l.cents)}`;
const describe = (l: BankLine, a: Assignment) => `${heading(l)}\n  ${a.kind === 'vouchers' && a.sure ? 'Eindeutig' : a.kind === 'none' ? 'Offen' : 'Rückfrage'}: ${a.message}`;

/** Eine Datei, die `schreiben` angelegt hat, oder der Bericht von PayPal. */
async function readBankFile(file: string, today: string): Promise<BankLine[]> {
  const text = await readFile(file, 'utf8');
  if (!isPaypalFile(text)) return parseBankCsv(text, today);
  const { lines, otherCurrency } = parsePaypal(text);
  console.log(`Aus dem Bericht von PayPal werden ${count(lines.length, 'Umsatz', 'Umsätze')}.${otherCurrency > 0 ? ` ${oneOrMany(otherCurrency, 'Eine Zahlung', 'Zahlungen')} in fremder Währung ohne Umrechnung lasse ich weg.` : ''}`);
  return lines;
}

if (import.meta.main) {
  const options = process.argv.slice(2).filter((a) => a.startsWith('--'));
  const [command, file, ...lines] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const today = dayOf();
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
      const { companyName, organizationId } = await api.get<{ companyName: string; organizationId: string }>('/profile');
      const { database: path, logbook: logPath } = storagePaths(settings.trial);
      for (const p of [path, logPath]) await mkdir(dirname(p), { recursive: true, mode: 0o700 });
      const open = async () => {
        const texts = new TextStore(path);
        try {
          const entries = await readEntries(api);
          return { entries: await payables(entries, (id) => texts.ofVoucher(id), companyName, inEuro), unchecked: entries.filter((e) => e.status === 'unchecked') };
        } finally { texts.close(); }
      };
      if (command === 'zuordnen' && file) {
        const parsed = await readBankFile(file, today);
        const { entries, unchecked } = await open();
        assignPayments(parsed, entries, unchecked).forEach((a, i) => console.log(describe(parsed[i]!, a)));
      } else {
        const write = command !== 'zuordnen';
        if (write) checkMayWrite(path, organizationId);
        // Auch wer nur liest, arbeitet im selben Lexware-Fenster und nähme es der Anwendung weg.
        const lock = holdLock(path);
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
            tell(await importTransactions(page, logbook, { account: lines[0]!, lines: await readBankFile(file!, today), trigger }));
            break browserWork;
          }
          if (command === 'kasse') {
            const { line, category } = parseCashLine(file!, today);
            const known = category ? undefined : await open();
            const found = known && assignPayments([line], known.entries, known.unchecked)[0]!;
            if (found) console.log(describe(line, found));
            if (found && (found.kind !== 'vouchers' || !found.sure || found.ids.length !== 1)) throw new Error('Nicht eingetragen: Ein eindeutiger Beleg fehlt. Ohne Beleg brauche ich am Ende eine Kategorie.');
            tell(await enterCash(page, api, logbook, { date: line.date, cents: line.cents, trigger, for: found?.kind === 'vouchers' ? { voucherId: found.ids[0]!, reason: found.message } : { category: category!, note: line.purpose } }));
            break browserWork;
          }
          const all = await readTransactions(page);
          const transactions = all.filter((t) => t.state !== 'assigned');
          console.log(`${all.length} Umsätze in Lexware, ${transactions.length} ohne Zuordnung.`);
          const { entries, unchecked } = await open(), released = logbook.released();
          // Bei einem Teil zählt nur, was noch offen ist.
          const assignments = markManual(assignPayments(transactions.map((t) => ({ ...t, cents: restCents(t) })), entries, unchecked), entries).map((a, i) => careful(a, released.has(transactions[i]!.id)));
          if (write) await linkClear(transactions, assignments, (transaction, voucherIds, reason) => assignTransaction(page, api, logbook, { transaction, voucherIds, reason, trigger: { kind: 'match' } }), console.log);
          else assignments.forEach((a, i) => console.log(describe(transactions[i]!, a)));
        } finally {
          await browser.close();
          logbook.close();
          lock.close();
        }
      }
    } else throw new Error(usage);
  } catch (error) {
    console.error((error as Error).message);
    if (error instanceof NotSignedIn) console.error('Das Fenster dafür öffnet „npm run login“, fürs Testkonto „npm run login:testkonto“.');
    process.exitCode = 1;
  }
}
