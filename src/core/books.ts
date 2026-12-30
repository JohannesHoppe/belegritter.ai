import { isTripDeposit } from './trip.ts';
import { german } from './day.ts';
import { shiftMonth, type Period } from './period.ts';
import { euro } from './decide.ts';
import { companyKey, isPrivate, plain } from './rules.ts';
import { isTakings, tipsCategory } from './takings.ts';
import { count } from './words.ts';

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
  /** Wann Lexware den Beleg zuletzt geändert hat. */
  updated?: string;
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
/** Nach dem Fälligkeitstag heißt ein offener Beleg in der Belegliste `overdue`. */
export const unpaid = ['open', 'overdue'];

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function repeated<T>(items: T[], key: (item: T) => string | undefined): T[][] {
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

/** Wer schuldet Geld? Wer am längsten überfällig ist, steht oben. Kartenzahlungen, die der Anbieter noch auszahlt, schuldet kein Kunde. Sie zählen erst, wenn sie überfällig sind. Lastschriften und Überweisungen, die schon laufen, zählen nicht. */
export function openInvoices(entries: Entry[], today: string): Debtor[] {
  const debtors = new Map<string, Debtor>();
  for (const entry of entries.filter((e) => sales.includes(e.type) && unpaid.includes(e.status) && !(isTakings(e.number) && (e.due ?? today) >= today))) {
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

/** Die Umsatzsteuer eines Belegs. `advanceCents`: was davor schon als Abschlag berechnet ist und in der Schlussrechnung noch einmal steht. */
export interface Taxed { taxCents: number; advanceCents?: number; /** Der Teil, der nach `isAside` weder Einnahme noch Ausgabe ist. */ asideCents?: number }
/** Kategorien, die nur Geld weiterreichen oder den Nutzer selbst betreffen, etwa Trinkgeld für Mitarbeitende in den Tageseinnahmen oder ein privater Einkauf. */
export const isAside = (category: string): boolean => isPrivate(category) || [tipsCategory, 'Geldtransit', 'Einkommensteuer', 'Versicherungen (privat)', 'Krankheitskosten'].some((c) => plain(c) === plain(category));
export interface Totals { count: number; grossCents: number; taxCents: number }
export interface MonthReport { month: string; income: Totals; expenses: Totals; vatCents: number; profitCents: number; reserveCents?: number; ignored: { unchecked: number; draft: number; voided: number } }

/** Die Belege eines Monats, die in den Überblick eingehen. Nur für sie muss die Steuer einzeln geladen werden. */
export const countedInMonth = (entries: Entry[], month: string) => entries.filter((e) =>
  e.date?.startsWith(month) && !isTripDeposit(e.number) && (isIncome(e.type) || isExpense(e.type)) && !['draft', 'unchecked', 'blank', 'voided'].includes(e.status));

/** Überblick nach Belegdatum. `incomeTaxPercent` wählt der Nutzer, weil der Satz von seinen Verhältnissen abhängt. */
export function monthReport(entries: Entry[], month: string, taxes: Map<string, Taxed>, incomeTaxPercent?: number): MonthReport {
  const counted = countedInMonth(entries, month);
  const total = (plus: string[], minus: string[]): Totals => {
    const signed = counted.flatMap((e) => (plus.includes(e.type) ? [{ e, sign: 1 }] : minus.includes(e.type) ? [{ e, sign: -1 }] : []));
    const tax = (e: Entry) => taxes.get(e.id) ?? (() => { throw new Error(`Für ${e.number ?? 'einen Beleg ohne Nummer'} fehlt die Steuer.`); })();
    return { count: signed.length, grossCents: sum(signed.map(({ e, sign }) => sign * (e.grossCents - (tax(e).advanceCents ?? 0) - (tax(e).asideCents ?? 0)))), taxCents: sum(signed.map(({ e, sign }) => sign * tax(e).taxCents)) };
  };
  const income = total(sales, salesCredits);
  const expenses = total(purchases, purchaseCredits);
  const vatCents = income.taxCents - expenses.taxCents;
  const profitCents = income.grossCents - expenses.grossCents - vatCents;
  const ignored = (status: string) => entries.filter((e) => e.date?.startsWith(month) && e.status === status).length;
  return {
    month, income, expenses, vatCents, profitCents,
    ...(incomeTaxPercent !== undefined ? { reserveCents: Math.max(0, vatCents) + Math.max(0, Math.round((profitCents * incomeTaxPercent) / 100)) } : {}),
    ignored: { unchecked: ignored('unchecked') + ignored('blank'), draft: ignored('draft'), voided: ignored('voided') },
  };
}

/** Rechnungen, die Schlussrechnungen sein könnten: Derselbe Kunde hat bis dahin schon einen Abschlag bekommen. Ob es eine ist, steht nur in der Rechnung selbst. */
export const mayClose = (entries: Entry[]): Entry[] => {
  const advances = entries.filter((e) => e.type === 'downpaymentinvoice' && !['draft', 'voided'].includes(e.status));
  return entries.filter((e) => e.type === 'invoice' && !['draft', 'voided'].includes(e.status) && advances.some((a) => plain(a.name) === plain(e.name) && (a.date ?? '') <= (e.date ?? '')));
};
/** Schlussrechnungen ohne das, was die Abschläge davor schon enthalten. */
export const withoutAdvances = (entries: Entry[], taxes: Map<string, Taxed>): Entry[] => entries.map((e) => ({ ...e, grossCents: e.grossCents - (taxes.get(e.id)?.advanceCents ?? 0) }));

export interface PeriodSums { income: { count: number; cents: number }; expenses: { count: number; cents: number }; /** Noch nicht gebucht, sie fehlen in den Summen. */ unbooked: number }
/** Was im Schnitt auf einen Monat kommt, nur über volle Monate mit Buchungen. */
export interface Average { from: string; to: string; incomeCents: number; expenseCents: number }
export interface Share { name: string; cents: number; count: number }
/** Die fünf mit der größten Summe. Belege ohne festen Kontakt gehören nicht zusammen und stehen deshalb nicht dabei. */
function largest(entries: Entry[]): Share[] {
  const by = new Map<string, Share>();
  for (const e of entries) {
    if (!e.name || collectiveContact.test(e.name)) continue;
    const share = by.get(e.name) ?? { name: e.name, cents: 0, count: 0 };
    by.set(e.name, { ...share, cents: share.cents + (isCredit(e.type) ? -1 : 1) * e.grossCents, count: share.count + 1 });
  }
  return [...by.values()].filter((s) => s.cents > 0).sort((a, b) => b.cents - a.cents).slice(0, 5);
}
/** Gebuchte Einnahmen und Ausgaben mehrerer Monate nach Belegdatum, mit Umsatzsteuer. Mit `name` nur, was zu diesem Kunden oder Lieferanten gehört. */
export function periodSums(entries: Entry[], { from, to }: Period, fits: (e: Entry) => boolean = () => true, current = '9999-12'): PeriodSums & { average?: Average; names: string[]; most: { income: Share[]; expenses: Share[] } } {
  const months: string[] = [];
  for (let m = from; m <= to; m = shiftMonth(m, 1)) months.push(m);
  const counted = months.flatMap((m) => countedInMonth(entries, m)).filter(fits);
  const total = (all: Entry[]) => ({ count: all.length, cents: sum(all.map((e) => (isCredit(e.type) ? -1 : 1) * e.grossCents)) });
  // Vor dem ersten Beleg und im laufenden Monat fehlt das meiste. Mitgezählt zögen diese Monate den Schnitt nach unten.
  const first = counted.map((e) => e.date!.slice(0, 7)).sort()[0], last = to < current ? to : shiftMonth(current, -1);
  const full = first ? months.filter((m) => m >= first && m <= last) : [];
  const inFull = counted.filter((e) => full.includes(e.date!.slice(0, 7)));
  const share = (all: Entry[]) => Math.round(total(all).cents / full.length);
  return {
    ...(first && full.length > 1 ? { average: { from: first, to: last, incomeCents: share(inFull.filter((e) => isIncome(e.type))), expenseCents: share(inFull.filter((e) => isExpense(e.type))) } } : {}),
    income: total(counted.filter((e) => isIncome(e.type))), expenses: total(counted.filter((e) => isExpense(e.type))),
    unbooked: entries.filter((e) => ['unchecked', 'blank'].includes(e.status) && e.date && e.date.slice(0, 7) >= from && e.date.slice(0, 7) <= to && fits(e)).length,
    names: [...new Set(counted.map((e) => e.name))],
    most: { income: largest(counted.filter((e) => isIncome(e.type))), expenses: largest(counted.filter((e) => isExpense(e.type))) },
  };
}

/** Stände eines gebuchten Belegs, bezahlt oder nicht. */
export const settledStates = ['open', 'overdue', 'paid', 'paidoff', 'transferred', 'sepadebit'];
/** Unter diesem Namen führt Lexware Belege ohne festen Kontakt. */
export const collectiveContact = /^sammellieferant$/i;
