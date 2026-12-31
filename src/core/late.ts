import type { Entry } from './books.ts';
import { german } from './day.ts';
import { euro } from './decide.ts';
import { isTaxOffice } from './withoutReceipt.ts';

/** In einem Konto mit Rückstand gelten leicht Hunderte Rechnungen als offen, weil ihre Zahlung noch nicht zugeordnet ist. So viele stehen einzeln da. */
const shown = 3;

/** Offene Rechnungen und Steuern, deren Tag vorbei ist. Steuern stehen vorn, denn dort kostet jeder angefangene Monat extra (§ 240 AO). Am Tag selbst ist noch nichts überfällig. */
export function lateBills(open: Entry[], today: string): { rows: { id: string; text: string; tax: boolean }[]; more?: { count: number; cents: number } } {
  const all = open.filter((e): e is Entry & { due: string } => e.due !== undefined && e.due.slice(0, 10) < today)
    .map((e) => ({ e, tax: isTaxOffice({ name: e.name, purpose: '' }) }))
    .sort((a, b) => Number(b.tax) - Number(a.tax) || a.e.due.localeCompare(b.e.due));
  const taxes = all.filter((l) => l.tax).length, rest = all.slice(taxes + shown);
  return { rows: all.slice(0, taxes + shown).map(({ e, tax }) => ({ id: e.id, tax, text: `${[e.name, e.number].filter(Boolean).join(', ')}: ${euro(e.openCents ?? 0)}, fällig war der ${german(e.due.slice(0, 10))}` })), ...(rest.length > 0 ? { more: { count: rest.length, cents: rest.reduce((sum, { e }) => sum + (e.openCents ?? 0), 0) } } : {}) };
}
