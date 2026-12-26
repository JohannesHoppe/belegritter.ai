import { euro } from './decide.ts';
import { discountIn } from './discount.ts';
import { fold } from './rules.ts';
import { discountCents, itemCents, type Discount, type SalesItem } from './salesDraft.ts';

/** Eine Position der Vorlage. */
export interface Position extends SalesItem { taxPercent: number }
export interface Changed { /** So lang wie die Vorlage. Gestrichenes ist `undefined`. */ items: (Position | undefined)[]; /** Neue Positionen, sie kommen ans Ende. */ added: Position[]; discount?: Discount; /** Was anders ist, für den Nutzer. */ said: string[] }

const spelled: Record<string, number> = { ein: 1, eine: 1, einen: 1, einer: 1, einem: 1, anderthalb: 1.5, eineinhalb: 1.5, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12 };
const number = `(?<![\\p{L}\\d.,])(\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:,\\d+)?|${Object.keys(spelled).join('|')})(?![\\p{L}\\d])`;
const numeral = (word: string): number => spelled[word.toLowerCase()] ?? Number(word.replaceAll('.', '').replace(',', '.'));
const german = new Intl.NumberFormat('de-DE');
/** „Stunde“, „Stunden“ und „Std“ sind dasselbe. */
const stem = (word: string) => fold(word).replace(/^(?:std|h)$/, 'stund').replace(/^stk$/, 'stueck').replace(/(?:en|er|e|n|s)$/, '');
const wordsOf = (text: string) => text.replace(/(?:stunden|tages)satz/giu, (w) => (/^s/i.test(w) ? 'Stunde' : 'Tag')).match(/\p{L}+/gu) ?? [];
const each = /(?<!\p{L})(?:je|pro|per)(?!\p{L})|(?:€|euro)\s*(?:die|der|das|den)(?!\p{L})|\/|à|stundensatz|tagessatz|stückpreis/iu;
const altogether = /(?<!\p{L})(?:zusammen|insgesamt|gesamt|pauschal)/iu;

const more = /(?<!\p{L})(?:plus|zusätzlich|außerdem|extra|dazu)(?!\p{L})/giu;
const units = /^(?:Stunden?|Std|Tage?n?|Wochen?|Monate?n?|Stück|Stk|Meter|Kilometer|km|Kilo|kg|Liter|Paket|Pakete)$/i;
const single: Record<string, string> = { stund: 'Stunde', tag: 'Tag', woch: 'Woche', monat: 'Monat', stueck: 'Stück' };
const filler = /(?<!\p{L})(?:noch|bitte|mit|für|zu|je|pro|per|à|die|der|das|den|dem|kommt|kommen|kostet|pauschal|insgesamt|zusammen)(?!\p{L})/giu;

