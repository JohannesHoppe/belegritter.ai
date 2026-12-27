/** Was Lexware zur Umsatzsteuer des Betriebs weiß (`/profile`). */
export interface TaxSettings { smallBusiness?: boolean; taxType?: string }

/**
 * Ob der Betrieb gar keine Umsatzsteuer ausweist und deshalb auch keine Vorsteuer abzieht.
 * Das sind Kleinunternehmer, aber auch Betriebe mit steuerfreien Leistungen wie eine Arztpraxis. Für die gilt keine Umsatzgrenze.
 */
export const isTaxFree = ({ smallBusiness, taxType }: TaxSettings): boolean => smallBusiness === true || taxType === 'vatfree';
