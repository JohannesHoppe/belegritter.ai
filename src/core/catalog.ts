import type { Rule } from './rules.ts';

/**
 * Mitgelieferte Regeln.
 * - `on`: gilt von Anfang an, weil kaum jemand widersprechen würde. Die ersten Belege eines Lieferanten legt der Harness trotzdem vor.
 * - `offered`: Geschmackssache oder abhängig vom Betrieb. Der Nutzer schaltet sie ein.
 */
export interface CatalogEntry { group: string; state: 'on' | 'offered'; why: string; rule: Rule }

/** Wie Nutzer eine Kategorie nennen, deren Name in Lexware das Wort nicht enthält. */
export const categoryWords: [RegExp, string][] = [
  [/tank|sprit|benzin|diesel/i, 'Kraftstoff'],
  [/telefon|handy/i, 'Telekommunikation'],
  [/restaurant|gesch[aä]ftsessen/i, 'Bewirtung'],
];
export const fuelStations = ['Tankstelle', 'Aral', 'Shell', 'Esso', 'TotalEnergies', 'JET', 'Agip', 'Eni', 'Avia', 'Star', 'HEM', 'OMV'];
const fuels = ['Diesel', 'Super E5', 'Super E10', 'Super 95', 'Super Plus', 'AdBlue'];

const always = (group: string, name: string, suppliers: string[], category: string, words?: string[]): CatalogEntry => ({
  group, state: 'on', why: 'So gut wie immer richtig.',
  rule: { type: 'book', name, text: `${name} ist immer ${category}.`, when: { suppliers, ...(words ? { words } : {}) }, category, autonomous: true },
});

export const catalog: CatalogEntry[] = [
  always('Büro', 'Telefon und Internet', ['Telekom', 'Vodafone', '1&1 Telecom', 'Telefónica', 'congstar', 'freenet'], 'Telekommunikation'),
  always('Büro', 'Briefporto', ['Deutsche Post'], 'Porto'),
  always('Unterwegs', 'Bahnfahrkarte', ['DB Fernverkehr', 'DB Vertrieb', 'Deutsche Bahn'], 'Bahn-/Flugticket, Mietwagen'),
  always('Unterwegs', 'Kraftstoff', fuelStations, 'Kraftstoff/Ladestrom', fuels),

  { group: 'Unterwegs', state: 'offered', why: 'Spart es, jede Tankstelle einzeln als Lieferanten anzulegen. Größere Beträge laufen weiter über den echten Lieferanten.',
    rule: { type: 'book', name: 'Tanken als Sammelkontakt', text: 'Tankquittungen bis 250 € kommen alle unter den Sammelkontakt Tanken.', when: { suppliers: fuelStations, words: fuels, toCents: 25000 }, category: 'Kraftstoff/Ladestrom', contact: 'Tanken', autonomous: false } },
  { group: 'Unterwegs', state: 'offered', why: 'Kaffee, Brötchen und Zeitschrift sind selten betrieblich.',
    rule: { type: 'book', name: 'Kleinkram von der Tankstelle', text: 'Tankstellenquittungen unter 10 € sind immer privat.', when: { suppliers: fuelStations, toCents: 999 }, category: 'Privatentnahmen', autonomous: false } },
  { group: 'Vorlegen', state: 'offered', why: 'Bei Onlinehändlern liegt Betriebliches neben Privatem.',
    rule: { type: 'ask', name: 'Größere Amazon-Bestellungen', text: 'Amazon über 100 € nicht automatisch buchen, sondern mir vorlegen.', when: { suppliers: ['Amazon'], fromCents: 10001 } } },
  { group: 'Vorlegen', state: 'offered', why: 'Große Beträge lohnen immer einen Blick.',
    rule: { type: 'ask', name: 'Alles über 1.000 €', text: 'Belege über 1.000 € will ich immer selbst sehen.', when: { fromCents: 100001 } } },
  { group: 'Vorlegen', state: 'offered', why: 'Geräte und Möbel gehören je nach Preis ins Anlagevermögen statt in die laufenden Kosten.',
    rule: { type: 'ask', name: 'Anschaffungen', text: 'Computer, Telefone, Kameras und Möbel legst du mir vor.', when: { words: ['Notebook', 'Laptop', 'MacBook', 'Smartphone', 'iPhone', 'Tablet', 'Monitor', 'Kamera', 'Schreibtisch', 'Bürostuhl'] } } },
  { group: 'Vorlegen', state: 'offered', why: 'Fehlen Anlass und Teilnehmer auf dem Beleg, frage ich danach und schreibe sie in Lexware dazu.',
    rule: { type: 'book', name: 'Geschäftsessen', text: 'Restaurants sind Geschäftsessen. Frag mich jedes Mal vorher.', category: 'Bewirtungskosten (mit Geschäftspartnern)', autonomous: false, when: { suppliers: ['Restaurant', 'Ristorante', 'Gasthaus', 'Gasthof', 'Pizzeria', 'Trattoria', 'Bistro'] } } },
  { group: 'Vorlegen', state: 'offered', why: 'Versicherungen können betrieblich oder privat sein.',
    rule: { type: 'ask', name: 'Versicherungen', text: 'Bei Versicherungen fragst du mich, ob sie betrieblich oder privat sind.', when: { suppliers: ['Versicherung', 'Versicherungen', 'Versicherungs AG'] } } },
  { group: 'Fristen', state: 'offered', why: 'Passt, wenn du deine Voranmeldung jeden Monat ohne Dauerfristverlängerung abgibst. Sonst pass den Tag an.',
    rule: { type: 'expect', name: 'Finanzamt', text: 'Die Umsatzsteuer muss spätestens am 10. des Monats ans Finanzamt überwiesen sein.', payees: ['Finanzamt'], dueDay: 10 } },
];
