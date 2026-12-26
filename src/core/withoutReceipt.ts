import { privateAccount } from './privatePayments.ts';
import { fold } from './rules.ts';

/** Kontogebühren zieht die Bank ab, ohne eine Rechnung zu schicken. Lexware stellt bei dieser Kategorie von selbst 19 % Umsatzsteuer ein. */
export const feeAccount = 'Nebenkosten des Geldverkehrs';

const fees = /(?<!\p{L})(konto(fuehrungs?)?(gebuehr|entgelt|pauschale)|kontofuehrung|bank(gebuehr|entgelt)|entgeltabschluss|paypal[- ]?(gebuehr|entgelt)|ruecklastschrift(gebuehr|entgelt|kosten))/u;

export const isFee = (line: { name: string; purpose: string }): boolean => fees.test(fold(`${line.name} | ${line.purpose}`));
export const accountFor = { fees: feeAccount, private: privateAccount } as const;
