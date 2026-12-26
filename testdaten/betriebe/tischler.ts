import { bill, type Business, type Told } from '../../src/practice/business.ts';

const wood = { supplier: 'Holzhandel Jahresring', address: 'Stammweg 20, 10001 Beispielstadt', iban: 'DE84123456780000018001' };
const phone = { supplier: 'Turmfunk Telekom GmbH', address: 'Signalstraße 7, 10001 Beispielstadt', iban: 'DE80123456780000001001' };
const fittings = { supplier: 'Beschläge Scharnier KG', address: 'Riegelgasse 5, 30003 Beispielheim', iban: 'DE57123456780000018002' };
const fuel = { supplier: 'Tankhof Zapfsäule', address: 'Fernstraße 88, 12345 Musterstadt', iban: 'DE30123456780000018003' };
const store = { supplier: 'Baumarkt Balken', address: 'Dübelstraße 1, 12345 Musterstadt', iban: 'DE03123456780000018004' };
const card = { supplier: 'Burgbank Kreditkarten', address: 'Tresorplatz 1, 12345 Musterstadt', iban: 'DE73123456780000018005' };

const months = [172, 142, 112, 82, 52, 22];
const twice: Told = bill(wood, 82, 'HJ-6103', 'Eiche, gehobelt', 61800);

/** Eine Tischlerei, die gerade erst zu Lexware gewechselt ist: Ein halbes Jahr liegt ungebucht da, und es gibt noch keine früheren Buchungen, an denen sich etwas ablesen ließe. */
export const joiner: Business = {
  company: 'Tischlerei Astloch', address: ['Spanweg 3', '12345 Musterstadt'], about: { trades: ['handwerk'], text: '' },
  booked: [], unpaid: [],
  waiting: [
    // Bis dahin hat noch die Kanzlei gebucht.
    bill(wood, 201, 'HJ-5570', 'Fichte, Leimholz', 28600), bill(phone, 202, 'TT-8120', 'Festnetz und Mobilfunk', 2500), bill(fuel, 199, 'TZ-1190', 'Diesel', 7150),
    ...months.flatMap((d, i) => [
      bill(phone, d, `TT-${8121 + i}`, 'Festnetz und Mobilfunk', 2500),
      bill(fuel, d - 4, `TZ-${1204 + i * 19}`, 'Diesel', 6800 + i * 310),
      bill(fittings, d - 6, `BS-${330 + i * 8}`, 'Scharniere und Schrauben', 9200 + i * 640),
      ...(d === 82 ? [twice] : [bill(wood, d - 9, `HJ-${5800 + i * 101}`, 'Leimholz und Leisten', 41000 + i * 2750)]),
    ]),
    // Noch einmal gescannt.
    twice,
    bill(store, 38, 'BB-70112', 'Schleifpapier und Dübel', 16800), bill(store, 33, 'BB-70391', 'Akkuschrauber', 9954),
    bill(card, 27, 'KK-11', 'Kartenumsätze des Monats', 41237, 0),
  ],
  inFolder: [bill(fittings, 5, 'BS-377', 'Griffe', 5900)],
  quote: { number: 'AG-0002', customer: 'Bäckerei Morgenrot', daysAgo: 7, items: [{ name: 'Verkaufstheke aufarbeiten', quantity: 14, unit: 'Stunde', unitCents: 5800 }] },
  invoices: [{ id: 'r1', number: 'RE-0003', customer: 'Gasthof Zum Zapfen', grossCents: 142800, daysAgo: 30, dueDaysAgo: 16 }],
  transactions: [
    ...months.filter((d) => d !== 112).map((d) => ({ daysAgo: d - 2, name: 'Turmfunk Telekom GmbH', purpose: 'Lastschrift Kundennummer 55120', cents: -2975 })),
    { daysAgo: 25, name: 'Burgbank Kreditkarten', purpose: 'Abrechnung KK-11', cents: -41237 },
    { daysAgo: 12, name: 'Familie Birkenhain', purpose: 'Rechnung 2025-117', cents: 95200 },
    { daysAgo: 74, name: 'Holzhandel Jahresring', purpose: 'HJ-6103', cents: -73542 },
  ],
  contacts: ['Holzhandel Jahresring', 'Turmfunk Telekom GmbH', 'Beschläge Scharnier KG'],
  rules: [],
  categories: ['Wareneinkauf', 'Telekommunikation', 'Kfz-Kosten', 'Werkzeuge und Kleingeräte', 'Miete', 'Buchführungskosten', 'Privatentnahmen'],
};
