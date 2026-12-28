import list from './guestTaxes.json' with { type: 'json' };

/** Was ein Ort von Übernachtungsgästen verlangt. Die Sätze stehen als fertige Texte da, denn jede Satzung zählt und staffelt anders. */
export interface GuestTax {
  place: string; /** Ortsteile, unter denen Gäste ihn kennen. */ also?: string[]; state: string; /** Tag der letzten Prüfung an der Satzung. */ checked: string;
  kind: 'Kurtaxe' | 'Bettensteuer' | 'keine'; name?: string; rates: string[]; free?: string[]; notes?: string[]; /** Was der Vermieter damit tun muss und wer die Abgabe schuldet. */ host?: string; source?: 'steuerzahler';
}
/** Entsteht mit `npm run kurtaxe` (scripts/guestTaxes.ts). Daten: Keyset, keyset.cloud/kurtaxe, CC BY 4.0, gekürzt und umgeschrieben. */
export const guestTaxes = list as GuestTax[];

const asked = /kurtax|kurabgab|kurbeitr|gästebeitr|gästetax|gästeabgab|betten?steuer|city.?tax|übernachtungs?.?steuer|übernachtungsabgab|beherbergungs?(?:steuer|abgab)|kulturförderabgab|tourismus(?:tax|beitr|abgab)/i;
const plain = (text: string) => ` ${text.toLowerCase().replaceAll('ß', 'ss').replace(/[^\p{L}\d]+/gu, ' ').trim()} `;
/** „Frankfurt am Main“ heißt meistens nur Frankfurt. */
const namesOf = ({ place, also = [] }: GuestTax) => [place, place.replace(/ (?:am|an der|im|\().*$/, ''), ...also].map(plain);

/** Geht es um Kurtaxe oder Bettensteuer, was dazu für die genannten Orte gilt. `undefined`: Danach ist nicht gefragt. Leer: Von einem genannten Ort weiß er nichts. */
export function guestTaxesFor(question: string): GuestTax[] | undefined {
  if (!asked.test(question)) return undefined;
  const text = plain(question), hits = guestTaxes.flatMap((t) => { const length = Math.max(0, ...namesOf(t).filter((n) => text.includes(n)).map((n) => n.length)); return length > 0 ? [{ t, length }] : []; });
  // „Bad Homburg“ meint nicht zugleich einen Ort, der nur Homburg heißt.
  const inside = (short: GuestTax) => hits.some(({ t }) => t.place !== short.place && namesOf(t).some((long) => text.includes(long) && namesOf(short).some((n) => text.includes(n) && long.length > n.length && long.includes(n))));
  return hits.filter(({ t }) => !inside(t)).sort((a, b) => b.length - a.length).slice(0, 4).map(({ t }) => t);
}
