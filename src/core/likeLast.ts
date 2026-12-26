import { otherWish } from './commands.ts';
import { contactFactsIn } from './contactFacts.ts';
import { siteIn } from './imprint.ts';

const again = /(?<!\p{L})wie\s+(?:(?:beim|das|die|den|im)\s+)?(?:letzte|vorige|vergangene)[nrsm]?(?!\p{L})(?:\s+(?:mal|angebot|rechnung))?|(?<!\p{L})(?:das|die)\s?(?:gleiche|selbe)\s+(?:angebot|rechnung)(?:\s+wie)?/iu;
/** Ein Name beginnt groß und reicht bis zum nächsten Satzteil. Eine Webseite ist keiner. */
const name = '(?:(?:der|die|das|dem|den|Firma)\\s+)*(?!www\\.|https?:)(\\p{Lu}[^,;:\\n]*?)(?=[,;:\\n]|[.!?]?\\s*$|\\.\\s|\\s(?:wie|mit|nimm|(?:und\\s+)?(?:die\\s+)?[Aa](?:nschrift|dresse)|auf|noch|eine?|für|über|aber|jedoch|nur|ohne|statt|plus|zusätzlich|außerdem|sowie)(?!\\p{L}))';
const like = new RegExp(`(?<!\\p{L})wie\\s+(?:für|an|bei|beim)\\s+${name}|(?<!\\p{L})bei\\s+${name}`, 'u');
const fresh = new RegExp(`(?<!\\p{L})(?:neue[nrs]?\\s+Kund(?:en|in|e)|Neukund(?:en|in|e))\\s+${name}`, 'u');
const to = new RegExp(`(?<!\\p{L})(?:für|an)\\s+${name}`, 'u');
const create = /(?<!\p{L})(?:mach|schreib|erstell|entw[ie]rf|brauch|leg|neue[sn]?\s+(?:angebot|rechnung))|^\s*(?:noch\s?mal\s+)?(?:ein|eine|das|die)?\s*(?:gleiche\s+|selbe\s+)?(?:angebot|rechnung)/iu;
const other = /(?<!\p{L})(?:(?:ver)?schick|versend|storn|mahn|abschlag|anzahlung|schlussrechnung|gutschr|lieferschein|auftragsbestätigung|buch|kategor|jeden\s+monat|monatlich|vo[nm](?!\p{L}))/iu;

/** Will der Nutzer einen Beleg wie einen früheren? */
export const meansLikeLast = (text: string): boolean => /angebot|rechnung/i.test(text) && (again.test(text) || like.test(text) && /(?<!\p{L})wie\s+(?:für|an|bei|beim)(?!\p{L})/iu.test(text)) && create.test(text) && !otherWish.test(text) && !other.test(text);

export interface LikeLast { kind: 'invoice' | 'quotation'; customer?: string; /** Der Kunde ist neu. */ isNew: boolean; /** Wessen Beleg als Vorlage dient. Sonst ist es der letzte. */ like?: string; /** Was anders werden soll, ohne Namen und Anschrift. Fehlt, wenn es genauso wird. */ changes?: string }

/** Wer, wie und nach welcher Vorlage. Zwei Namen in einem Satz verwechselt ein kleines Modell leicht. */
export function likeLastIn(text: string): LikeLast {
  const template = like.exec(text), found = template?.[1] ?? template?.[2], rest = template ? text.replace(template[0], ' ') : text;
  const isNew = /(?<!\p{L})(?:neue[nrs]?\s+kund|neukund)/iu.test(rest), customer = (fresh.exec(rest) ?? to.exec(rest))?.[1];
  const { address, email, phone } = contactFactsIn(text);
  const wish = [found, customer, siteIn(text), address?.street, address && `${address.zip} ${address.city}`, address?.zip, email, phone?.number].reduce<string>((t, n) => (n ? t.replaceAll(n, ' ') : t), text).replace(again, ' '), different = /(?<!\p{L})(?:aber|jedoch|nur|statt|außer|ohne|plus|zusätzlich|außerdem|dazu|extra|teurer|billiger|mehr|weniger|anderthalb|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|weglassen|streich)(?!\p{L})|\d|€|%/iu.test(wish);
  return {
    kind: /angebot/i.test(text) ? 'quotation' : 'invoice', isNew, ...(customer ? { customer: customer.trim() } : {}), ...(found ? { like: found.trim() } : {}),
    ...(different ? { changes: wish.trim() } : {}),
  };
}
