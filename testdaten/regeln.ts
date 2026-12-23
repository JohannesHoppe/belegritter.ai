import type { Rule } from '../src/core/rules.ts';

const book = (name: string, text: string, supplier: string, category: string, more: { fromCents?: number; words?: string[] } = {}): Rule =>
  ({ type: 'book', name, text, when: { suppliers: [supplier], ...more }, category, autonomous: true });

/** Die Regeln des Übungsbetriebs. Die Kategorien heißen wie in Lexware Office. */
export const rules: Rule[] = [
  book('Telefon', 'Rechnungen von Turmfunk sind immer Telekommunikation.', 'Turmfunk', 'Telekommunikation'),
  book('Laufende Buchführung', 'Das Steuerbüro rechnet jeden Monat die Buchführung ab.', 'Steuerbüro Federkiel', 'Buchführungskosten'),
  book('Jahresabschluss', 'Eine sehr große Rechnung vom Steuerbüro ist der Jahresabschluss.', 'Steuerbüro Federkiel', 'Abschluss- und Prüfungskosten', { fromCents: 100000 }),
  book('Tanken', 'Diesel ist für den Firmenwagen.', 'Tankstelle', 'Kraftstoff/Ladestrom', { words: ['Diesel', 'AdBlue'] }),
  book('Kleinigkeiten an der Tankstelle', 'Kaffee und Brötchen von der Tankstelle sind privat.', 'Tankstelle', 'Privat', { words: ['Kaffee', 'Brötchen'] }),
  book('Material', 'Der Großhandel liefert Material.', 'Drachenfels', 'Materialeinkauf'),
  book('Fachbücher', 'Bücher vom Großhandel sind Fachliteratur.', 'Drachenfels', 'Zeitschriften/Bücher', { words: ['Fachbuch'] }),
];
