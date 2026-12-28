import { isExpense, type Entry } from '../core/books.ts';
import { readText } from '../core/readText.ts';
import { containsName, similarCompany, type Rule } from '../core/rules.ts';
import { planTransfer, type TransferPlan } from '../core/transfer.ts';
import { preparedBefore } from '../lexware/prepareTransfer.ts';
import { readReceipt, type Flow, type Voucher } from './processReceipts.ts';

/** Ein offener Beleg und was mit ihm zu tun ist. */
export interface TransferRow { voucherId: string; supplier: string; number?: string; grossCents: number; openCents: number; /** `JJJJ-MM-TT` */ due?: string; plan: TransferPlan }

/** Mehr Belege liest er nicht auf einmal, sonst wartet der Nutzer zu lange. Die am frühesten fälligen kommen zuerst. */
export const transfersAtOnce = 25;
/** So viele bezahlte Belege je Lieferant liest er nach, um das Konto zu vergleichen. */
const lookBack = 2;

/** Geht die offenen Ausgaben durch: Welche sind zu überweisen, und steht dafür alles fest? Ändert nichts. */
export async function planTransfers(flow: Omit<Flow, 'questions'>, entries: Entry[], { ownName, name, taxNumber, mayContinue = () => {} }: { ownName: string; name?: string | undefined; taxNumber?: string | undefined; mayContinue?: () => void }): Promise<{ rows: TransferRow[]; left: number }> {
  const { api, texts, logbook } = flow;
  const rules = flow.rules.list().map((r) => r.rule);
  const open = entries.filter((e) => isExpense(e.type) && ['open', 'overdue'].includes(e.status) && (e.openCents ?? 0) > 0 && (!name || containsName(e.name, name)))
    .sort((a, b) => (a.due ?? a.date ?? '').localeCompare(b.due ?? b.date ?? ''));
  const earlier = preparedBefore(logbook);
  // Wohin das Geld schon einmal ging, zeigen nur bezahlte Belege. Eine zweite falsche Rechnung bestätigt die erste nicht.
  const paid = entries.filter((e) => isExpense(e.type) && e.openCents === 0);
  const categories = rules.some((r) => r.type === 'transfer' && r.when.words) ? new Map((await api.get<{ id: string; name: string }[]>('/posting-categories')).map((c) => [c.id, c.name])) : undefined;

  /** Die Konten auf bezahlten Belegen dieses Lieferanten. Hat Belegritter noch keinen davon gelesen, holt er die neuesten nach, denn sonst fiele ein ausgetauschtes Konto gerade am Anfang nicht auf. */
  const accountsOf = async (supplier: string): Promise<string[]> => {
    const earlier = paid.filter((e) => similarCompany(e.name, supplier)), read = (e: Entry) => { const text = texts.ofVoucher(e.id); return text === undefined ? [] : readText(text, ownName).ibans; };
    const known = earlier.flatMap(read);
    if (known.length > 0) return [...new Set(known)];
    for (const e of earlier.filter(({ id }) => texts.ofVoucher(id) === undefined).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, lookBack)) {
      mayContinue();
      await readReceipt(flow, e, (await api.get<Voucher>(`/vouchers/${e.id}`)).files, ownName);
      const found = read(e);
      if (found.length > 0) return [...new Set(found)];
    }
    return [];
  };

  const rows: TransferRow[] = [];
  for (const entry of open.slice(0, transfersAtOnce)) {
    mayContinue();
    const before = earlier.get(entry.id);
    const shown = { voucherId: entry.id, supplier: entry.name, ...(entry.number ? { number: entry.number } : {}), grossCents: entry.grossCents, openCents: entry.openCents!, ...(entry.due ? { due: entry.due } : {}) };
    if (before) { rows.push({ ...shown, plan: { action: 'none', why: before } }); continue; }
    const voucher = await api.get<Voucher>(`/vouchers/${entry.id}`);
    const { receipt } = await readReceipt(flow, entry, voucher.files, ownName);
    const supplier = receipt.supplier ?? entry.name;
    rows.push({ ...shown, supplier, plan: planTransfer({
      // Gebucht ist gebucht: Nummer, Tag und Betrag hat der Nutzer in Lexware vielleicht schon berichtigt.
      receipt: { ...receipt, supplier, grossCents: receipt.kind === 'creditNote' ? -entry.grossCents : entry.grossCents, ...(entry.number ? { number: entry.number } : {}), ...(entry.date ? { date: entry.date } : {}) },
      text: texts.ofVoucher(entry.id) ?? '', categories: categories ? voucher.voucherItems.map((i) => categories.get(i.categoryId) ?? '') : [], openCents: entry.openCents!, rules, ...(taxNumber ? { taxNumber } : {}),
      knownIbans: await accountsOf(supplier),
    }) });
  }
  return { rows, left: Math.max(0, open.length - transfersAtOnce) };
}

/** Wofür der Nutzer eine Regel mit „immer“ hat und nichts unklar ist: Das bereitet Belegritter ohne weitere Frage vor. */
export const byRule = (rows: TransferRow[], rules: Rule[]): TransferRow[] => (rules.some((r) => r.type === 'transfer') ? rows.filter((r) => r.plan.action === 'prepare' && r.plan.byRule) : []);
