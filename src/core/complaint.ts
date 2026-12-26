const invoice = /(?<!\p{L})(?:e-?|eingangs)?rechnung(?!\p{L})|(?<!\p{L})beleg(?!\p{L})/iu;
const wrong = /(?<!\p{L})(?:falsch|fehlerhaft|fehler|ungültig|kaputt|korrigiert|korrektur|berichtigt|neue?)(?!\p{L})/iu;
const demand = /(?<!\p{L})(?:forder\p{L}*|anfordern|anzufordern|verlang\p{L}*|bitte? (?:den|die) \S+ um|lass\p{L}* .*(?:korrigieren|berichtigen))(?!\p{L})/iu;
/** Um die eigenen Rechnungen an Kunden geht es dabei nie. */
const other = /(?<!\p{L})(?:rechnung an(?!\p{L})|storn|gutschrift|mahn|regel|merk|notier|zeig|warum|wieso|kunde)/iu;
/** Kleine Modelle halten eine Reklamation beim Lieferanten für ein Storno oder eine neue Kategorie. */
export const meansComplaint = (text: string): boolean => !other.test(text) && !text.trim().endsWith('?')
  && (/(?<!\p{L})(?:reklamier|beanstand)/iu.test(text) || (invoice.test(text) && wrong.test(text) && demand.test(text)));
