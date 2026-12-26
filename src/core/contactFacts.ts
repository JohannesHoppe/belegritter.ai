export interface Address { street: string; zip: string; city: string }
export interface ContactFacts { email?: string; phone?: { number: string; mobile: boolean }; address?: Address }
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

export const hasFacts = (f: ContactFacts): boolean => Boolean(f.email ?? f.phone ?? f.address);
