/** Worauf eine Regel passt. Alle genannten Bedingungen müssen zutreffen. */
export interface Condition {
  /** Einer dieser Namen steht als ganzes Wort im Namen des Lieferanten: „Telekom“ passt auf „Telekom Deutschland GmbH“. */
  suppliers?: string[];
  /** Bruttobetrag des Belegs, Grenze eingeschlossen. „Unter 10 €“ sind 999 Cent. */
  fromCents?: number;
  toCents?: number;
  /** Eines dieser Wörter steht in der Position. */
  words?: string[];
}

interface Base {
  name: string;
  /** Der Satz des Nutzers oder eine Fassung, der er zugestimmt hat. Er gilt; der Rest der Regel ist seine geprüfte Übersetzung. */
  text: string;
}

/** Belege, die passen, bekommen diese Kategorie. */
export interface BookRule extends Base { type: 'book'; when: Condition; category: string; /** Sammelkontakt, unter dem gebucht wird, statt den Lieferanten einzeln anzulegen. */ contact?: string; /** Ohne Freigabe des Nutzers wird jeder Treffer gezeigt. */ autonomous: boolean }
/** Belege, die passen, werden immer vorgelegt, gleich was andere Regeln sagen. */
export interface AskRule extends Base { type: 'ask'; when: Condition }
/** Jeden Monat muss bis zu diesem Tag eine Zahlung an diesen Empfänger gegangen sein. */
export interface ExpectRule extends Base { type: 'expect'; payees: string[]; dueDay: number }

export type Rule = BookRule | AskRule | ExpectRule;

export const plain = (text: string) => text.normalize('NFC').toLocaleLowerCase('de').replace(/\s+/g, ' ').trim();

/** Banken schreiben Umlaute oft aus. */
export const fold = (text: string) => plain(text).replace(/[äöüß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c]!);

/** Privates am Beleg oder Umsatz. Nur dafür braucht eine Zahlung keinen Beleg. */
export const isPrivate = (category: string) => /^privat(entnahmen?)?$/.test(plain(category));

export function containsName(full: string, name: string): boolean {
  const words = (s: string) => ` ${fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  return words(name).trim() !== '' && words(full).includes(words(name));
}

/** „Muster GmbH“ und „Muster“ sind vermutlich dieselbe Firma. */
export function companyKey(name: string): string {
  const words = plain(name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return words.replace(/(?: (?:gmbh|mbh|co|kg|ag|ug|haftungsbeschränkt|ohg|gbr|e k|ek|e v|ev|se|inc|ltd))+$/, '');
}

/** Ein Name steht mal kurz, mal ganz da: „Turmfunk“ und „Turmfunk Telekom GmbH“. Für eine Warnung genügt das, als Beweis nicht. */
export function similarCompany(a: string, b: string): boolean {
  const [x, y] = [companyKey(a), companyKey(b)];
  return x === y || (Math.min(x.length, y.length) >= 4 && (containsName(x, y) || containsName(y, x)));
}

/** Eine Regel kommt vom Nutzer oder von einem Modell. Was unklar ist, wird abgelehnt, denn eine halb verstandene Regel bucht falsch. */
export function checkRule(value: unknown): Rule {
  const fail = (message: string): never => { throw new Error(`Regel nicht verstanden: ${message}`); };
  const object = (v: unknown, what: string): Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : fail(`${what} fehlt.`);
  const onlyKeys = (o: Record<string, unknown>, keys: string[]) => {
    const extra = Object.keys(o).filter((k) => !keys.includes(k));
    if (extra.length > 0) fail(`unbekannte Angabe ${extra.join(', ')}.`);
  };
  const string = (v: unknown, what: string) => typeof v === 'string' && v.trim() !== '' ? v.trim() : fail(`${what} fehlt.`);
  const names = (v: unknown, what: string) =>
    Array.isArray(v) && v.length > 0 && v.every((n) => typeof n === 'string' && /[\p{L}\p{N}]/u.test(n)) ? v.map((n: string) => n.trim()) : fail(`${what} fehlt.`);
  const whole = (v: unknown, what: string, min: number, max: number) =>
    Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? v as number : fail(`${what} ist keine gültige Zahl.`);

  const rule = object(value, 'Regel');
  const base = { name: string(rule.name, 'Name'), text: string(rule.text, 'Satz des Nutzers') };

  if (rule.type === 'expect') {
    onlyKeys(rule, ['type', 'name', 'text', 'payees', 'dueDay']);
    return { type: 'expect', ...base, payees: names(rule.payees, 'Empfänger'), dueDay: whole(rule.dueDay, 'Stichtag', 1, 31) };
  }
  if (rule.type !== 'book' && rule.type !== 'ask') return fail('unbekannte Art.');

  const given = object(rule.when, 'Bedingung');
  onlyKeys(given, ['suppliers', 'fromCents', 'toCents', 'words']);
  const when: Condition = {};
  if (given.suppliers !== undefined) when.suppliers = names(given.suppliers, 'Lieferant');
  if (given.words !== undefined) when.words = names(given.words, 'Wort');
  if (given.fromCents !== undefined) when.fromCents = whole(given.fromCents, 'Untergrenze', 0, 1e12);
  if (given.toCents !== undefined) when.toCents = whole(given.toCents, 'Obergrenze', 0, 1e12);
  if (Object.keys(when).length === 0) fail('ohne Bedingung würde sie auf jeden Beleg passen.');
  if ((when.fromCents ?? 0) > (when.toCents ?? Infinity)) fail('die Untergrenze liegt über der Obergrenze.');

  if (rule.type === 'ask') {
    onlyKeys(rule, ['type', 'name', 'text', 'when']);
    return { type: 'ask', ...base, when };
  }
  onlyKeys(rule, ['type', 'name', 'text', 'when', 'category', 'contact', 'autonomous']);
  if (typeof rule.autonomous !== 'boolean') fail('es fehlt, ob sie selbstständig buchen darf.');
  if (!when.suppliers && !when.words) fail('eine Kategorie braucht einen Lieferanten oder ein Wort, ein Betrag allein genügt nicht.');
  return {
    type: 'book', ...base, when, category: string(rule.category, 'Kategorie'), autonomous: rule.autonomous as boolean,
    ...(rule.contact !== undefined ? { contact: string(rule.contact, 'Sammelkontakt') } : {}),
  };
}