/** „Schulung für 100 €“ oder „2 Stunden Schulung zu je 80 €“. Der Steuersatz kommt aus der Vorlage. */
function newPosition(part: string, rates: number[]): Position | { why: string } {
  const how = 'Schreib eine neue Position bitte so: „plus Schulung für 100 €“ oder „plus 2 Stunden Schulung zu je 80 €“.';
  const prices = [...part.matchAll(new RegExp(`${number}\\s*(?:€|euro?(?!\\p{L}))(?:\\s*(?:/|je|pro|die|der|das)\\s*\\p{L}+)?`, 'giu'))], [price] = prices;
  if (!price || prices.length > 1) return { why: `${prices.length > 1 ? 'Das sind mehrere Preise auf einmal.' : 'Für die neue Position fehlt der Preis.'} ${how}` };
  if (/%|prozent/i.test(part)) return { why: `Den Steuersatz übernehme ich aus der Vorlage. ${how}` };
  const [taxPercent, ...others] = rates;
  if (taxPercent === undefined || others.length > 0) return { why: 'In der Vorlage stehen verschiedene Steuersätze. Welcher für die neue Position gilt, weiß ich nicht. Trag sie bitte danach in Lexware ein.' };
  let quantity = 1, unit = 'pauschal';
  let name = part.replace(price[0], ' ').replace(new RegExp(`${number}\\s+(?=(\\p{L}+))(?:(?:Stunden?|Std|Tage?n?|Wochen?|Monate?n?|Stück|Stk|Meter|Kilometer|km|Kilo|kg|Liter|Pakete?)(?!\\p{L}))?`, 'iu'), (_all, n: string, word: string) => {
    quantity = numeral(n);
    if (units.test(word)) unit = single[stem(word)] ?? word;
    else if (quantity !== 1) unit = 'Stück';
    return ' ';
  });
  // „80 € pro Stunde“ ohne Menge meint eine Stunde.
  const per = wordsOf(price[0]).at(-1) ?? '';
  if (unit === 'pauschal' && units.test(per)) unit = single[stem(per)] ?? per;
  name = name.replace(filler, ' ').replace(/[^\p{L}\p{N}\s&/-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!/^\p{L}/u.test(name) || /\d/.test(name) || name.length > 80 || !(quantity > 0)) return { why: `Die neue Position verstehe ich nicht. ${how}` };
  if (quantity !== 1 && !each.test(part)) return { why: `Gilt der Preis für „${name}“ je ${unit} oder für alles zusammen? Schreib bitte „je“ dazu.` };
  return { name: name.charAt(0).toLocaleUpperCase('de') + name.slice(1), quantity, unit, unitCents: Math.round(numeral(price[1]!) * 100), taxPercent };
}

/**
 * Wendet an, was der Nutzer anders haben will als in der Vorlage: Mengen, Preise, Rabatt, gestrichene Positionen.
 * Das macht der Code und kein Modell. Was er nicht sicher einer Position zuordnen kann, nennt er in `why`, statt etwas davon still zu übergehen.
 */
export function changeItems(before: Position[], sentence: string): Changed | { why: string } {
  const found = discountIn(sentence);
  if ('why' in found) return found;
  const { rest, discount } = found, items: (Position | undefined)[] = before.map((i) => ({ ...i })), said: string[] = [], added: Position[] = [];
  /** Positionen, deren Name im Satzteil vorkommt. Die mit den meisten gemeinsamen Wörtern zählen. */
  const named = (part: string): number[] => {
    const words = new Set(wordsOf(part).map(stem)), hits = before.map(({ name }) => wordsOf(name).filter((w) => w.length > 3 && words.has(stem(w))).length), most = Math.max(0, ...hits);
    return most === 0 ? [] : hits.flatMap((n, i) => (n === most ? [i] : []));
  };
  const which = (what: string) => ({ why: `Welche Position ${what}, verstehe ich nicht. Nenn sie bitte so, wie sie in der Vorlage heißt: ${before.map((i) => `„${i.name}“`).join(', ')}.` });

  for (const whole of rest.split(/[;\n]|,(?!\d)|\.(?!\d)|(?<!\p{L})(?:und|aber|sowie|sondern)(?!\p{L})|(?<!^\s*)(?<!\p{L})(?=(?:plus|zusätzlich|außerdem)(?!\p{L}))/iu)) {
    let part = whole;
    if (part.search(more) >= 0) {
      const fresh = newPosition(part.replace(more, ' '), [...new Set(before.map((i) => i.taxPercent))]);
      if ('why' in fresh) return fresh;
      if (named(fresh.name).length > 0) return { why: `„${fresh.name}“ steht schon in der Vorlage. Nenn mir bitte die ganze neue Menge, etwa: aber mit 5 ${before[named(fresh.name)[0]!]!.name}.` };
      added.push(fresh);
      said.push(`Neu: ${fresh.name}`);
      continue;
    }
    if (/(?<!\p{L})(?:mehr|weniger|doppelt|halb|teurer|billiger|günstiger)/iu.test(part)) return { why: 'Nenn mir bitte die neue Menge oder den neuen Preis, nicht den Unterschied.' };
    if (/(?<!\p{L})(?:ohne|außer|weglassen|weg|raus|streich\p{L}*)(?!\p{L})/iu.test(part)) {
      const [at, ...others] = named(part);
      if (at === undefined || others.length > 0) return which('wegfallen soll');
      items[at] = undefined;
      said.push(`Ohne: ${before[at]!.name}`);
      continue;
    }
    if (/%|prozent/i.test(part)) return { why: 'Eine Prozentangabe verstehe ich hier nur als Rabatt, etwa „mit 10 % Rabatt auf alles“.' };
    let price: { cents: number; was?: number } | undefined, amount: { quantity: number; was?: number; word: string } | undefined;
    const isEach = each.test(part), isAll = altogether.test(part), money = `${number}\\s*(?:€|euro?(?!\\p{L}))`;
    const prices: number[] = [];
    let old: number | undefined;
    part = part.replace(new RegExp(`(statt\\s+(?:für\\s+|zu\\s+|je\\s+)*)?${money}`, 'giu'), (_all, instead: string | undefined, n: string) => { const cents = Math.round(numeral(n) * 100); if (instead) old = cents; else prices.push(cents); return ' '; });
    if (prices.length > 1) return { why: 'Nenn mir bitte jeden neuen Preis in einem eigenen Satzteil mit der Position dazu.' };
    if (prices.length === 1) price = { cents: prices[0]!, ...(old === undefined ? {} : { was: old }) };
    // „5 statt 3 Stunden“, „5 Stunden statt 3“ und „statt 3 Stunden 5“ meinen dasselbe.
    let was: number | undefined, unit = '';
    part = part.replace(new RegExp(`statt\\s+${number}(?:\\s+(\\p{L}+))?`, 'iu'), (_all, n: string, word = '') => { was = numeral(n); unit = word; return ` ${word} `; });
    const known = new Set(before.flatMap((i) => [i.unit, ...wordsOf(i.name)]).map(stem));
    for (const m of part.matchAll(new RegExp(`${number}(?:\\s+(\\p{L}+))?`, 'giu'))) {
      const word = m[2] && known.has(stem(m[2])) ? m[2] : was !== undefined && unit ? unit : '';
      // „Ein Angebot“ ist keine Menge.
      if (!word && !/\d/.test(m[1]!) && numeral(m[1]!) === 1) continue;
      // „5 Lampen“ meint nie die Beratung, auch wenn die Vorlage nur eine Position hat.
      if (!word && m[2] && /^\p{Lu}/u.test(m[2])) return which('sich ändert');
      if (amount) return { why: 'Nenn mir bitte jede neue Menge in einem eigenen Satzteil mit der Position dazu.' };
      amount = { quantity: numeral(m[1]!), word, ...(was === undefined ? {} : { was }) };
    }
    if (!price && !amount) {
      if (was !== undefined || old !== undefined) return which('sich ändert');
      if (!/(?<!\p{L})nur(?!\p{L})/iu.test(part)) continue;
      const keep = named(part);
      if (keep.length === 0) return which('bleiben soll');
      items.forEach((item, i) => { if (item && !keep.includes(i)) { items[i] = undefined; said.push(`Ohne: ${item.name}`); } });
      continue;
    }

    const units = new Set(wordsOf(part).map(stem)), byName = named(part), byUnit = before.flatMap((i, at) => (units.has(stem(i.unit)) ? [at] : []));
    const both = byName.filter((i) => byUnit.includes(i)), fits = both.length > 0 ? both : byName.length > 0 ? byName : byUnit.length > 0 ? byUnit : before.length === 1 ? [0] : [];
    const [at, ...others] = fits, item = at === undefined ? undefined : items[at];
    if (at === undefined || others.length > 0 || !item) return which('sich ändert');
    if (amount) {
      const { quantity, was: earlier } = amount;
      if (!(quantity > 0)) return { why: 'Die neue Menge muss größer als null sein.' };
      // Nennt der Nutzer eine andere Einheit als die Vorlage, meint er womöglich etwas anderes.
      const other = wordsOf(part).find((w) => /^(?:stund|std|tag|woch|monat|stueck|stk|meter|kilo|lit)/.test(fold(w)) && stem(w) !== stem(item.unit) && !wordsOf(item.name).some((n) => stem(n) === stem(w)));
      if (other && !isEach) return { why: `„${item.name}“ rechnet die Vorlage in der Einheit ${item.unit} ab, nicht in ${other}.` };
      if (earlier !== undefined && earlier !== item.quantity) return { why: `Bei „${item.name}“ steht in der Vorlage die Menge ${german.format(item.quantity)}, nicht ${german.format(earlier)}.` };
      said.push(`${item.name}: Menge ${german.format(quantity)} statt ${german.format(item.quantity)}`);
      item.quantity = quantity;
    }
    if (price) {
      if (price.was !== undefined && price.was !== item.unitCents) return { why: `Bei „${item.name}“ kostet die Einheit in der Vorlage ${euro(item.unitCents)}, nicht ${euro(price.was)}.` };
      if (item.quantity !== 1 && (isAll || !isEach && price.was === undefined)) return { why: `Gilt der neue Preis für „${item.name}“ je ${item.unit}? Dann schreib bitte „je“ dazu.` };
      said.push(`${item.name}: ${euro(price.cents)} statt ${euro(item.unitCents)}${/^pauschal/i.test(item.unit) ? '' : ` je ${item.unit}`}`);
      item.unitCents = price.cents;
    }
  }

  let total: Discount | undefined;
  if (discount) {
    const { on, whole, ...value } = discount;
    if (on) {
      const [at, ...others] = named(on), item = at === undefined ? undefined : items[at];
      if (!item || others.length > 0) return which('den Rabatt bekommt');
      if (value.percent === undefined) return { why: 'Auf eine einzelne Position geht in Lexware nur ein Rabatt in Prozent.' };
      item.discountPercent = value.percent;
      said.push(`${item.name}: ${german.format(value.percent)} % Rabatt`);
    } else {
      total = value;
      said.push(`Rabatt auf alles: ${value.percent === undefined ? euro(value.cents ?? 0) : `${german.format(value.percent)} %`}`);
    }
  }
  if (said.length === 0) return { why: 'Was anders werden soll, verstehe ich nicht. Sag zum Beispiel: „aber mit 5 Stunden Beratung“ oder „ohne die Anfahrt“.' };
  if (added.length === 0 && items.every((i) => !i)) return { why: 'Dann bliebe keine Position übrig.' };
  return { items, added, ...(total ? { discount: total } : {}), said };
}

/** Was am Ende dasteht, auch bei verschiedenen Steuersätzen. `net` sagt, ob die Preise ohne Steuer gelten. Gerundet wird wie in Lexware: erst der Rabatt, dann die Steuer je Satz. */
export function positionsTotal(items: Position[], net: boolean, discount: Discount = {}): number {
  const sum = items.reduce((t, i) => t + itemCents(i), 0), left = sum - discountCents(items, discount);
  if (sum <= 0 || !net) return Math.max(0, left);
  const at = (rate: number) => items.filter((i) => i.taxPercent === rate).reduce((t, i) => t + itemCents(i), 0);
  return [...new Set(items.map((i) => i.taxPercent))].reduce((t, rate) => t + Math.round((at(rate) * left * rate) / (sum * 100)), left);
}
