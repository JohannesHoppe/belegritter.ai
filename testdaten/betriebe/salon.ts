import { bill, type Business } from '../../src/practice/business.ts';

const care = { supplier: 'Seidenglanz Haarpflege GmbH', address: 'Lockenweg 12, 10001 Beispielstadt', iban: 'DE55123456780000016001' };
const towels = { supplier: 'Wäscherei Schaumkrone', address: 'Mangelgasse 4, 12345 Musterstadt', iban: 'DE28123456780000016002' };
const landlord = { supplier: 'Hausverwaltung Zinne', address: 'Turmplatz 1, 12345 Musterstadt', iban: 'DE98123456780000016003' };
const booking = { supplier: 'Terminkrone GmbH', address: 'Kalenderallee 9, 20002 Beispielhausen', iban: 'DE71123456780000016004' };

/** Ein Friseursalon mit zwei Angestellten und einem vermieteten Stuhl. Am Terminal kommt auch Geld an, das dem Salon nicht gehört. */
export const salon: Business = {
  company: 'Salon Lockenwerk', address: ['Kammgasse 6', '12345 Musterstadt'], about: { trades: ['friseur'], text: 'Einen Stuhl habe ich vermietet.' },
  booked: [118, 88, 58, 28].flatMap((d, i) => [
    { paper: bill(care, d, `SG-${4410 + i * 13}`, 'Farbe und Pflege zum Verbrauchen', 28400 + i * 1200), category: 'Wareneinkauf' },
    { paper: bill(towels, d - 3, `WS-${701 + i}`, 'Handtücher waschen', 7800), category: 'Reinigung' },
    { paper: bill(landlord, d - 5, `HZ-${31 + i}`, 'Ladenmiete', 98000), category: 'Miete' },
    { paper: bill(booking, d - 6, `TK-${9001 + i}`, 'Terminbuchung im Internet', 3900), category: 'EDV-Kosten' },
  ]),
  unpaid: [],
  waiting: [
    { ...care, daysAgo: 4, number: 'SG-4466', positions: [{ text: 'Farbe und Pflege zum Verbrauchen', netCents: 21300, taxPercent: 19 }, { text: 'Shampoo zum Verkaufen', netCents: 14400, taxPercent: 19 }] },
    bill(towels, 3, 'WS-705', 'Handtücher waschen', 7800),
    bill(landlord, 2, 'HZ-35', 'Ladenmiete', 98000),
    bill(booking, 5, 'TK-9005', 'Terminbuchung im Internet', 5900),
  ],
  // Bar bezahlt, obwohl in der Kasse nicht so viel war.
  inFolder: [{ ...bill(care, 1, 'SG-4471', 'Scheren schleifen und Zubehör', 15126), note: 'Betrag bar erhalten.' }],
  quote: { number: 'AG-0044', customer: 'Theater Vorhang', daysAgo: 6, items: [{ name: 'Frisuren für die Premiere', quantity: 5, unit: 'Stunde', unitCents: 6500 }] },
  invoices: [{ id: 'r1', number: 'RE-0210', customer: 'Stuhlmiete Rita Welle', grossCents: 47600, daysAgo: 20, dueDaysAgo: 6 }],
  transactions: [
    { daysAgo: 1, name: 'Kartenfix Zahlungsdienst', purpose: 'Auszahlung Terminal 7741', cents: 114000 },
    { daysAgo: 1, name: 'Hausverwaltung Zinne', purpose: 'HZ-35', cents: -116620 },
    { daysAgo: 2, name: 'Mira Kamm', purpose: 'Gehalt', cents: -184627 },
    { daysAgo: 3, name: 'Wäscherei Schaumkrone', purpose: 'WS-705', cents: -9282 },
    { daysAgo: 4, name: 'Terminkrone GmbH', purpose: 'TK-9005', cents: -7021 },
    { daysAgo: 16, name: 'Mira Kamm', purpose: 'Gehalt', cents: -184627 },
    { daysAgo: 16, name: 'Jule Borste', purpose: 'Gehalt', cents: -184627 },
  ],
  cash: { openingCents: 10000, entries: [{ daysAgo: 3, category: 'Einnahmen', note: 'Tageseinnahme', cents: 21700 }, { daysAgo: 2, category: 'Geldtransit', note: 'Zur Bank gebracht', cents: -17500 }] },
  contacts: ['Seidenglanz Haarpflege GmbH', 'Wäscherei Schaumkrone', 'Hausverwaltung Zinne', 'Terminkrone GmbH'],
  rules: [],
  categories: ['Wareneinkauf', 'Reinigung', 'Miete', 'EDV-Kosten', 'Werkzeuge und Kleingeräte', 'Löhne und Gehälter', 'Reparatur und Instandhaltung', 'Privatentnahmen'],
};
