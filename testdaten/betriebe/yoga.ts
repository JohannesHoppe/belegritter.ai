import { bill, type Business } from '../../src/practice/business.ts';

const room = { supplier: 'Kulturhaus Alte Mühle e. V.', address: 'Mühlgasse 2, 12345 Musterstadt', iban: 'DE21123456780000017001' };
const mats = { supplier: 'Mattenlager Sonnengruß', address: 'Lotusweg 8, 10001 Beispielstadt', iban: 'DE91123456780000017002' };
const camera = { supplier: 'Fotohaus Blende', address: 'Linsenplatz 3, 30003 Beispielheim', iban: 'DE64123456780000017003' };
const editing = { supplier: 'Bright Darkroom Inc.', address: '77 Lantern Road, Portland, OR 97201, USA', iban: '' };

/** Yoga im Nebenerwerb: ein Konto für alles, keine Umsatzsteuer. */
export const yoga: Business = {
  company: 'Yoga am Burggraben', address: ['Wiesenpfad 3', '12345 Musterstadt'], about: { trades: ['kurse'], text: 'Ich mache das neben meiner Anstellung und bin Kleinunternehmer.' }, smallBusiness: true,
  booked: [115, 85, 55, 25].map((d, i) => ({ paper: bill(room, d, `AM-${211 + i}`, 'Raum für acht Abende', 16000, 0), category: 'Miete' })),
  unpaid: [],
  waiting: [
    bill(room, 3, 'AM-215', 'Raum für acht Abende', 16000, 0),
    bill(mats, 6, 'ML-5082', 'Zehn Yogamatten', 21000),
    { ...bill(editing, 8, 'BD-77120', 'Photo plan, monthly', 1200, 0), currency: 'USD' },
    // Privat gekauft, lange bevor es den Betrieb gab.
    bill(camera, 545, 'FB-20931', 'Kamera mit Objektiv', 193277),
  ],
  inFolder: [],
  quote: { number: 'AG-0006', customer: 'Kindergarten Löwenzahn', daysAgo: 9, items: [{ name: 'Yoga für das Team', quantity: 6, unit: 'Termin', unitCents: 7000 }] },
  invoices: [{ id: 'r1', number: 'RE-0031', customer: 'Betriebssport Hammerwerk', grossCents: 36000, daysAgo: 24, dueDaysAgo: 10 }],
  transactions: [
    { daysAgo: 1, name: 'Supermarkt Einkaufskorb', purpose: 'Kartenzahlung', cents: -6218 },
    { daysAgo: 2, name: 'Betriebssport Hammerwerk', purpose: 'RE-0031', cents: 36000 },
    { daysAgo: 2, name: 'Kulturhaus Alte Mühle e. V.', purpose: 'AM-215', cents: -16000 },
    { daysAgo: 3, name: 'Wanda Kiesel', purpose: 'Wochenende in den Bergen', cents: 69000 },
    { daysAgo: 4, name: 'Metallbau Amboss GmbH', purpose: 'Lohn und Gehalt', cents: 214350 },
    { daysAgo: 5, name: 'Mattenlager Sonnengruß', purpose: 'ML-5082', cents: -24990 },
    { daysAgo: 5, name: 'Wohnbau Giebel eG', purpose: 'Miete Wohnung 14', cents: -78000 },
    { daysAgo: 6, name: 'Filmhimmel Streaming', purpose: 'Abo', cents: -1399 },
    { daysAgo: 7, name: 'Bright Darkroom Inc.', purpose: 'Kartenzahlung 12,00 USD', cents: -1143 },
    { daysAgo: 8, name: 'Supermarkt Einkaufskorb', purpose: 'Kartenzahlung', cents: -4871 },
  ],
  cash: { openingCents: 0, entries: [] },
  contacts: ['Kulturhaus Alte Mühle e. V.', 'Mattenlager Sonnengruß'],
  rules: [],
  categories: ['Miete', 'Wareneinkauf', 'EDV-Kosten', 'Werkzeuge und Kleingeräte', 'Geringwertige Wirtschaftsgüter', 'Lizenzen und Konzessionen §13b Drittland', 'Fortbildungskosten', 'Privatentnahmen'],
};
