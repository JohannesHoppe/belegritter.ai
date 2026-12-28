import { german } from './day.ts';
import { euro } from './decide.ts';

/** Eine betriebliche Fahrt mit dem privaten Auto, so wie sie auf dem Eigenbeleg steht. */
export interface Trip { /** Alle gefahrenen Kilometer, hin und zurück. */ km: number; /** JJJJ-MM-TT */ date: string; route: string; /** Leer, wenn der Nutzer es nicht mehr weiß. */ hours: string; why: string; /** Zur Ausgabe gehört bei der Einnahmenüberschussrechnung eine gleich hohe Privateinlage. */ deposit: boolean }
/** Ohne Angabe zur Einlage entscheidet die Rechtsform des Betriebs. */
export type TripFacts = Omit<Trip, 'deposit'> & { deposit?: boolean };

/** So viel darf je gefahrenem Kilometer angesetzt werden. */
export const centsPerKm = 30;
export const tripCents = ({ km }: Pick<Trip, 'km'>) => Math.round(km * centsPerKm);
export const tripCategory = 'Kosten betriebl. Nutzung Fahrzeuge im Privatvermögen';
export const depositCategory = 'Privateinlagen';
export const tripNumber = (date: string, n: number) => `FAHRT-${date}${n > 1 ? `-${n}` : ''}`;
export const depositNumber = (number: string) => `${number}-E`;
/** Die Einlage zu einer Fahrt ist ein Einnahmenbeleg, aber keine Einnahme. */
export const isTripDeposit = (number?: string): boolean => /^FAHRT-\d{4}-\d\d-\d\d(?:-\d+)?-E$/.test(number ?? '');


/** Warum das keine Fahrt ist, die so gebucht werden darf. */
export const noTrip = {
  companyCar: 'Gehört das Auto zum Betrieb, gibt es dafür keine Kilometerpauschale. Seine Kosten buchst du mit den Belegen, etwa fürs Tanken und die Werkstatt.',
  otherVehicle: 'Die 0,30 € je Kilometer gelten für Fahrten mit deinem eigenen Auto. Für Bahn, Bus, Taxi und Mietwagen nimm bitte den Beleg, bei anderen Fahrzeugen frag deine Steuerberatung.',
  commute: 'Der Weg von der Wohnung zu deinem eigenen Büro, Laden oder deiner Werkstatt kommt erst einmal im Jahr in den Jahresabschluss, mit einer anderen Pauschale. Ich buche hier nur Fahrten zu Kunden, Lieferanten und anderen Terminen.',
} as const;

/** Steht in Lexware als Beschreibung am Beleg, höchstens 255 Zeichen. Daran erkennt Belegritter dieselbe Fahrt wieder. */
export const describeTrip = ({ km, route, hours, why }: Trip): string => `Fahrt ${route}, ${km} km${hours ? `, ${hours}` : ''}. Anlass: ${why}`.slice(0, 255).trim();

/** Der Eigenbeleg, Zeile für Zeile. */
export const tripPaper = (trip: Trip, number: string, company: string, today: string): string[] => [
  company, '', 'Eigenbeleg: Fahrt mit dem privaten Auto', '', `Belegnummer: ${number}`, `Datum der Fahrt: ${german(trip.date)}`, `Uhrzeit: ${trip.hours || 'nicht notiert'}`, `Strecke: ${trip.route}`, `Anlass: ${trip.why}`, '',
  `Gefahrene Kilometer: ${trip.km}`, `Kilometerpauschale: ${euro(centsPerKm)} je Kilometer`, `Betrag: ${trip.km} × ${euro(centsPerKm)} = ${euro(tripCents(trip))}`, '', `Ausgestellt am ${german(today)}`,
];
