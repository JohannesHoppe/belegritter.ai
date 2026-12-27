import { plain } from './rules.ts';

/** Woran ein Betrieb oder ein Amt am Namen zu erkennen ist. Die Wörter gelten auch am Ende eines längeren, etwa „Stadtwerke“. Kurze wie „haus“ fehlen, denn so enden auch Nachnamen. */
const form = /(?<!\p{L})(?:g?gmbh|mbh|ag|ug|kg|ohg|gbr|partg|se|eg|kgaa|ltd|limited|inc|llc|b\.?v|s\.?a|e\.?\s?k|e\.?\s?v)(?!\p{L})|[&+\d@/]|\.(?:de|com|net|eu)\b/iu;
const kind = /(?:\p{L}{3,}erei|dienst|dienste|dienstleister|lager|stube|büro|bedarf|schmiede|kino|theater|feuerwehr|entsorgung|kiosk|streaming|miete|kasse|bank|sparkasse|versicherung|versicherungen|krankenkasse|werke?|markt|handel|großhandel|service|services|hotel|hof|gasthof|gasthaus|restaurant|café|cafe|bistro|imbiss|bäckerei|metzgerei|praxis|klinik|krankenhaus|apotheke|kanzlei|verein|verband|schule|akademie|stiftung|zentrum|center|shop|store|media|medien|technik|reinigung|wäscherei|energie|telekom|mobilfunk|möbelhaus|autohaus|kaufhaus|gemeinde|stadt|landkreis|finanzamt|kammer|genossenschaft|verwaltung|hausverwaltung|verlag|druckerei|spedition|logistik|software|systeme|system|solutions|portal|stays|gruppe|group|studio|salon|werkstatt|tankstelle|paypal|amazon|lieferdienst|mühle|brauerei|gärtnerei|baustoffe|holz|bau|elektro|sanitär|möbel|steuerberatung|abrechnungszentrum|abrechnung|kita|kindergarten|kirchengemeinde)$/iu;

const words = (name: string) => name.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
export const looksLikeCompany = (name: string): boolean => form.test(name) || words(name).some((w) => kind.test(w));

/** Ob ein Name von einem Beleg oder vom Konto nach einem Menschen aussieht: zwei bis vier großgeschriebene Wörter und nichts, was auf einen Betrieb deutet. */
export const looksLikePerson = (name: string): boolean => {
  const parts = words(name.replace(/(?<!\p{L})(?:Dr|Prof|Dipl|med|Herr|Frau)\b\.?/gu, ' '));
  return parts.length >= 2 && parts.length <= 4 && !looksLikeCompany(name) && parts.every((w) => /^(?:\p{Lu}[\p{L}'’.-]*|von|van|der|de|zu)$/u.test(w));
};

/**
 * Menschen, die nicht als Person in den Kontakten stehen: Kunden auf eigenen Rechnungen und wer am Konto Geld bekommt oder schickt.
 * `customers` und `payers` sind Namen aus Lexware, `companies` die dort bekannten Betriebe. `strict`: Schon der Name eines Kunden ist heikel, etwa in einer Praxis. Dann bleibt nur stehen, was erkennbar ein Betrieb ist.
 */
export function privateNames({ customers, payers, companies, strict }: { customers: readonly string[]; payers: readonly string[]; companies: readonly string[]; strict: boolean }): string[] {
  const known = new Set(companies.map(plain));
  const isPerson = (name: string, customer: boolean) => (strict && customer ? !looksLikeCompany(name) : looksLikePerson(name) && !known.has(plain(name)));
  return [...new Set([...customers.filter((n) => isPerson(n, true)), ...payers.filter((n) => isPerson(n, false))].map((n) => n.trim()).filter(Boolean))];
}
