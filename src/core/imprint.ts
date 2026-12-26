import { addressIn, type Address } from './contactFacts.ts';
import { companyKey, containsName, plain } from './rules.ts';

const mail = /\S+@\S+/g;
const site = /(?:https?:\/\/)?(?:[\p{L}\d](?:[\p{L}\d-]*[\p{L}\d])?\.)+\p{L}{2,18}(?![\p{L}\d.-]*@)(?:\/[^\s,;„“"]*)?/giu;
/** Diktierte Sätze trennen oft mit einem Punkt statt mit einem Leerzeichen: „wie im.Impressum auf www.…“. */
const noEnding = /\.(?:impressum|anschrift|adresse|kontakt|die|der|das|den|und|wie|auf|mit)$/i;

/** Die Webseite, die der Nutzer in seinem Satz nennt. */
export function siteIn(text: string): string | undefined {
  const found = [...text.replace(mail, ' ').matchAll(site)].map(([s]) => s.replace(/[.)]+$/, '')).filter((s) => !noEnding.test(s.replace(/\/.*$/, '')) || /^(?:https?:|www\.)/i.test(s));
  return found.find((s) => /^(?:https?:|www\.)/i.test(s)) ?? found[0];
}

export interface Imprint { address: Address; /** Die Firma, wie sie dort steht, wenn sie zum genannten Namen passt. */ owner?: string; /** Was über der Anschrift steht, wenn der Name nicht passt. */ above?: string; /** Weitere Anschriften auf der Seite. */ others: Address[] }

const at = ({ street, zip, city }: Address) => `${street}, ${zip} ${city}`;
/** Manche Seiten schreiben Firma und Straße ohne Trenner in eine Zeile. */
const legalForm = /(?<=\s)(GmbH|SE|AG|KG|OHG|GbR|mbH|UG|e\.\s?K\.)[ \t]+(?=\p{Lu})/gu;
const headline = /^(?:impressum|imprint|anbieterkennzeichnung)\b/i;

/**
 * Sucht im Text der Seite die Anschrift. Das macht der Code: Ein Modell könnte Ziffern vertauschen, und was auf fremden Seiten steht, soll nie wie eine Anweisung wirken.
 * Kennt nur deutsche Anschriften.
 */
export function readImprint(text: string, name: string): Imprint | undefined {
  const all = text.replace(legalForm, '$1\n').split(/[\n|•·]/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const read = (lines: string[]) => lines.flatMap((whole, i) => {
    const line = whole.slice(0, 300).replace(/(?<![\p{L}\d])D\s?[-–]\s?(?=\d{5})/gu, '').replace(/\s*,?\s*(?:Deutschland|Germany)\.?$/i, '');
    if (!/\d{5}/.test(line)) return [];
    const alone = addressIn(line), address = alone ?? addressIn(`${lines[i - 1]?.slice(0, 150) ?? ''}, ${line}`);
    if (!address || /postfach/i.test(address.street)) return [];
    // Steht alles in einer Zeile, kommt die Firma vor der Straße.
    const before = alone ? line.slice(0, line.indexOf(address.street)).replace(/[\s,;:]+$/, '') : '';
    return [{ address, above: [before, ...lines.slice(Math.max(0, i - (alone ? 3 : 4)), alone ? i : i - 1).reverse()].filter((l) => l && l.length <= 80) }];
  });
  const start = all.findLastIndex((l) => headline.test(l) && l.length < 60), below = start < 0 ? [] : read(all.slice(start)), found = below.length > 0 ? below : read(all);
  const named = found.find((f) => f.above.some((l) => containsName(l, name))), best = named ?? found[0];
  if (!best) return undefined;
  const names = best.above.filter((l) => containsName(l, name) && !/[:@]/.test(l)), owner = names.find((l) => companyKey(l) !== plain(l).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()) ?? names[0], others = [...new Map(found.map((f) => [at(f.address), f.address])).values()].filter((a) => at(a) !== at(best.address));
  return { address: best.address, ...(owner ? { owner: owner.replace(/^(?:(?:Impressum|Firma)\s+)+/, '').replace(/[,;]+$/, '') } : best.above[0] ? { above: best.above[0] } : {}), others };
}
