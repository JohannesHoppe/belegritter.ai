import { german } from './day.ts';

/** Eine Bewegung auf einem Bankkonto. Abbuchungen sind negativ. */
export interface BankLine { /** JJJJ-MM-TT */ date: string; name: string; purpose: string; cents: number }

export const bankColumns = ['Buchungsdatum', 'Auftraggeber / Empfänger', 'Verwendungszweck', 'Betrag'];
/** Ältere Umsätze nimmt Lexware nicht an. */
const oldest = '2014-01-01';

/**
 * Liest einen von Hand getippten Umsatz, etwa „05.11.2026; Turmfunk; Rechnung 0815; -39,90“.
 * Das Vorzeichen ist Pflicht: Eine Abbuchung, die als Einnahme in Lexware landet, lässt sich dort nur noch ausblenden.
 */
export function parseBankLine(line: string, today: string): BankLine {
  const parts = line.split(';').map((p) => p.replace(/\s+/g, ' ').trim());
  if (parts.length !== 4) throw new Error(`Ein Umsatz hat vier Angaben mit Strichpunkt dazwischen: Datum; Name; Verwendungszweck; Betrag. Gelesen habe ich: ${line.trim()}`);
  const [date, name, purpose, amount] = parts as [string, string, string, string];
  const day = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(date);
  const iso = day ? `${day[3]}-${day[2]}-${day[1]}` : '';
  if (!iso || Number.isNaN(Date.parse(iso)) || new Date(iso).toISOString().slice(0, 10) !== iso) throw new Error(`„${date}“ ist kein Datum wie 05.11.2026.`);
  if (iso < oldest) throw new Error('Umsätze vor dem 01.01.2014 nimmt Lexware nicht an.');
  if (iso > today) throw new Error(`Der ${date} liegt in der Zukunft.`);
  if (!name || !purpose) throw new Error('Name und Verwendungszweck dürfen nicht leer sein, sonst lässt Lexware den Umsatz weg.');
  const value = /^([+\-−])\s?((?:\d{1,3}(?:\.\d{3})+|\d+)),(\d{2})(?:\s?€)?$/.exec(amount);
  if (!value) throw new Error(`„${amount}“ ist kein Betrag wie -39,90 für eine Abbuchung oder +39,90 für einen Eingang. Das Vorzeichen muss dabei sein.`);
  const cents = Number(value[2]!.replaceAll('.', '')) * 100 + Number(value[3]);
  if (cents === 0) throw new Error('Ein Umsatz über 0,00 € lässt sich nicht einlesen.');
  return { date: iso, name, purpose, cents: value[1] === '+' ? cents : -cents };
}

/** Bei einem PayPal-Konto verlangt Lexware diese Spalte. Leer darf sie sein, und so bleiben die Adressen der Kunden hier. */
export const mailColumn = 'Absender E-Mail-Adresse';
/** So heißt sie in der Datei. Stünde dort Lexwares eigener Name, zählte Lexware die Kopfzeile nicht mit, und die Anzahl der Umsätze ließe sich nicht mehr vergleichen. */
export const mailHeading = 'E-Mail';

/** Schreibt die Datei, die Lexware unter „Umsätze importieren“ annimmt. `more` sind Spalten, die leer bleiben. */
export function toBankCsv(lines: BankLine[], more: string[] = []): string {
  const cell = (text: string) => `"${text.replaceAll('"', '""')}"`;
  const amount = (cents: number) => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)},${String(Math.abs(cents) % 100).padStart(2, '0')}`;
  return [[...bankColumns, ...more], ...lines.map((l) => [german(l.date), l.name, l.purpose, amount(l.cents), ...more.map(() => '')])].map((row) => `${row.map(cell).join(';')}\r\n`).join('');
}

/** Liest eine Datei, die `toBankCsv` geschrieben hat. */
export function parseBankCsv(text: string, today: string): BankLine[] {
  const [first, ...rows] = text.replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim());
  if (first !== bankColumns.map((h) => `"${h}"`).join(';')) throw new Error('Diese Datei hat nicht die Spalten Buchungsdatum, Auftraggeber / Empfänger, Verwendungszweck und Betrag.');
  return rows.map((row) => {
    const cells = [...row.matchAll(/"((?:[^"]|"")*)"(?:;|$)/g)].map((m) => m[1]!.replaceAll('""', '"').replaceAll(';', ','));
    if (cells.length === 4 && !cells[3]!.startsWith('-')) cells[3] = `+${cells[3]}`;
    return parseBankLine(cells.join(';'), today);
  });
}
