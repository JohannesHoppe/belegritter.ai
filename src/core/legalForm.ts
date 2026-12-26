/** Kapitalgesellschaften machen immer eine Bilanz und haben keinen privaten Bereich. */
export const isCorporation = (company: string): boolean => /(?<!\p{L})(?:g?gmbh|ug|ag|se|eg|kgaa|ltd|limited)(?!\p{L})/iu.test(company);

/** Lexware führt „Privat“ nur bei Einzelunternehmen, GbR, OHG und PartG. Bei Kommanditgesellschaften heißen Einlage und Entnahme anders. */
export const hasNoPrivate = (company: string): boolean => isCorporation(company) || /(?<!\p{L})kg(?!\p{L})/iu.test(company);

export const noPrivateText = 'Bei deiner Rechtsform gibt es in Lexware die Kategorie „Privat“ nicht. Zahlungen an Gesellschafter oder von ihnen gehören auf ein eigenes Verrechnungskonto. Welches das ist, sagt dir dein Steuerberater, und buchen musst du sie in Lexware selbst.';
