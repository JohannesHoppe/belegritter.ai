import { privateAccount } from './privatePayments.ts';
import { plain } from './rules.ts';

/** Kontogebühren zieht die Bank ab, ohne eine Rechnung zu schicken. Lexware stellt bei dieser Kategorie von selbst 19 % Umsatzsteuer ein. */
export const feeAccount = 'Nebenkosten des Geldverkehrs';

const fees = /(?<!\p{L})(konto(führungs?)?(gebühr|entgelt|pauschale)|kontoführung|bank(gebühr|entgelt)|entgeltabschluss)/u;

/** Als was der Nutzer mehrere Abbuchungen ohne Beleg auf einmal buchen will. Für alles andere braucht es Belege. */
export function togetherAs(text: string): 'fees' | 'private' | undefined {
  if (fees.test(plain(text))) return 'fees';
  return /(?<!\p{L})privat/iu.test(text) ? 'private' : undefined;
}

export const isFee = (line: { name: string; purpose: string }): boolean => fees.test(plain(`${line.name} | ${line.purpose}`));
export const accountFor = { fees: feeAccount, private: privateAccount } as const;
