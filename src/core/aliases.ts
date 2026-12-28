import { plain } from './rules.ts';

/** Nachnamen, die kleingeschrieben ein gewöhnliches Wort sind. Bei „Zeig mir kurz“ ist niemand gemeint. */
const everyday = new Set(['kurz', 'lang', 'klein', 'groß', 'gross', 'jung', 'alt', 'neu', 'weiß', 'weiss', 'schwarz', 'braun', 'grün', 'blau', 'roth', 'reich', 'stark', 'schön', 'wild', 'frei', 'frisch', 'ernst', 'gut', 'hart', 'fein', 'still', 'recht', 'bald', 'klar', 'heute', 'morgen', 'sauer', 'fröhlich', 'fromm']);

/** Eine Person aus den Kontakten. */
export interface Known { name: string; /** Kürzere Formen, unter denen er auch vorkommt. */ also?: string[] }

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nobility = String.raw`(?:(?:von|vom|van|de|der|den|zu|zur)\s+)*`;
const person = new RegExp(String.raw`(?<!\p{L})(Herrn?|Frau|Familie|Eheleute|Ehepaar)\s+((?:(?:Dr|Prof|Dipl|Ing|Mag|med|dent|vet|jur|rer|nat|phil|habil)\.(?:-\p{L}+\.?)?\s*)*${nobility}(?:\p{Lu}\.\s*)*\p{Lu}[\p{L}'-]+(?:\s+${nobility}\p{Lu}[\p{L}'-]+)?)`, 'gu');
/** Was auch ohne Kontaktliste erkennbar zu jemandem gehört. Belege nennt es nie, damit Rechnungsnummern stehen bleiben. */
const traces: [string, RegExp][] = [
  ['Mail', /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu],
  // Zuerst das Konto, denn dessen letzte Ziffern sehen aus wie eine Telefonnummer.
  ['Konto', /\b[Dd][Ee]\d{2}(?:\s?\d{4}){4}\s?\d{2}\b/g],
  ['Konto', /\b[A-Z]{2}\d{2}(?:\s?[A-Z\d]{4}){3,7}(?:\s?[A-Z\d]{1,3})?\b/g],
  ['Telefon', /(?<![\p{L}\d])\(0\d{1,5}\)\s?[/–-]?\s?\d(?:[\s/-]?\d){3,}|(?<![\p{L}\d.,/-])0\d{2,5}(?:\.\d{5,}|\s?–\s?\d{5,})(?![\d.,]*\d)/gu],
  ['Telefon', /(?<![\p{L}\d.,/-])(?=(?:\+|0)(?:[\s/()-]*\d){6})(?:(?:\+|00)\d[\d\s/()-]{7,}\d|0\d{9,12}|0\d{1,5}\s?[/-]?\s?\d[\d-]*(?:\s\d+)*)(?![\d.,]*\d)/gu],
];

/**
 * Tauscht Namen von Personen gegen Platzhalter, bevor ein Text den Rechner verlässt, und danach zurück. Für ein Gespräch bleibt jeder Platzhalter gleich, sonst hielte das Modell einen Kunden für zwei. Firmennamen bleiben stehen, ohne sie könnte kein Modell mitdenken.
 * Er kennt nur Namen, die er mit `learn` bekommen hat, und wer hinter „Herr“, „Frau“ oder „Familie“ steht.
 */
export class Aliases {
  readonly #byName = new Map<string, string>();
  readonly #byAlias = new Map<string, string>();
  readonly #known = new Map<string, Known>();
  #forms: { form: RegExp; name: string }[] = [];

  /** Wer schon einmal ersetzt wurde. Das Gespräch geht später noch einmal hinaus, auch wenn die Zahlung dazu dann nicht geladen ist. */
  get people(): Known[] { return [...this.#byAlias].flatMap(([alias, name]) => (alias.startsWith('[Person ') ? [this.#known.get(name) ?? { name }] : [])); }

  /** Nimmt Personen auf und vergisst keine. Wer schon einen Platzhalter hat, behält ihn. */
  learn(contacts: readonly Known[]): void {
    for (const contact of contacts) this.#known.set(contact.name, contact);
    const all = [...this.#known.values()], owners = new Map<string, Set<string>>();
    for (const { name, also = [] } of all) for (const f of also) owners.set(plain(f), (owners.get(plain(f)) ?? new Set()).add(name));
    // Heißen zwei so, steht der Platzhalter für das geschriebene Wort. Sonst bekäme Hans Müller die Rechnung von Eva Müller.
    const meant = (f: string, name: string) => (f !== name && (owners.get(plain(f))!.size > 1 || this.#known.has(f)) ? f : name);
    const forms = all.flatMap(({ name, also = [] }) => [name, ...also].filter((f) => f.trim().length >= 3).map((f) => ({ f: f.trim(), name: meant(f, name) })));
    // Der längste zuerst, sonst bliebe von „Zita Amboss“ der Vorname stehen.
    this.#forms = forms.sort((a, b) => b.f.length - a.f.length).map(({ f, name }) => ({ name, form: new RegExp(`(?<![\\p{L}\\p{N}])${escaped(f).replace(/\s+/g, '\\s+')}(?=s?(?![\\p{L}\\p{N}]))`, everyday.has(f.toLowerCase()) ? 'gu' : 'giu') }));
  }

  #alias(kind: string, name: string): string {
    const key = `${kind} ${plain(name)}`, known = this.#byName.get(key);
    if (known) return known;
    const alias = `[${kind} ${[...this.#byAlias.keys()].filter((a) => a.startsWith(`[${kind} `)).length + 1}]`;
    this.#byName.set(key, alias);
    this.#byAlias.set(alias, name);
    return alias;
  }

  hide(text: string): string {
    let hidden = text;
    for (const [kind, pattern] of traces) hidden = hidden.replace(pattern, (found) => this.#alias(kind, found));
    for (const { form, name } of this.#forms) hidden = hidden.replace(form, () => this.#alias('Person', name));
    return hidden.replace(person, (_all, title: string, name: string) => `${title} ${this.#alias('Person', name)}`);
  }

  /** Setzt die Namen in den Angaben für ein Werkzeug ein. Ohne Klammern zählt nur, was allein steht: „Schulung Person 1“ kann genau so gemeint sein. */
  fill(text: string): string {
    return /^\s*(?:Person|Mail|Telefon|Konto) \d+\s*$/u.test(text) ? this.show(text) : text.replace(/\[(?:Person|Mail|Telefon|Konto) \d+\]/gu, (alias) => this.#byAlias.get(alias) ?? alias);
  }

  /** Setzt die Namen wieder ein. Kleinigkeiten verändert ein Modell gern, etwa die Klammern. */
  show(text: string): string {
    return text.replace(/\[?(?<!\p{L})(Person|Mail|Telefon|Konto) (\d+)(?!\d)\]?/gu, (all, kind: string, n: string) => this.#byAlias.get(`[${kind} ${n}]`) ?? all);
  }
}
