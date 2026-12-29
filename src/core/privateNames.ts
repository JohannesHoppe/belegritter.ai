import type { Known } from './aliases.ts';
import { plain } from './rules.ts';

/** Woran ein Betrieb oder ein Amt am Namen zu erkennen ist. Die Wörter gelten auch am Ende eines längeren, etwa „Stadtwerke“. Kurze wie „haus“ fehlen, denn so enden auch Nachnamen. */
const form = /(?<!\p{L})(?:g?gmbh|mbh|ag|ug|kg|ohg|gbr|partg|se|eg|kgaa|ltd|limited|inc|llc|b\.?v|s\.?a|e\.?\s?k|e\.?\s?v)(?!\p{L})|[&+\d@/]|\.(?:de|com|net|eu)\b/iu;
const kind = /(?:(?:zahlungs|bezahl|karten|pflege|liefer|kurier|haus|winter|reinigungs|fahr|wach)dienst|(?:hoch|tief|garten|metall|trocken|landschafts|innen|messe|anlagen)bau|(?:bau|bio|reiter|bahn|wein|gast)hof|(?:online|web|copy)shop|\p{L}{3,}erei|dienste|dienstleister|stube|büro|bedarf|schmiede|kino|theater|feuerwehr|entsorgung|kiosk|streaming|miete|kasse|bank|sparkasse|versicherung|versicherungen|krankenkasse|werke?|markt|handel|großhandel|service|services|hotel|gasthaus|restaurant|café|cafe|bistro|imbiss|bäckerei|metzgerei|praxis|klinik|krankenhaus|apotheke|kanzlei|verein|verband|schule|akademie|stiftung|zentrum|center|media|medien|technik|reinigung|wäscherei|energie|telekom|mobilfunk|möbelhaus|autohaus|kaufhaus|gemeinde|landkreis|finanzamt|kammer|genossenschaft|verwaltung|hausverwaltung|verlag|druckerei|spedition|logistik|software|systeme|system|solutions|portal|stays|gruppe|group|studio|salon|werkstatt|tankstelle|paypal|amazon|lieferdienst|mühle|brauerei|gärtnerei|baustoffe|elektro|sanitär|möbel|steuerberatung|abrechnungszentrum|abrechnung|kindergarten|kirchengemeinde)$/iu;

/** Auf diese Wörter enden Nachnamen wie Imhof, Buchholz oder Kleindienst. Für einen Betrieb sprechen sie nur allein. */
const alone = /^(?:hof|holz|bau|lager|stadt|shop|store|kita|dienst)$/iu;
const titles = /(?<!\p{L})(?:Dr|Prof|Dipl|Ing|Mag|med|dent|vet|jur|rer|nat|phil|habil|Herrn?|Frau|geb)(?!\p{L})\.?(?:-\p{L}+\.?)?/gu;

const words = (name: string) => name.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
export const looksLikeCompany = (name: string): boolean => form.test(name) || words(name).some((w) => kind.test(w) || alone.test(w));

/** Ob ein Name von einem Beleg oder vom Konto nach einem Menschen aussieht: zwei bis vier großgeschriebene Wörter und nichts, was auf einen Betrieb deutet. Bei einem Paar steht hinter dem „und“ noch der gemeinsame Nachname. */
export const looksLikePerson = (name: string): boolean => {
  const [first = '', second, ...more] = name.replace(titles, ' ').split(/\s+(?:und|&|u\.)\s+/);
  if (more.length > 0) return false;
  if (second !== undefined) return words(first).length <= 2 && looksLikePerson(second) && looksLikePerson(`${first} ${words(second).at(-1)}`);
  const parts = words(first);
  return parts.length >= 2 && parts.length <= 4 && !looksLikeCompany(first) && parts.every((w) => /^(?:\p{Lu}[\p{L}'’.-]*|von|van|der|de|zu)$/u.test(w));
};

/**
 * Menschen, die nicht als Person in den Kontakten stehen: Kunden auf eigenen Rechnungen und wer am Konto Geld bekommt oder schickt.
 * `customers` und `payers` sind Namen aus Lexware, `companies` die dort bekannten Betriebe. `strict`: Schon der Name eines Kunden ist heikel, etwa in einer Praxis. Dann bleibt nur stehen, was erkennbar ein Betrieb ist.
 */
export function privateNames({ customers, payers, companies, strict }: { customers: readonly string[]; payers: readonly string[]; companies: readonly string[]; strict: boolean }): string[] {
  const known = new Set(companies.map(plain));
  const isPerson = (name: string, customer: boolean) => (strict && customer ? !looksLikeCompany(name) || looksLikePerson(name) : looksLikePerson(name) && !known.has(plain(name)));
  return [...new Set([...customers.filter((n) => isPerson(n, true)), ...payers.filter((n) => isPerson(n, false))].map((n) => n.trim()).filter(Boolean))];
}

/** Steht ein Nachname auch in einer Firma, bekommt das Wort seinen eigenen Platzhalter. Sonst würde aus der Müller GmbH beim Zurücksetzen die Eva Müller GmbH. */
export function apartFromCompanies(people: readonly Known[], companies: readonly string[]): Known[] {
  const words = new Set(companies.flatMap((c) => c.split(/[^\p{L}\p{N}'-]+/u)).filter(Boolean).map(plain));
  return people.flatMap((one) => {
    const [shared, own] = [true, false].map((yes) => (one.also ?? []).filter((f) => words.has(plain(f)) === yes)) as [string[], string[]];
    return shared.length === 0 ? [one] : [{ name: one.name, also: own }, ...shared.map((name) => ({ name }))];
  });
}
