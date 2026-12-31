import type { Entry } from './books.ts';
import { german } from './day.ts';
import { euro } from './decide.ts';
import { isTaxOffice, taxOf, type Tax } from './withoutReceipt.ts';

/** In einem Konto mit Rückstand gelten leicht Hunderte Rechnungen als offen, weil ihre Zahlung noch nicht zugeordnet ist. So viele stehen einzeln da. */
const shown = 3;

/** Etwas, dessen Tag vorbei ist, gleich ob aus einem Beleg, einem Steuerbescheid oder einer Regel. `what` steht vorn: bei Steuern die Steuerart, sonst der Empfänger. */
export interface LateItem { id: string; what: string; cents?: number; /** JJJJ-MM-TT */ due: string; /** Empfänger einer Steuer oder Rechnungsnummer. */ detail?: string; tax: boolean; /** Der Nutzer erwartet die Zahlung nach einer Regel. */ expected?: true }
export interface LateLine { id: string; what: string; text: string; tax: boolean }

const shortNames: Record<Tax, string> = { vat: 'Umsatzsteuer', vatDeposit: 'Umsatzsteuer', vatLastYear: 'Umsatzsteuer', trade: 'Gewerbesteuer', income: 'Einkommensteuer', vehicle: 'Kfz-Steuer' };
/** Die Steuerart, die ein Beleg oder eine Regel nennt. Nennt er keine oder mehrere, heißt sie nur „Steuer“. */
export function taxName(text: string): string {
  const tax = taxOf({ name: '', purpose: text });
  return tax ? shortNames[tax] : 'Steuer';
}

/** Offene Eingangsrechnungen. `textOf` ist der gelesene Text des Belegs. */
export function lateBills(open: Entry[], today: string, textOf: (id: string) => string | undefined = () => undefined): LateItem[] {
  return open.filter((e): e is Entry & { due: string } => e.due !== undefined && e.due.slice(0, 10) < today).map((e) => {
    const tax = isTaxOffice({ name: e.name, purpose: '' }), detail = [...(tax ? [e.name] : []), e.number].filter(Boolean).join(', ');
    return { id: e.id, tax, what: tax ? taxName(`${e.number ?? ''} ${textOf(e.id) ?? ''}`) : e.name || 'Unbekannter Empfänger', cents: e.openCents ?? 0, due: e.due.slice(0, 10), ...(detail ? { detail } : {}) };
  });
}

/** Ein Satzbau für alles. Steuern stehen vorn, denn dort kostet jeder angefangene Monat extra (§ 240 AO), dann, was der Nutzer selbst erwartet, dann die ältesten Rechnungen. */
export function lateLines(items: LateItem[]): { rows: LateLine[]; more?: { count: number; cents: number } } {
  // Steht dieselbe Steuer schon mit Betrag da, sagt die Regel nichts Neues.
  const known = items.filter((i) => !i.expected).map((i) => `${i.what} ${i.due.slice(0, 7)}`);
  const all = items.filter((i) => !(i.expected && i.tax && known.includes(`${i.what} ${i.due.slice(0, 7)}`)))
    .sort((a, b) => Number(b.tax) - Number(a.tax) || Number(!!b.expected) - Number(!!a.expected) || a.due.localeCompare(b.due));
  const always = all.filter((i) => i.tax || i.expected).length, rest = all.slice(always + shown);
  return {
    rows: all.slice(0, always + shown).map(({ id, what, cents, due, detail, tax }) => ({ id, what, tax, text: `${cents === undefined ? 'Betrag unbekannt' : euro(cents)}, fällig war der ${german(due)}${detail ? ` (${detail})` : ''}` })),
    ...(rest.length > 0 ? { more: { count: rest.length, cents: rest.reduce((sum, i) => sum + (i.cents ?? 0), 0) } } : {}),
  };
}
