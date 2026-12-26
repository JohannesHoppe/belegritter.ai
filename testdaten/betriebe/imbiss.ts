import { bill, type Business } from '../../src/practice/business.ts';

const drinks = { supplier: 'Getränke Quellhof', address: 'Brunnenweg 8, 10001 Beispielstadt', iban: 'DE26123456780000014001' };
const meat = { supplier: 'Fleischerei Hackbeil', address: 'Rostweg 5, 12345 Musterstadt', iban: 'DE96123456780000014002' };
const riders = { supplier: 'Flinke Sohle Lieferdienst GmbH', address: 'Eilgasse 30, 20002 Beispielhausen', iban: 'DE69123456780000014003' };
const waste = { supplier: 'Entsorgung Kehrwisch', address: 'Tonnenring 9, 10001 Beispielstadt', iban: 'DE42123456780000014004' };

/** Ein Imbiss mit Lieferdienst: Auf dem Konto kommt nur an, was nach der Provision übrig bleibt. */
export const snackBar: Business = {
  company: 'Imbiss Goldene Gabel', address: ['Bahnhofstraße 14', '12345 Musterstadt'], about: { trades: ['gastronomie'], text: '' }, salesTax: 7,
  booked: [119, 89, 59, 30].flatMap((d, i) => [
    { paper: bill(drinks, d, `GQ-${3310 + i * 6}`, 'Limonade und Wasser', 41200 + i * 1500), category: 'Wareneinkauf' },
    { paper: bill(meat, d - 2, `FH-${905 + i * 5}`, 'Fleisch und Wurst', 72300 + i * 2100, 7), category: 'Wareneinkauf' },
    { paper: bill(riders, d - 7, `FS-${120 + i}`, 'Provision', 27000 + i * 900), category: 'Verkaufsprovisionen' },
    { paper: bill(waste, d - 9, `EK-${61 + i}`, 'Leerung Fettabscheider', 9500), category: 'Müllentsorgung' },
  ]),
  unpaid: [
    { paper: bill(drinks, 23, 'GQ-3335', 'Limonade, Saft und Kaffee', 105882), category: 'Wareneinkauf' },
    { paper: bill(drinks, 6, 'GQ-3342', 'Festzelt, Getränkepaket', 55462), category: 'Wareneinkauf' },
  ],
  waiting: [
    bill(riders, 3, 'FS-124', 'Provision auf Bestellungen über 1.000,00 €', 30000),
    bill(meat, 4, 'FH-926', 'Fleisch und Wurst', 81200, 7),
    bill(waste, 5, 'EK-65', 'Leerung Fettabscheider', 9500),
    { ...drinks, daysAgo: 2, number: 'GQ-3347', positions: [{ text: 'Limonade und Wasser', netCents: 31200, taxPercent: 19 }, { text: 'Pfand', netCents: 4500, taxPercent: 19 }, { text: 'Leergut zurück', netCents: -3840, taxPercent: 19 }] },
  ],
  inFolder: [bill(waste, 1, 'EK-66', 'Sonderleerung', 6200)],
  quote: { number: 'AG-0017', customer: 'Feuerwehr Löschbach', daysAgo: 4, items: [{ name: 'Buffet je Person', quantity: 45, unit: 'Person', unitCents: 1490 }] },
  invoices: [
    { id: 'r1', number: 'RE-0151', customer: 'Flinke Sohle Lieferdienst GmbH', grossCents: 100000, daysAgo: 4, dueDaysAgo: -10 },
    { id: 'r2', number: 'RE-0147', customer: 'Kegelverein Alle Neune', grossCents: 26750, daysAgo: 45, dueDaysAgo: 31 },
  ],
  transactions: [
    { daysAgo: 1, name: 'Flinke Sohle Lieferdienst GmbH', purpose: 'Auszahlung Woche', cents: 64300 },
    { daysAgo: 2, name: 'Getränke Quellhof', purpose: 'Rest', cents: -66000 },
    { daysAgo: 16, name: 'Getränke Quellhof', purpose: 'GQ-3335 Anzahlung', cents: -60000 },
    { daysAgo: 3, name: 'Fleischerei Hackbeil', purpose: 'FH-926', cents: -86884 },
    { daysAgo: 5, name: 'Entsorgung Kehrwisch', purpose: 'EK-65', cents: -11305 },
    { daysAgo: 9, name: 'Finanzamt Musterstadt', purpose: 'Umsatzsteuer November', cents: -41200 },
  ],
  cash: { openingCents: 60000, entries: [{ daysAgo: 4, category: 'Einnahmen', note: 'Tageseinnahme', cents: 17600 }, { daysAgo: 3, category: 'Einnahmen', note: 'Tageseinnahme', cents: 23100 }] },
  contacts: ['Getränke Quellhof', 'Fleischerei Hackbeil', 'Flinke Sohle Lieferdienst GmbH', 'Entsorgung Kehrwisch'],
  rules: [],
  categories: ['Wareneinkauf', 'Verkaufsprovisionen', 'Müllentsorgung', 'Miete', 'Reparatur und Instandhaltung', 'Umsatzsteuer-Vorauszahlung', 'Privatentnahmen'],
};
