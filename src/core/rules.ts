import { isDay } from './period.ts';
/** Worauf eine Regel passt. Alle genannten Bedingungen müssen zutreffen. */
export interface Condition {
  /** Einer dieser Namen steht als ganzes Wort im Namen des Lieferanten: „Telekom“ passt auf „Telekom Deutschland GmbH“. */
  suppliers?: string[];
  /** Bruttobetrag des Belegs, Grenze eingeschlossen. „Unter 10 €“ sind 999 Cent. */
  fromCents?: number;
  toCents?: number;
  /** Eines dieser Wörter steht in der Position. */
  words?: string[];
  /** Der Beleg ist älter als dieser Tag. Nur bei `ask`: Was vorher war, hat vielleicht schon jemand anders gebucht. */
  before?: string;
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

/** Ob für passende Belege eine Überweisung vorbereitet wird, und mit welchem Verwendungszweck. */
export interface TransferRule extends Base { type: 'transfer'; when: Condition; prepare: 'always' | 'never'; /** Mit Platzhaltern wie {Monat} (src/core/transfer.ts). */ purpose?: string; /** Wohin, wenn es nicht auf dem Beleg steht, etwa bei einem Amt. */ iban?: string }

export type Rule = BookRule | AskRule | ExpectRule | TransferRule;

/** Was im Verwendungszweck einer Regel in geschweiften Klammern stehen darf. */
const placeholderNames = ['Monat', 'Jahr', 'Vormonat', 'Jahr des Vormonats', 'Belegnummer', 'Belegdatum', 'Lieferant', 'Steuernummer'] as const as readonly string[];

export const plain = (text: string) => text.normalize('NFC').toLocaleLowerCase('de').replace(/\s+/g, ' ').trim();

/** Die Belegliste von Lexware nennt Personen mit dem Nachnamen zuerst, „Rabe, Zita“. Zum Vergleichen kommt „Zita Rabe“ dazu, denn auch eine Firma kann ein Komma im Namen haben. */
export const bothWays = (name: string): string[] => { const [, last, first] = /^([^,]+), ([^,]+)$/.exec(name) ?? []; return last && first ? [name, `${first} ${last}`] : [name]; };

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

/** Ein Name steht mal kurz, mal ganz da: „Mustertel“ und „Mustertel Telekom GmbH“. Für eine Warnung genügt das, als Beweis nicht. */
export function similarCompany(a: string, b: string): boolean {
  const [x, y] = [companyKey(a), companyKey(b)];
  return x === y || (Math.min(x.length, y.length) >= 4 && (containsName(x, y) || containsName(y, x)));
}

/** Damit der Text in einem Suchmuster nur für sich selbst steht. */
export const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** In Viererblöcken, so wie sie auf der Rechnung steht. */
export const groupIban = (iban: string) => iban.replace(/(.{4})(?=.)/g, '$1 ');

export const bareIban = (iban: string): string => iban.replace(/\s/g, '').toUpperCase();

export function validIban(iban: string): boolean {
  const plain = bareIban(iban);
  if (!/^[A-Z]{2}\d{2}[A-Z\d]{11,30}$/.test(plain) || (plain.startsWith('DE') && !/^DE\d{20}$/.test(plain))) return false;
  const digits = (plain.slice(4) + plain.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  return BigInt(digits) % 97n === 1n;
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
  if (rule.type !== 'book' && rule.type !== 'ask' && rule.type !== 'transfer') return fail('unbekannte Art.');

  const given = object(rule.when, 'Bedingung');
  onlyKeys(given, ['suppliers', 'fromCents', 'toCents', 'words', ...(rule.type === 'ask' ? ['before'] : [])]);
  const when: Condition = {};
  if (given.suppliers !== undefined) when.suppliers = names(given.suppliers, 'Lieferant');
  if (given.words !== undefined) when.words = names(given.words, 'Wort');
  if (given.fromCents !== undefined) when.fromCents = whole(given.fromCents, 'Untergrenze', 0, 1e12);
  if (given.toCents !== undefined) when.toCents = whole(given.toCents, 'Obergrenze', 0, 1e12);
  if (given.before !== undefined) when.before = isDay(given.before) ? given.before : fail('der Tag ist kein gültiges Datum.');
  if (Object.keys(when).length === 0) fail('ohne Bedingung würde sie auf jeden Beleg passen.');
  if ((when.fromCents ?? 0) > (when.toCents ?? Infinity)) fail('die Untergrenze liegt über der Obergrenze.');

  if (rule.type === 'ask') {
    onlyKeys(rule, ['type', 'name', 'text', 'when']);
    return { type: 'ask', ...base, when };
  }
  if (rule.type === 'transfer') {
    onlyKeys(rule, ['type', 'name', 'text', 'when', 'prepare', 'purpose', 'iban']);
    if (rule.prepare !== 'always' && rule.prepare !== 'never') return fail('es fehlt, ob die Überweisung immer oder nie vorbereitet wird.');
    if (!when.suppliers && !when.words) fail('eine Überweisung braucht einen Empfänger oder ein Wort, ein Betrag allein genügt nicht.');
    if (rule.prepare === 'never' && (rule.purpose !== undefined || rule.iban !== undefined)) fail('ohne Überweisung gibt es keinen Verwendungszweck und keine IBAN.');
    const purpose = rule.purpose === undefined ? undefined : string(rule.purpose, 'Verwendungszweck');
    const unknown = [...purpose?.matchAll(/\{([^{}]*)\}/g) ?? []].map((m) => m[1]!).filter((p) => !placeholderNames.includes(p));
    if (unknown.length > 0) fail(`den Platzhalter {${unknown[0]}} gibt es nicht. Möglich sind ${placeholderNames.map((p) => `{${p}}`).join(', ')}.`);
    const iban = rule.iban === undefined ? undefined : bareIban(string(rule.iban, 'IBAN'));
    if (iban !== undefined && !validIban(iban)) fail('die IBAN stimmt nicht.');
    return { type: 'transfer', ...base, when, prepare: rule.prepare, ...(purpose ? { purpose } : {}), ...(iban ? { iban } : {}) };
  }
  onlyKeys(rule, ['type', 'name', 'text', 'when', 'category', 'contact', 'autonomous']);
  if (typeof rule.autonomous !== 'boolean') fail('es fehlt, ob sie selbstständig buchen darf.');
  if (!when.suppliers && !when.words) fail('eine Kategorie braucht einen Lieferanten oder ein Wort, ein Betrag allein genügt nicht.');
  return {
    type: 'book', ...base, when, category: string(rule.category, 'Kategorie'), autonomous: rule.autonomous as boolean,
    ...(rule.contact !== undefined ? { contact: string(rule.contact, 'Sammelkontakt') } : {}),
  };
}
