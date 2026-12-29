import type { BankLine } from './bankFile.ts';
import { german } from './day.ts';
import { euro, type Receipt } from './decide.ts';
import { shiftDay } from './period.ts';
import { containsName } from './rules.ts';

/** So lange nach dem Belegdatum gehört eine Abbuchung noch zu diesem Kauf. Später könnte es schon der nächste sein. */
const nearDays = 21;

/** Ob das Konto für zwei Käufe spricht. Ein vermeintlich doppelter Beleg, der bezahlt wurde, fehlte sonst in den Ausgaben. */
export function paidLikeTwo({ supplier, date, grossCents }: Pick<Receipt, 'supplier' | 'date' | 'grossCents'>, lines: readonly BankLine[]): string | undefined {
  if (!supplier || !date || !grossCents) return undefined;
  const near = lines.filter((l) => l.cents < 0 && l.date >= date && l.date <= shiftDay(date, nearDays) && (containsName(l.name, supplier) || containsName(supplier, l.name)));
  const both = near.find((l) => l.cents === -2 * grossCents), each = near.filter((l) => l.cents === -grossCents);
  if (both) return `Am ${german(both.date)} wurden ${euro(2 * grossCents)} abgebucht, genau der Betrag beider Belege zusammen. Das spricht für zwei Käufe.`;
  return each.length > 1 ? `${euro(grossCents)} wurden ${each.length}-mal abgebucht, am ${each.map((l) => german(l.date)).join(' und am ')}. Das spricht für zwei Käufe.` : undefined;
}
