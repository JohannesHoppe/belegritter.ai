import { german } from './day.ts';
import { euro } from './decide.ts';
import { plain } from './rules.ts';

/** Ein Eintrag der Belegliste. Beträge sind immer positiv, auch bei Gutschriften; die Richtung ergibt sich aus der Art. */
export interface Entry {
  id: string;
  type: string;
  status: string;
  name: string;
  number?: string;
  /** JJJJ-MM-TT */
  date?: string;
  created: string;
  due?: string;
  grossCents: number;
  /** Fehlt bei Entwürfen und ungeprüften Belegen. */
  openCents?: number;
}
export interface Contact { id: string; name: string; vatId?: string }

const sales = ['invoice', 'downpaymentinvoice', 'salesinvoice'];
const salesCredits = ['creditnote', 'salescreditnote'];
const purchases = ['purchaseinvoice'];
const purchaseCredits = ['purchasecreditnote'];
export const isIncome = (type: string) => [...sales, ...salesCredits].includes(type);
export const isExpense = (type: string) => [...purchases, ...purchaseCredits].includes(type);
/** Gutschriften zählen mit umgekehrtem Vorzeichen. */
export const isCredit = (type: string) => [...salesCredits, ...purchaseCredits].includes(type);
const unpaid = ['open', 'overdue'];

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function repeated<T>(items: T[], key: (item: T) => string | undefined): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (k) groups.set(k, [...(groups.get(k) ?? []), item]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

export interface Finding { kind: 'contacts' | 'duplicate' | 'draft' | 'unchecked' | 'old'; ids: string[]; message: string }

const oldDraftDays = 30;
const oldOpenDays = 90;

/** „Muster GmbH“ und „Muster“ sind vermutlich dieselbe Firma. */
export function companyKey(name: string): string {
  const words = plain(name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return words.replace(/(?: (?:gmbh|mbh|co|kg|ag|ug|haftungsbeschränkt|ohg|gbr|e k|ek|e v|ev|se|inc|ltd))+$/, '');
}

/** Sucht, was im Bestand aufzuräumen ist. Ob es wirklich ein Fehler ist, entscheidet der Nutzer. */
export function reviewBooks(entries: Entry[], contacts: Contact[], today: string): Finding[] {
  const findings: Finding[] = [];
  const add = (kind: Finding['kind'], items: { id: string }[], message: string) => { findings.push({ kind, ids: items.map((i) => i.id), message }); };

  const reported = new Set<string>();
  for (const [group, why] of [
    ...repeated(contacts, (c) => c.vatId?.replace(/\s/g, '').toUpperCase()).map((g) => [g, 'gleiche Umsatzsteuer-ID'] as const),
    ...repeated(contacts, (c) => companyKey(c.name)).map((g) => [g, 'gleicher Name'] as const),
  ]) {
    const key = group.map((c) => c.id).sort().join();
    if (reported.has(key)) continue;
    reported.add(key);
    add('contacts', group, `Vermutlich doppelter Kontakt (${why}): ${group.map((c) => `„${c.name}“`).join(', ')}.`);
  }

  // Eigene Rechnungsnummern vergibt Lexware selbst, doppelt erfasst werden Eingangsbelege.
  const received = entries.filter((e) => [...purchases, ...purchaseCredits].includes(e.type) && e.status !== 'voided');
  // Unter einem Sammelkontakt liegen Belege verschiedener Firmen. Gleiche Nummer allein sagt dort nichts, Tag und Betrag müssen auch stimmen.
  const extra = (e: Entry) => (/^sammel(?:lieferant|kunde)/i.test(e.name) ? [e.date, e.grossCents] : []);
  for (const group of repeated(received, (e) => (e.number && e.name ? [e.type, plain(e.name), plain(e.number).replaceAll(' ', ''), ...extra(e)].join('|') : undefined))) {
    add('duplicate', group, `${group.length}-mal erfasst: ${group[0]!.number} von ${group[0]!.name}.`);
  }

  for (const e of entries.filter((x) => x.status === 'draft' && days(x.created, today) > oldDraftDays)) {
    add('draft', [e], `Entwurf seit ${days(e.created, today)} Tagen: ${euro(e.grossCents)} für ${e.name || 'unbekannt'}.`);
  }
  const unchecked = entries.filter((e) => e.status === 'unchecked');
  if (unchecked.length > 0) add('unchecked', unchecked, `${count(unchecked.length, 'Beleg ist', 'Belege sind')} noch nicht geprüft, der älteste vom ${german(unchecked.map((e) => e.date ?? e.created).sort()[0]!)}.`);

  for (const e of entries.filter((x) => unpaid.includes(x.status) && x.due && days(x.due, today) > oldOpenDays)) {
    add('old', [e], `Seit ${days(e.due!, today)} Tagen fällig und noch offen: ${e.number ?? 'ohne Nummer'}, ${e.name}, ${euro(e.openCents ?? e.grossCents)}.`);
  }
  return findings;
}

export interface Debtor { name: string; openCents: number; invoices: { entry: Entry; openCents: number; daysOverdue: number }[] }

/** Wer schuldet Geld? Wer am längsten überfällig ist, steht oben. Lastschriften und Überweisungen, die schon laufen, zählen nicht. */
export function openInvoices(entries: Entry[], today: string): Debtor[] {
  const debtors = new Map<string, Debtor>();
  for (const entry of entries.filter((e) => sales.includes(e.type) && unpaid.includes(e.status))) {
    const debtor = debtors.get(plain(entry.name)) ?? { name: entry.name, openCents: 0, invoices: [] };
    const openCents = entry.openCents ?? entry.grossCents;
    debtor.openCents += openCents;
    debtor.invoices.push({ entry, openCents, daysOverdue: entry.due ? Math.max(0, days(entry.due, today)) : 0 });
    debtors.set(plain(entry.name), debtor);
  }
  const longest = (d: Debtor) => Math.max(...d.invoices.map((i) => i.daysOverdue));
  for (const d of debtors.values()) d.invoices.sort((a, b) => b.daysOverdue - a.daysOverdue);
  return [...debtors.values()].sort((a, b) => longest(b) - longest(a) || b.openCents - a.openCents);
}

export interface Totals { count: number; grossCents: number; taxCents: number }
export interface MonthReport { month: string; income: Totals; expenses: Totals; vatCents: number; profitCents: number; reserveCents?: number; ignored: { unchecked: number; draft: number; voided: number } }

/** Die Belege eines Monats, die in den Überblick eingehen. Nur für sie muss die Steuer einzeln geladen werden. */
export const countedInMonth = (entries: Entry[], month: string) => entries.filter((e) =>
  e.date?.startsWith(month) && (isIncome(e.type) || isExpense(e.type)) && !['draft', 'unchecked', 'voided'].includes(e.status));

/** Überblick nach Belegdatum. `incomeTaxPercent` wählt der Nutzer, weil der Satz von seinen Verhältnissen abhängt. */
export function monthReport(entries: Entry[], month: string, taxCents: Map<string, number>, incomeTaxPercent?: number): MonthReport {
  const counted = countedInMonth(entries, month);
  const total = (plus: string[], minus: string[]): Totals => {
    const signed = counted.flatMap((e) => (plus.includes(e.type) ? [{ e, sign: 1 }] : minus.includes(e.type) ? [{ e, sign: -1 }] : []));
    const tax = (e: Entry) => taxCents.get(e.id) ?? (() => { throw new Error(`Für ${e.number ?? 'einen Beleg ohne Nummer'} fehlt die Steuer.`); })();
    return { count: signed.length, grossCents: sum(signed.map(({ e, sign }) => sign * e.grossCents)), taxCents: sum(signed.map(({ e, sign }) => sign * tax(e))) };
  };
  const income = total(sales, salesCredits);
  const expenses = total(purchases, purchaseCredits);
  const vatCents = income.taxCents - expenses.taxCents;
  const profitCents = income.grossCents - expenses.grossCents - vatCents;
  const ignored = (status: string) => entries.filter((e) => e.date?.startsWith(month) && e.status === status).length;
  return {
    month, income, expenses, vatCents, profitCents,
    ...(incomeTaxPercent !== undefined ? { reserveCents: Math.max(0, vatCents) + Math.max(0, Math.round((profitCents * incomeTaxPercent) / 100)) } : {}),
    ignored: { unchecked: ignored('unchecked'), draft: ignored('draft'), voided: ignored('voided') },
  };
}

/** Stände eines gebuchten Belegs, bezahlt oder nicht. */
export const settledStates = ['open', 'overdue', 'paid', 'paidoff', 'transferred', 'sepadebit'];
/** Unter diesem Namen führt Lexware Belege ohne festen Kontakt. */
export const collectiveContact = /^sammellieferant$/i;
