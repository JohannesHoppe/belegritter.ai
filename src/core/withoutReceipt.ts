import { privateAccount } from './privatePayments.ts';
import { fold } from './rules.ts';

/** Kontogebühren zieht die Bank ab, ohne eine Rechnung zu schicken. Lexware stellt bei dieser Kategorie von selbst 19 % Umsatzsteuer ein. */
export const feeAccount = 'Nebenkosten des Geldverkehrs';
/** Von einer Kreditrate sind nur die Zinsen eine Ausgabe, die Tilgung mindert die Schuld. Am Umsatz nennt Lexware das Konto, bei Belegen dagegen „Darlehenszinsen“ und „Tilgung“. */
export const loanAccounts = { interest: 'Zinsaufwendungen für langfristige Verbindlichkeiten', repayment: 'Verbindlichkeiten gegenüber Kreditinstituten' } as const;
/** Zinsen und Tilgung einer Kreditrate, wenn die Bank beide im Verwendungszweck nennt und sie zusammen genau die Abbuchung ergeben. */
export function loanParts({ purpose, cents }: { purpose: string; cents: number }): { interestCents: number; repaymentCents: number } | undefined {
  const named = (word: string) => { const found = new RegExp(`${word}[^\\d,;]{0,10}(\\d{1,3}(?:\\.\\d{3})+|\\d+),(\\d{2})(?!\\d)`, 'i').exec(purpose); return found ? Number(found[1]!.replaceAll('.', '') + found[2]!) : 0; };
  const interestCents = named('zinsen'), repaymentCents = named('tilgung');
  return interestCents > 0 && repaymentCents > 0 && interestCents + repaymentCents === -cents ? { interestCents, repaymentCents } : undefined;
}
/** Hier gibt Lexware Umsatzsteuer vor. Zinsen haben keine, und auf Kontogebühren weisen Banken in der Regel keine aus (https://help.lexware.de/de-form/articles/548565). */
export const taxFree: readonly string[] = [feeAccount, loanAccounts.interest];

const fees = /(?<!\p{L})(konto(fuehrungs?)?(gebuehr|entgelt|pauschale)|kontofuehrung|bank(gebuehr|entgelt)|entgeltabschluss|paypal[- ]?(gebuehr|entgelt)|ruecklastschrift(gebuehr|entgelt|kosten))/u;

/** „Entgelt Münzrollen“ ist nur bei einer Bank eine Kontogebühr. */
const bank = /bank(?!\p{L}*(?:drueck|bau))|sparkasse/u, charge = /(?<!\p{L})(entgelte?|gebuehr(en)?)(?!\p{L})/u;

type Line = { name: string; purpose: string };
export const isFee = (line: Line): boolean => fees.test(fold(`${line.name} | ${line.purpose}`)) || (bank.test(fold(line.name)) && charge.test(fold(line.purpose)));

/** Lohn an Angestellte. Lohnsteuer und Lohnfortzahlung heißen anders. */
const wage = /(?<!\p{L})(gehalt|gehaelter|lohn|loehne|arbeitslohn|aushilfslohn|lohnzahlung|gehaltszahlung)(?!\p{L})/u;
export const isWage = (line: Line & { cents: number }): boolean => line.cents < 0 && wage.test(fold(line.purpose));
export const accountFor = { fees: feeAccount, private: privateAccount } as const;

/** Steuern, die der Nutzer ans Finanzamt oder an die Gemeinde zahlt, mit ihrer Kategorie, wie sie im Fenster zum Zuordnen heißt. In eigenen Vorschlägen und in der Public API nennt Lexware manche anders (`other`). */
export const taxes = {
  vat: { name: 'Umsatzsteuer-Vorauszahlung', category: 'Umsatzsteuer-Vorauszahlungen', word: /umsatzsteuer|(?<!\p{L})ust(?!\p{L})/u },
  vatDeposit: { name: 'Sondervorauszahlung zur Umsatzsteuer', category: 'Umsatzsteuer-Vorauszahlungen 1/11', other: 'Sondervorauszahlung 1/11', word: /sondervorauszahlung/u },
  vatLastYear: { name: 'Umsatzsteuer vom Vorjahr', category: 'Umsatzsteuer Vorjahr', other: 'Umsatzsteuer-Vorjahr', word: undefined },
  trade: { name: 'Gewerbesteuer', category: 'Gewerbesteuer', word: /gewerbesteuer/u },
  income: { name: 'Einkommensteuer', category: 'Privatsteuern', other: 'Einkommensteuer', word: /einkommensteuer/u },
  vehicle: { name: 'Kfz-Steuer', category: 'Kfz-Steuer', other: 'KFZ-Steuer', word: /kfz-?\s?steuer|kraftfahrzeugsteuer/u },
} as const;
export type Tax = keyof typeof taxes;
/** Ob ein Vorschlag von Lexware dieselbe Kategorie meint. */
export const sameCategory = (shown: string, category: string): boolean => shown === category || Object.values(taxes).some((t) => t.category === category && 'other' in t && t.other === shown);

const office = /(?<!\p{L})(finanzamt|finanzkasse|steuerkasse|bundeskasse|hauptzollamt|stadtkasse|gemeindekasse|kreiskasse|stadt|gemeinde)(?!\p{L})/u;
/** Welche Steuer der Verwendungszweck nennt. Steht mehr als eine darin, sagt es nur der Bescheid. */
export function taxOf(line: Line): Tax | undefined {
  const text = fold(line.purpose), found = (Object.keys(taxes) as Tax[]).filter((k) => taxes[k].word?.test(text));
  if (found.length === 2 && found.includes('vat') && found.includes('vatDeposit')) return 'vatDeposit';
  return found.length === 1 ? found[0] : undefined;
}
export const isTaxOffice = (line: Line): boolean => office.test(fold(line.name));
