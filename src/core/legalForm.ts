/** Alle hier nehmen den Unternehmenstyp aus den Einstellungen von Lexware. Solange der nicht gelesen ist, hilft der Name des Betriebs. */

/** Kapitalgesellschaften machen immer eine Bilanz und haben keinen privaten Bereich. */
export const isCorporation = (company: string): boolean => /(?<!\p{L})(?:g?gmbh|ug|ag|se|eg|kgaa|ltd|limited|eingetragene genossenschaft)(?!\p{L})/iu.test(company);

/** Lexware führt „Privat“ nur bei Einzelunternehmen, GbR, OHG und PartG. Bei Kommanditgesellschaften heißen Einlage und Entnahme anders. */
const isLimitedPartnership = (company: string): boolean => /(?<!\p{L})kg(?!\p{L})/iu.test(company);
export const hasNoPrivate = (company: string): boolean => isCorporation(company) || isLimitedPartnership(company);

/** Die Kategorien der KG nennt https://help.lexware.de/de-form/articles/548152. */
export const noPrivateText = (company: string): string => isLimitedPartnership(company) ? 'Bei einer KG heißt „Privat“ in Lexware anders: Was Kommanditisten entnehmen oder einlegen, gehört auf „Entnahme Kommanditisten“ oder „Einlage Kommanditisten“. Das buche ich noch nicht, mach es bitte in Lexware selbst.' : 'Bei deiner Rechtsform gibt es in Lexware die Kategorie „Privat“ nicht. Zahlungen an Gesellschafter oder von ihnen gehören auf ein eigenes Verrechnungskonto. Welches das ist, sagt dir dein Steuerberater, und buchen musst du sie in Lexware selbst.';
