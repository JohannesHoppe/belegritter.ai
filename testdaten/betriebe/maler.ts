import { bill, type Business } from '../../src/practice/business.ts';

const colours = { supplier: 'Farbmühle Großhandel GmbH', address: 'Pigmentweg 12, 20002 Beispielhausen', iban: 'DE31123456780000011001' };
const scaffold = { supplier: 'Gerüstbau Turmhoch', address: 'Leiterstraße 4, 10001 Beispielstadt', iban: 'DE04123456780000011002' };
const phone = { supplier: 'Turmfunk Telekom GmbH', address: 'Signalstraße 7, 10001 Beispielstadt', iban: 'DE80123456780000001001' };
const station = { supplier: 'Tankhof Wegkreuz', address: 'Landstraße 1, 12345 Musterstadt', iban: 'DE74123456780000011003' };
const helper = { supplier: 'Trockenbau Mauerwerk', address: 'Kellengasse 8, 12345 Musterstadt', iban: 'DE47123456780000011004' };

/** Zwei Leute, viel Baustelle, Büro am Abend. Zahlungen passen selten genau zur Rechnung. */
export const painter: Business = {
  company: 'Malerbetrieb Kreidefels', address: ['Am Zwinger 5', '12345 Musterstadt'], about: { trades: ['handwerk'], text: '' },
  booked: [120, 90, 60, 31].flatMap((d, i) => [
    { paper: bill(colours, d, `FM-${2210 + i * 9}`, 'Wandfarbe und Grundierung', 31200 + i * 2750), category: 'Materialeinkauf' },
    { paper: bill(phone, d - 3, `TT-${6101 + i}`, 'Zwei Mobilanschlüsse', 4200), category: 'Telekommunikation' },
    { paper: bill(station, d - 8, `TW-${330 + i}`, 'Diesel', 6890 + i * 210), category: 'Kraftstoff/Ladestrom' },
  ]),
  unpaid: [{ paper: bill(colours, 17, 'FM-2261', 'Fassadenfarbe', 42017), category: 'Materialeinkauf' }],
  waiting: [
    bill(phone, 4, 'TT-6105', 'Zwei Mobilanschlüsse', 4200),
    bill(colours, 6, 'FM-2270', 'Silikatfarbe und Abdeckvlies', 28640),
    { ...station, daysAgo: 3, number: 'TW-341', positions: [{ text: 'Diesel', netCents: 6924, taxPercent: 19 }, { text: 'Kaffee, belegte Brötchen, Zeitschrift', netCents: 1168, taxPercent: 19 }] },
    { ...bill(helper, 8, 'TM-77', 'Trockenbau, Wohnhaus am Weiher', 240000), note: 'Steuerschuldnerschaft des Leistungsempfängers nach § 13b UStG.' },
    bill(scaffold, 10, 'GT-412', 'Gerüst, drei Wochen Standzeit', 89000),
  ],
  // Dieselbe Rechnung noch einmal, diesmal selbst abgelegt.
  inFolder: [bill(colours, 6, 'FM-2270', 'Silikatfarbe und Abdeckvlies', 28640)],
  quote: { number: 'AG-2031', customer: 'Kita Regenbogenburg', daysAgo: 9, items: [{ name: 'Gruppenraum streichen', quantity: 62, unit: 'm²', unitCents: 1150 }, { name: 'Abkleben und Schutz', quantity: 1, unit: 'pauschal', unitCents: 18000 }] },
  invoices: [
    { id: 'r1', number: 'RE-3041', customer: 'Hausverwaltung Torbogen', grossCents: 23800, daysAgo: 24, dueDaysAgo: 10 },
    { id: 'r2', number: 'RE-3044', customer: 'Hausverwaltung Torbogen', grossCents: 41650, daysAgo: 18, dueDaysAgo: 4 },
    { id: 'r3', number: 'RE-3046', customer: 'Praxis Dr. Efeu', grossCents: 65450, daysAgo: 15, dueDaysAgo: 1 },
    { id: 'r4', number: 'RE-3029', customer: 'Weinstube Rebstock', grossCents: 119000, daysAgo: 61, dueDaysAgo: 47 },
  ],
  transactions: [
    { daysAgo: 1, name: 'Hausverwaltung Torbogen', purpose: 'RE-3041 und RE-3044', cents: 65450 },
    { daysAgo: 2, name: 'Farbmühle Großhandel GmbH', purpose: 'FM-2261 abzgl. Skonto und Guthaben', cents: -47760 },
    { daysAgo: 3, name: 'Tankhof Wegkreuz', purpose: 'Kartenzahlung', cents: -9629 },
    { daysAgo: 4, name: 'Turmfunk Telekom GmbH', purpose: 'Rechnung TT-6105', cents: -4998 },
    { daysAgo: 6, name: 'Trockenbau Mauerwerk', purpose: 'TM-77', cents: -240000 },
    { daysAgo: 11, name: 'Baumarkt Zunftplatz', purpose: 'Kartenzahlung', cents: -3745 },
  ],
  contacts: ['Farbmühle Großhandel GmbH', 'Gerüstbau Turmhoch', 'Turmfunk Telekom GmbH', 'Tankhof Wegkreuz'],
  rules: [],
  categories: ['Materialeinkauf', 'Telekommunikation', 'Kraftstoff/Ladestrom', 'Fremdleistungen', 'Miete für Maschinen und Geräte', 'Werkzeuge und Kleingeräte', 'Privatentnahmen'],
  later: [{ afterMinutes: 6, papers: [bill(colours, 0, 'FM-2281', 'Pinsel, Rollen, Abdeckfolie', 7430)], transactions: [{ daysAgo: 0, name: 'Weinstube Rebstock', purpose: 'Anzahlung RE-3029', cents: 50000 }] }],
};
