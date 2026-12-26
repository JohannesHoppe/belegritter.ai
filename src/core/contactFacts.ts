import { otherWish } from './commands.ts';

export interface Address { street: string; zip: string; city: string }
export interface ContactFacts { email?: string; phone?: { number: string; mobile: boolean }; address?: Address }

const mail = /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/iu;
const zipAndCity = /(?<![\d./-])(\d{5})\s+(\p{Lu}[\p{L}./-]*(?:\s(?:\p{Lu}[\p{L}./-]*|am|an|der|dem|im|in|ob|bei|vor|auf)(?!\p{L}))*)/gu;
/** Kleingeschrieben führen diese Wörter zur Straße hin: „ist jetzt Mühlweg 7“. Groß gehören sie dazu: „An der Burg 3“. */
const leadIn = /^.*(?<!\p{L})(?:ist|lautet|jetzt|nun|nach|sitzt|wohnt|in die|in der|in den|in)\s+/su;
/** „Anschrift Burgweg 3“: Das Wort kündigt die Straße nur an. */
const label = /^\s*(?:(?:die|neue|seine|ihre)\s+)*(?:rechnungs)?(?:anschrift|adresse)(?:\s+(?:ist|lautet))?\s+/iu;
const cityEnd = /\s(?:am|an|der|dem|im|in|bei|vor|auf)$/;

/** Straße mit Hausnummer vor der Postleitzahl, dahinter der Ort. Auch in einem Namen kann eine fünfstellige Zahl stehen, deshalb zählt die erste mit einer Straße davor. */
export function addressIn(text: string): Address | undefined {
  for (const at of text.matchAll(zipAndCity)) {
    const before = text.slice(0, at.index).replace(/[\s,]+(?:in\s*)?$/, '');
    const street = before.slice(Math.max(...[...',;:\n'].map((c) => before.lastIndexOf(c))) + 1).replace(leadIn, '').replace(label, '').trim();
    let city = at[2]!.replace(/\.$/, '');
    while (cityEnd.test(city)) city = city.replace(cityEnd, '');
    if (/\p{L}.*\s\d+\s?[a-z]?(?:\s?[-/]\s?\d+\s?[a-z]?)?$/iu.test(street)) return { street: street.charAt(0).toLocaleUpperCase('de') + street.slice(1), zip: at[1]!, city };
  }
  return undefined;
}

/** Liest E-Mail, Telefon und Anschrift aus dem Satz. Das macht der Code, denn ein Modell könnte ein Zeichen vertauschen. */
export function contactFactsIn(text: string): ContactFacts {
  const email = mail.exec(text)?.[0], rest = email ? text.replace(email, ' ') : text, address = addressIn(rest);
  const found = /(?<![\p{L}\d.,/-])(?:\+|0)\d[\d\s/()-]{4,}\d(?![\d,])/u.exec(address ? rest.replace(address.zip, ' ') : rest)?.[0];
  const phone = found && /(?<!\p{L})(?:tel|telefon|handy|mobil|nummer|rufnummer|erreich|anruf)/iu.test(text) ? found.replace(/\s+/g, ' ').trim() : undefined;
  return {
    ...(email ? { email } : {}), ...(phone ? { phone: { number: phone, mobile: /handy|mobil/i.test(text) || /^(?:\+49\s?\(?0?\)?\s?|0)1[567]/.test(phone) } } : {}),
    ...(address ? { address } : {}),
  };
}

export const hasFacts = (f: ContactFacts): boolean => Boolean(f.email ?? f.phone ?? f.address);

/** Will der Nutzer einen Kontakt anlegen oder seine Angaben ändern? */
export function meansContact(text: string): 'addContact' | 'editContact' | undefined {
  const bare = text.replace(mail, ' '), has = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})`, 'iu').test(bare);
  // Die Adresse auf einer fertigen Rechnung ändert sich nicht mit dem Kontakt.
  if (text.trim().endsWith('?') || otherWish.test(bare) || has('rechnung(?!s(?:adresse|anschrift))|angebot|gutschrift|beleg|mahn|reklam|schick|verschick|send|archiv|doppelt|storn|überweis') || /(?<!\p{L})\p{Lu}{2,3}-?\d{2,}/u.test(bare)) return undefined;
  if ((has('leg|anleg|anzuleg|erfass|erstell') && has('kund|lieferant|kontakt')) || /^\s*neue[rn]?\s+(?:kund|lieferant|kontakt)/iu.test(bare)) return 'addContact';
  const about = 'adresse|anschrift|rechnungsadresse|rechnungsanschrift|e-?mail|mail|tel|handy|mobil|rufnummer|nummer|umgezogen|zieht um|sitzt|wohnt|erreich|kontakt|kund|lieferant';
  return (hasFacts(contactFactsIn(text)) && has(about)) || has(`umgezogen|neue\\p{L}* (?:e-?mail|mail|adresse|anschrift|tel|handy|mobil|rufnummer)`) ? 'editContact' : undefined;
}
