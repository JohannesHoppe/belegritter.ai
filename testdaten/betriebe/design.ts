import { bill, type Business } from '../../src/practice/business.ts';

const phone = { supplier: 'Mustertel Telekom GmbH', address: 'Signalstraße 7, 10001 Beispielstadt', iban: 'DE80123456780000001001' };
const software = { supplier: 'Vektorwerk Ireland Ltd.', address: '8 Harbour Lane, Dublin 2, Irland', iban: '' };
const desk = { supplier: 'Gemeinschaftsbüro Dachboden', address: 'Speicherweg 11, 12345 Musterstadt', iban: 'DE21123456780000017001' };
const illustrator = { supplier: 'Fiete Tintenklecks Illustration', address: 'Pinselgasse 5, 20002 Beispielhausen', iban: 'DE91123456780000017002' };
const printer = { supplier: 'Druckerei Farbrausch GmbH', address: 'Walzenstraße 21, 30003 Beispielheim', iban: 'DE64123456780000017003' };
const hardware = { supplier: 'Blechkiste Computerhandel', address: 'Platinenweg 17, 30003 Beispielheim', iban: 'DE35123456780000015003' };
const books = { supplier: 'Buchhandlung Seitenweise', address: 'Lesezeichenweg 2, 12345 Musterstadt', iban: 'DE37123456780000017004' };
const reverse = 'Steuerschuldnerschaft des Leistungsempfängers.';

/** Eine freie Grafikdesignerin: Entwürfe mit Nutzungsrecht zu 7 %, wenige Kunden, viele Abos, selbst in der Künstlersozialkasse. */
export const designer: Business = {
  company: 'Grafikdesign Jana', address: ['Skizzenweg 6', '12345 Musterstadt'], about: { trades: ['gestaltung'], text: '' }, salesTax: 7,
  booked: [
    ...[91, 61, 31].flatMap((d, i) => [
      { paper: { ...bill(software, d, `VW-${60210 + i * 41}`, 'Zeichenprogramm, 1 Platz', 5999, 0), note: reverse }, category: 'Lizenzen und Konzessionen §13b' },
      { paper: bill(phone, d - 2, `TT-${8301 + i}`, 'Glasfaser und Mobilfunk', 5400), category: 'Telekommunikation' },
      { paper: bill(desk, d - 3, `DB-${411 + i}`, 'Fester Schreibtisch', 20000), category: 'Miete/Pacht' },
    ]),
    { paper: bill(illustrator, 48, 'FT-031', 'Illustrationen für ein Kinderbuch, mit Nutzungsrecht', 60000, 7), category: 'Freelancer/Freie Mitarbeiter' },
  ],
  unpaid: [],
  waiting: [
    { ...bill(software, 2, 'VW-60333', 'Zeichenprogramm, 1 Platz', 5999, 0), note: reverse },
    bill(phone, 1, 'TT-8304', 'Glasfaser und Mobilfunk', 5400),
    bill(desk, 3, 'DB-414', 'Fester Schreibtisch', 20000),
    bill(illustrator, 7, 'FT-038', 'Illustrationen für eine Speisekarte, mit Nutzungsrecht', 60000, 7),
    bill(printer, 5, 'DF-7720', 'Speisekarten, 200 Stück', 18400),
    bill(hardware, 6, 'BC-5561', 'Grafiktablett', 64900),
  ],
  inFolder: [bill(books, 4, 'BS-1190', 'Fachbuch Typografie', 4579, 7)],
  quote: { number: 'AG-0418', customer: 'Eisdiele Nordpol', daysAgo: 6, items: [{ name: 'Logo entwerfen, mit Nutzungsrecht', quantity: 1, unit: 'pauschal', unitCents: 140000 }, { name: 'Weitere Korrekturrunde', quantity: 2, unit: 'Stunde', unitCents: 8000 }] },
  invoices: [
    { id: 'r1', number: 'RE-0412', customer: 'Café Milchschaum', grossCents: 107000, daysAgo: 16, dueDaysAgo: 2 },
    { id: 'r2', number: 'RE-0409', customer: 'Verlag Eselsohr', grossCents: 64200, daysAgo: 44, dueDaysAgo: 30 },
    { id: 'r3', number: 'RE-0415', customer: 'Stadtfest Musterstadt e.V.', grossCents: 29960, daysAgo: 8, dueDaysAgo: -6 },
  ],
  transactions: [
    { daysAgo: 1, name: 'Café Milchschaum', purpose: 'RE-0412 abzgl. KSK 4,9 %', cents: 102100 },
    { daysAgo: 1, name: 'Vektorwerk Ireland Ltd.', purpose: 'Kartenzahlung VW-60333', cents: -5999 },
    { daysAgo: 2, name: 'Stadtfest Musterstadt e.V.', purpose: 'RE-0415', cents: 29960 },
    { daysAgo: 2, name: 'Gemeinschaftsbüro Dachboden', purpose: 'DB-414', cents: -23800 },
    { daysAgo: 4, name: 'Künstlersozialkasse', purpose: 'Beitrag Dezember', cents: -21850 },
    { daysAgo: 5, name: 'Fiete Tintenklecks', purpose: 'FT-038', cents: -64200 },
    { daysAgo: 6, name: 'Blechkiste Computerhandel', purpose: 'BC-5561', cents: -77231 },
    { daysAgo: 8, name: 'Supermarkt Einkaufskorb', purpose: 'Kartenzahlung', cents: -3874 },
  ],
  contacts: ['Mustertel Telekom GmbH', 'Gemeinschaftsbüro Dachboden', 'Fiete Tintenklecks Illustration', 'Blechkiste Computerhandel'],
  rules: [],
};
