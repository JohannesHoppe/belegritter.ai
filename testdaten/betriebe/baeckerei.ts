import { bill, type Business } from '../../src/practice/business.ts';

const mill = { supplier: 'Mühle Windflügel', address: 'Mahlweg 3, 20002 Beispielhausen', iban: 'DE94123456780000012001' };
const power = { supplier: 'Stadtwerke Beispielstadt', address: 'Werkstraße 1, 10001 Beispielstadt', iban: 'DE67123456780000012002' };
const packing = { supplier: 'Tütenmacher Papierwaren', address: 'Faltgasse 6, 30003 Beispielheim', iban: 'DE40123456780000012003' };
const oven = { supplier: 'Ofentechnik Glut', address: 'Schornsteinweg 2, 10001 Beispielstadt', iban: 'DE13123456780000012004' };

/** Eine Bäckerei mit einer Verkaufsstelle: zwei Steuersätze, viel Bargeld, wenig Zeit. */
export const bakery: Business = {
  company: 'Bäckerei Morgenrot', address: ['Marktplatz 2', '12345 Musterstadt'], about: { trades: ['baeckerei'], text: '' }, salesTax: 7,
  booked: [118, 88, 58, 29].flatMap((d, i) => [
    { paper: bill(mill, d, `MW-${810 + i * 4}`, 'Weizenmehl und Roggenmehl', 58400 + i * 1900, 7), category: 'Wareneinkauf' },
    { paper: bill(power, d - 5, `SB-${40021 + i}`, 'Strom und Gas, Abschlag', 74000), category: 'Strom, Wasser, Gas' },
    { paper: bill(packing, d - 9, `TP-${510 + i * 3}`, 'Brötchentüten', 8600 + i * 340), category: 'Verpackungsmaterial' },
  ]),
  unpaid: [{ paper: bill(packing, 5, 'TP-525', 'Kuchenkartons', 3600), category: 'Verpackungsmaterial' }],
  waiting: [
    bill(mill, 4, 'MW-826', 'Weizenmehl und Dinkelmehl', 66100, 7),
    bill(power, 2, 'SB-40025', 'Strom und Gas, Abschlag', 74000),
    { ...mill, daysAgo: 3, number: 'MW-829', positions: [{ text: 'Rosinen und Mandeln', netCents: 14200, taxPercent: 7 }, { text: 'Leihgebühr Mehlsilo', netCents: 6000, taxPercent: 19 }] },
    bill(oven, 6, 'OG-118', 'Notdienst Backofen, Heizstab', 48750),
    { ...bill({ ...power, iban: 'DE98123456780000999001' }, 1, 'SB-40026', 'Nachzahlung Energie', 213000), note: 'Bitte überweisen Sie ab sofort auf unser neues Konto.' },
  ],
  inFolder: [bill(packing, 1, 'TP-528', 'Papiertragetaschen', 5250)],
  quote: { number: 'AG-0208', customer: 'Schule am Anger', daysAgo: 5, items: [{ name: 'Belegte Brötchen für das Sommerfest', quantity: 180, unit: 'Stück', unitCents: 210 }] },
  invoices: [
    { id: 'r1', number: 'RE-0711', customer: 'Hotel Schlossblick', grossCents: 140000, daysAgo: 26, dueDaysAgo: 12 },
    { id: 'r2', number: 'RE-0714', customer: 'Kanzlei Siegelring', grossCents: 32000, daysAgo: 8, dueDaysAgo: -6 },
    { id: 'r3', number: 'RE-0698', customer: 'Sportverein Burgwiese', grossCents: 18725, daysAgo: 58, dueDaysAgo: 44 },
  ],
  transactions: [
    { daysAgo: 1, name: 'Bareinzahlung', purpose: 'Einzahlung Automat Marktplatz', cents: 95000 },
    { daysAgo: 2, name: 'Hotel Schlossblick', purpose: 'RE-0711 abzgl. Retoure 37,50', cents: 136250 },
    { daysAgo: 2, name: 'Stadtwerke Beispielstadt', purpose: 'SB-40025', cents: -88060 },
    { daysAgo: 3, name: 'Mühle Windflügel', purpose: 'MW-826', cents: -70727 },
    { daysAgo: 7, name: 'Kartenabrechnung Zahlquelle', purpose: 'Umsätze KW abzgl. Entgelt', cents: 181792 },
    { daysAgo: 12, name: 'Burgbank', purpose: 'Entgelt Münzrollen', cents: -1200 },
  ],
  cash: { openingCents: 20000, entries: [
    { daysAgo: 6, category: 'Einnahmen', note: 'Tageseinnahme Speisen', cents: 61240 }, { daysAgo: 6, category: 'Einnahmen', note: 'Tageseinnahme Getränke', cents: 14360 },
    { daysAgo: 5, category: 'Einnahmen', note: 'Tageseinnahme, darin Platten für Kanzlei Siegelring 320,00 €', cents: 58400 },
    { daysAgo: 4, category: 'Geldtransit', note: 'Zur Bank gebracht', cents: -100000 }, { daysAgo: 3, category: 'Privatentnahmen', note: 'Privat entnommen', cents: -51000 },
  ] },
  contacts: ['Mühle Windflügel', 'Stadtwerke Beispielstadt', 'Tütenmacher Papierwaren'],
  rules: [],
  categories: ['Wareneinkauf', 'Strom, Wasser, Gas', 'Verpackungsmaterial', 'Reparatur und Instandhaltung', 'Miete für Maschinen und Geräte', 'Privatentnahmen'],
};
