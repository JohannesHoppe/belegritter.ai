import { euro } from './decide.ts';
import { count } from './words.ts';

const german = (value: number | string) => String(value).replace('.', ',');
const money = (value: number | string) => euro(Math.round(Number(value) * 100));
const percent = (value: number | string) => `${german(value)} %`;
const days = (value: number | string) => count(Number(value), 'Tag', 'Tage');
/** Angaben, bei denen eine erfundene Zahl Geld kostet oder einen Fremden erreicht. */
const watched: Record<string, [label: string, show: (value: number | string) => string]> = {
  mit7Prozent: ['Einnahmen mit 7 %', money], mit19Prozent: ['Einnahmen mit 19 %', money], ohneSteuersatz: ['Einnahmen', money], trinkgeldMitarbeiter: ['Trinkgeld', money],
  betrag: ['Betrag', money], preisJeEinheit: ['Preis', money], gebuehr: ['Gebühr', money], privat: ['Privater Anteil', money], zinsen: ['Zinsen', money], abEuro: ['Grenze', money], bisEuro: ['Grenze', money],
  prozent: ['Anteil', percent], rabattProzent: ['Rabatt', percent], steuerProzent: ['Steuersatz', percent], wert: ['Rabatt', german],
  zahlungsziel: ['Zahlungsziel', days],
  tage: ['Frist für Skonto', days],
  stundenWeg: ['Abwesenheit', (v) => count(Number(v), 'Stunde', 'Stunden')],
  kilometer: ['Strecke', (v) => `${german(v)} km`], menge: ['Menge', german],
  email: ['E-Mail-Adresse', String], telefon: ['Telefon', String], iban: ['IBAN', String], plz: ['Postleitzahl', String],
};
export const watchedFields = Object.keys(watched);

/** Zahlen in Worten. Welche genau, rechnet niemand nach: Steht eine da, gilt jede Zahl als genannt, denn eine falsche Warnung macht die richtigen wertlos. */
const parts = /^(?:ein|zwei|zwo|drei|vier|fünf|sech|sieb|acht|neun|s|en|und|zehn|elf|zwölf|zwan|zig|ßig|ssig|hundert|tausend|halb|dutzend)+$/i;
const large = /zehn|elf|zwölf|zig|ßig|ssig|hundert|tausend|einhalb|dutzend/i;
const spelled = (text: string) => (text.match(/\p{L}+/gu) ?? []).some((word) => large.test(word) && parts.test(word));
const small = ['', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'];

/** Was im Gespräch und in Ergebnissen vorkam. */
export class Heard {
  #text = '';
  /** Der Nutzer hat eine größere Zahl in Worten genannt. */
  #any = false;
  readonly #numbers = new Set<number>();

  /** `byUser`: Nur bei ihm zählen auch Zahlen in Worten. */
  add(text: string, byUser = false): void {
    this.#text += `\n${text.toLowerCase()}`;
    // Deutsch geschrieben und wie in Daten: 1.200,50 und 1200.5.
    for (const [found] of text.matchAll(/\d+(?:[.,]\d+)*/g)) {
      this.#numbers.add(Number(found.replaceAll('.', '').replace(',', '.')));
      this.#numbers.add(Number(found.replaceAll(',', '')));
    }
    if (byUser && spelled(text)) this.#any = true;
    if (byUser) for (const [n, word] of small.entries()) if (word && new RegExp(`(?<!\\p{L})${word}(?:e[nrsm]?)?(?!\\p{L})`, 'iu').test(text)) this.#numbers.add(n);
  }

  has(value: number | string): boolean {
    if (typeof value === 'number') return this.#any || this.#numbers.has(value);
    const wanted = value.toLowerCase().trim();
    if (this.#text.includes(wanted)) return true;
    // Telefon und IBAN schreibt jeder mit anderen Lücken.
    const tight = (text: string) => text.replace(/[\s()/-]/g, '');
    return !wanted.includes('@') && tight(this.#text).includes(tight(wanted));
  }
}

/** Angaben für ein Werkzeug, die weder im Gespräch noch in einem Ergebnis vorkamen. Der Nutzer liest sie in der Frage und merkt, was die KI sich selbst dazugedacht hat. */
export function unheard(input: unknown, heard: Heard): string[] {
  const found = new Set<string>();
  const walk = (value: unknown, key: string): void => {
    if (Array.isArray(value)) return value.forEach((v) => walk(v, key));
    if (value !== null && typeof value === 'object') return Object.entries(value).forEach(([k, v]) => walk(v, k));
    const field = Object.hasOwn(watched, key) ? watched[key] : undefined;
    // Leer, 0 und eine einzelne Einheit heißen: dazu gibt es nichts zu sagen. Manche Modelle schreiben für leer zwei Anführungszeichen.
    if (!field || (typeof value === 'string' && !/[\p{L}\d]/u.test(value)) || value === 0 || (key === 'menge' && value === 1) || (typeof value !== 'number' && typeof value !== 'string')) return;
    if (!heard.has(value)) found.add(`${field[0]} ${field[1](value)}`);
  };
  walk(input, '');
  return [...found];
}
