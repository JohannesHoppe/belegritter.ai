import { plain } from './rules.ts';

/** Eine Person aus den Kontakten. */
export interface Known { name: string; /** Kürzere Formen, unter denen er auch vorkommt. */ also?: string[] }

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const person = /(?<!\p{L})(Herrn?|Frau)\s+((?:Dr\.\s+|Prof\.\s+)*\p{Lu}[\p{L}'-]+(?:\s+\p{Lu}[\p{L}'-]+)?)/gu;
/** Was auch ohne Kontaktliste erkennbar zu jemandem gehört. Belege nennt es nie, damit Rechnungsnummern stehen bleiben. */
const traces: [string, RegExp][] = [
  ['Mail', /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu],
  ['Telefon', /(?<![\p{L}\d.,/-])(?=(?:\+|0)(?:[\s/()-]*\d){6})(?:(?:\+|00)\d[\d\s/()-]{7,}\d|0\d{9,12}|0\d{1,5}\s?[/-]?\s?\d[\d-]*(?:\s\d+)*)(?![\d.,]*\d)/gu],
  ['Konto', /\b[A-Z]{2}\d{2}(?:\s?[A-Z\d]{4}){3,7}(?:\s?[A-Z\d]{1,3})?\b/g],
];

/**
 * Tauscht Namen von Personen gegen Platzhalter, bevor ein Text den Rechner verlässt, und danach zurück. Für ein Gespräch bleibt jeder Platzhalter gleich, sonst hielte das Modell einen Kunden für zwei. Firmennamen bleiben stehen, ohne sie könnte kein Modell mitdenken.
 * Namen, die weder in den Kontakten noch hinter „Herr“ oder „Frau“ stehen, erkennt der Code nicht.
 */
export class Aliases {
  readonly #byName = new Map<string, string>();
  readonly #byAlias = new Map<string, string>();
  #forms: { form: RegExp; name: string }[] = [];

  /** Nimmt die Kontakte auf. Wer schon einen Platzhalter hat, behält ihn. */
  learn(contacts: readonly Known[]): void {
    const forms = contacts.flatMap(({ name, also = [] }) => [name, ...also].filter((f) => f.trim().length >= 3).map((f) => ({ f: f.trim(), name })));
    // Der längste zuerst, sonst bliebe von „Zita Amboss“ der Vorname stehen.
    this.#forms = forms.sort((a, b) => b.f.length - a.f.length).map(({ f, name }) => ({ name, form: new RegExp(`(?<![\\p{L}\\p{N}])${escaped(f).replace(/\s+/g, '\\s+')}(?=s?(?![\\p{L}\\p{N}]))`, 'giu') }));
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
