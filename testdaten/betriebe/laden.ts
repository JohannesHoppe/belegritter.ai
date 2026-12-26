import { bill, type Business } from '../../src/practice/business.ts';

const paper = { supplier: 'Papierhof Büttenrand', address: 'Bogenstraße 21, 20002 Beispielhausen', iban: 'DE60123456780000013001' };
const parcel = { supplier: 'Rabenpost Kurier GmbH', address: 'Hornweg 9, 10001 Beispielstadt', iban: 'DE30123456780000005005' };
const shop = { supplier: 'Marktgasse Platform Ltd.', address: '4 Rue du Marché, L-1855 Luxemburg', iban: 'LU061234567890123456' }; // prüfung-ausnahme: erfunden, die Hilfe für Beispiele kann nur deutsche
const landlord = { supplier: 'Hausverwaltung Torbogen', address: 'Brückenstraße 2, 12345 Musterstadt', iban: 'DE06123456780000013003' };

/** Laden mit Onlineverkauf: Auszahlungen kommen gebündelt und um Gebühren gekürzt an. */
export const shopkeeper: Business = {
  company: 'Schreibwaren Tintenfass', address: ['Federgasse 11', '12345 Musterstadt'], about: { trades: ['laden'], text: '' },
  booked: [122, 92, 62, 32].flatMap((d, i) => [
    { paper: bill(paper, d, `PB-${1450 + i * 11}`, 'Hefte, Blöcke, Briefpapier', 38900 + i * 2300), category: 'Wareneinkauf' },
    { paper: bill(parcel, d - 4, `RP-${2201 + i}`, 'Paketversand', 5420 + i * 310), category: 'Porto' },
    { paper: bill(landlord, d - 6, `HT-${700 + i}`, 'Ladenmiete', 95000), category: 'Miete' },
  ]),
  unpaid: [{ paper: bill(paper, 9, 'PB-1497', 'Füller und Tinte', 5461), category: 'Wareneinkauf' }],
  waiting: [
    bill(landlord, 3, 'HT-704', 'Ladenmiete', 95000),
    bill(parcel, 5, 'RP-2205', 'Paketversand', 6610),
    { ...bill(shop, 4, 'MP-55012', 'Verkaufsgebühren', 10000), note: 'Reverse charge: Die Steuer schuldet der Leistungsempfänger.' },
    { ...paper, daysAgo: 2, number: 'PB-1503', positions: [{ text: 'Schulhefte', netCents: 21500, taxPercent: 19 }, { text: 'Kinderbücher', netCents: 12300, taxPercent: 7 }] },
  ],
  inFolder: [bill(parcel, 1, 'RP-2206', 'Abholung Pakete', 1900)],
  quote: { number: 'AG-0052', customer: 'Grundschule Lindenhof', daysAgo: 7, items: [{ name: 'Klassensatz Hefte', quantity: 28, unit: 'Stück', unitCents: 640 }] },
  invoices: [
    ...['Ahorn', 'Birke', 'Distel', 'Eibe', 'Farn', 'Ginster', 'Hasel', 'Iris'].map((name, i) => ({ id: `s${i}`, number: `SH-${9001 + i}`, customer: `Kundschaft ${name}`, grossCents: 2490, daysAgo: 9, dueDaysAgo: -5 })),
    { id: 'r1', number: 'RE-0830', customer: 'Büro Zirkelschlag', grossCents: 21420, daysAgo: 40, dueDaysAgo: 26 },
  ],
  transactions: [
    { daysAgo: 1, name: 'Marktgasse Platform Ltd.', purpose: 'PAYOUT 8F3K2Q', cents: 19192 },
    { daysAgo: 2, name: 'Papierhof Büttenrand', purpose: 'PB-1497 Teil 1', cents: -3999 },
    { daysAgo: 2, name: 'Papierhof Büttenrand', purpose: 'PB-1497 Teil 2', cents: -2500 },
    { daysAgo: 3, name: 'Hausverwaltung Torbogen', purpose: 'Ladenmiete HT-704', cents: -113050 },
    { daysAgo: 4, name: 'Streamingdienst Turmkino', purpose: 'Monatsabo', cents: -1299 },
    { daysAgo: 5, name: 'Rabenpost Kurier GmbH', purpose: 'RP-2205', cents: -7866 },
    { daysAgo: 8, name: 'Büro Zirkelschlag', purpose: 'Rechnung 0830, danke!', cents: 21420 },
  ],
  contacts: ['Papierhof Büttenrand', 'Rabenpost Kurier GmbH', 'Hausverwaltung Torbogen'],
  rules: [],
  categories: ['Wareneinkauf', 'Porto', 'Miete', 'Nebenkosten des Geldverkehrs', 'Werbekosten', 'Verkaufsprovisionen', 'Privatentnahmen'],
};
