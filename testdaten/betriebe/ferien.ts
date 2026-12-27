import { bill, type Business } from '../../src/practice/business.ts';

const portal = { supplier: 'Strandkorb Bookings B.V.', address: 'Grachtweg 90, 1000 Amsterdam, Niederlande', iban: '' };
const homes = { supplier: 'Nestwärme Stays Ltd.', address: '12 Harbour Lane, Dublin 2, D02 XY45, Irland', iban: '' };
const laundry = { supplier: 'Wäscherei Seifenblase', address: 'Mangelgasse 3, 12345 Musterstadt', iban: 'DE50123456780000019001' };
const energy = { supplier: 'Stadtwerke Beispielstadt', address: 'Werkstraße 1, 10001 Beispielstadt', iban: 'DE23123456780000019002' };
const furniture = { supplier: 'Möbelhaus Wackelstuhl', address: 'Regalring 15, 30003 Beispielheim', iban: 'DE93123456780000019003' };
const town = { supplier: 'Gemeinde Musterstadt', address: 'Rathausplatz 1, 12345 Musterstadt', iban: 'DE66123456780000019004' };

/** Zwei Ferienwohnungen: Die Portale behalten ihre Provision ein und rechnen aus dem Ausland ab, die Kurtaxe geht an die Gemeinde weiter. */
export const holidayHomes: Business = {
  company: 'Ferienwohnungen Dünenblick', address: ['Muschelweg 2', '12345 Musterstadt'], about: { trades: ['ferienwohnung'], text: 'Zwei Wohnungen, im August wohnen wir selbst in der kleinen.' }, salesTax: 7,
  booked: [116, 86, 56, 26].flatMap((d, i) => [
    { paper: bill(laundry, d, `WS-${540 + i * 4}`, 'Bettwäsche und Handtücher', 6400 + i * 300), category: 'Reinigung/Reinigungsmittel' },
    { paper: bill(energy, d - 5, `SB-${7101 + i}`, 'Strom und Gas, Abschlag', 16000), category: 'Strom, Wasser, Gas' },
  ]),
  unpaid: [],
  waiting: [
    { ...portal, daysAgo: 4, number: 'SK-88120', positions: [{ text: 'Commission November', netCents: 12000, taxPercent: 0 }, { text: 'Payment fee', netCents: 1000, taxPercent: 0 }], note: 'Reverse charge: VAT to be accounted for by the recipient. Settled with your payout.' },
    { ...bill(homes, 5, 'NW-3307', 'Host service fee', 4000), note: 'No VAT ID on file for this host. Will be debited from your account.' },
    bill(laundry, 6, 'WS-556', 'Bettwäsche und Handtücher', 7600),
    { ...bill(town, 7, 'KT-2026-11', 'Kurtaxe November, 64 Übernachtungen', 9600, 0), note: 'Abgabe laut Satzung, keine Umsatzsteuer.' },
    bill(furniture, 8, 'MW-9921', 'Schlafsofa', 68000),
  ],
  inFolder: [bill(energy, 1, 'SB-7105', 'Strom und Gas, Abschlag', 16000)],
  quote: { number: 'AG-0021', customer: 'Wanderverein Blasenpflaster', daysAgo: 3, items: [{ name: 'Übernachtung große Wohnung', quantity: 4, unit: 'Nacht', unitCents: 11000 }, { name: 'Endreinigung', quantity: 1, unit: 'pauschal', unitCents: 6000 }] },
  invoices: [
    { id: 'r1', number: 'RE-0210', customer: 'Hanna Möwenflug', grossCents: 46000, daysAgo: 18, dueDaysAgo: 4 },
    { id: 'r2', number: 'RE-0211', customer: 'Otto Seestern', grossCents: 34000, daysAgo: 15, dueDaysAgo: 1 },
  ],
  transactions: [
    { daysAgo: 1, name: 'Strandkorb Bookings B.V.', purpose: 'Payout SK-88120', cents: 67000 },
    { daysAgo: 2, name: 'Gemeinde Musterstadt', purpose: 'KT-2026-11 Kurtaxe', cents: -9600 },
    { daysAgo: 3, name: 'Paul Windfang', purpose: 'Anzahlung Januar, kleine Wohnung', cents: 20000 },
    { daysAgo: 4, name: 'Wäscherei Seifenblase', purpose: 'WS-556', cents: -9044 },
    { daysAgo: 6, name: 'Möbelhaus Wackelstuhl', purpose: 'MW-9921', cents: -80920 },
    { daysAgo: 9, name: 'Nestwärme Stays Ltd.', purpose: 'Service fee October', cents: -3570 },
  ],
  cash: { openingCents: 15000, entries: [] },
  contacts: ['Wäscherei Seifenblase', 'Stadtwerke Beispielstadt'],
  rules: [],
};
