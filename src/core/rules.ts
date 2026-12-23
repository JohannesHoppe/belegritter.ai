/** Eine Regel des Nutzers: sein Satz in Klartext und die Bedingungen, nach denen der Kern sie ohne KI anwendet. */
export interface Rule {
  name: string;
  text: string;
  supplier: string;
  category: string;
  /** Nur Regeln, die der Nutzer freigegeben hat, dürfen ohne Rückfrage buchen. */
  autonomous: boolean;
  /** Bruttobetrag des Belegs, Grenze eingeschlossen. */
  fromCents?: number;
  toCents?: number;
  /** Die Regel gilt nur für Positionen, in denen eines dieser Wörter vorkommt. */
  words?: string[];
}

const fields = ['Lieferant', 'Kategorie', 'Selbstständig', 'Ab', 'Bis', 'Wörter'];

/** Versteht deutsche Beträge wie „1.000 €“ und „14,80 €“. Alles andere ist ein Fehler, denn „1.5“ wäre mehrdeutig. */
export function parseEuro(value: string): number {
  const match = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?\s*(?:€|EUR)?$/.exec(value.trim());
  if (!match) throw new Error(`Betrag nicht verstanden: „${value}“`);
  return Number(match[1]!.replaceAll('.', '')) * 100 + Number(match[2] ?? 0);
}

/** Bricht bei allem Unklaren ab: Eine halb verstandene Regel würde falsch buchen. */
export function parseRules(source: string): Rule[] {
  const [intro, ...sections] = source.normalize('NFC').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n').split(/^# /m);
  if (intro!.trim() !== '') throw new Error('Vor der ersten Überschrift steht Text. Jede Regel beginnt mit „# Name“.');
  const rules = sections.map(parseRule);
  const names = new Set<string>();
  for (const { name } of rules) {
    if (names.has(name)) throw new Error(`Regel „${name}“ gibt es zweimal.`);
    names.add(name);
  }
  return rules;
}

function parseRule(section: string): Rule {
  const [title, ...lines] = section.split('\n');
  const name = title!.trim();
  const fail = (message: string): never => { throw new Error(`Regel „${name}“: ${message}`); };
  if (name === '') fail('Der Name fehlt.');

  const values = new Map<string, string>();
  const text: string[] = [];
  for (const line of lines) {
    const match = /^([\p{L}]+):\s*(.*)$/u.exec(line.trim());
    if (!match) { text.push(line.trim()); continue; }
    const [, key, value] = match as unknown as [string, string, string];
    if (!fields.includes(key)) fail(`„${key}“ ist kein bekanntes Feld.`);
    if (values.has(key)) fail(`„${key}“ steht zweimal da.`);
    if (value.trim() === '') fail(`„${key}“ ist leer.`);
    values.set(key, value.trim());
  }
  const required = (key: string) => values.get(key) ?? fail(`„${key}“ fehlt.`);
  const amount = (key: string) => {
    const value = values.get(key);
    if (value === undefined) return undefined;
    try { return parseEuro(value); } catch (error) { return fail((error as Error).message); }
  };

  const autonomous = values.get('Selbstständig') ?? 'nein';
  if (autonomous !== 'ja' && autonomous !== 'nein') fail('„Selbstständig“ ist entweder ja oder nein.');
  const rule: Rule = {
    name, text: text.join('\n').trim(), supplier: required('Lieferant'), category: required('Kategorie'), autonomous: autonomous === 'ja',
  };
  const from = amount('Ab');
  const to = amount('Bis');
  if (from !== undefined) rule.fromCents = from;
  if (to !== undefined) rule.toCents = to;
  if (from !== undefined && to !== undefined && from > to) fail('„Ab“ ist größer als „Bis“.');
  const words = values.get('Wörter');
  if (words !== undefined) {
    rule.words = words.split(',').map((w) => w.trim());
    if (rule.words.includes('')) fail('In „Wörter“ steht ein leeres Wort.');
  }
  return rule;
}
