import { bill, type Business } from '../../src/practice/business.ts';

const hosting = { supplier: 'Wolkenburg Hosting S.à r.l.', address: '12 Rue des Remparts, L-1855 Luxemburg', iban: 'LU981234567890125001' }; // prüfung-ausnahme: erfunden, die Hilfe für Beispiele kann nur deutsche
const phone = { supplier: 'Turmfunk Telekom GmbH', address: 'Signalstraße 7, 10001 Beispielstadt', iban: 'DE80123456780000001001' };
const backup = { supplier: 'Tresorwacht Backup GmbH', address: 'Panzergasse 3, 20002 Beispielhausen', iban: 'DE62123456780000015002' };
const hardware = { supplier: 'Blechkiste Computerhandel', address: 'Platinenweg 17, 30003 Beispielheim', iban: 'DE35123456780000015003' };
const office = { supplier: 'Steuerbüro Federkiel', address: 'Tintengasse 3, 12345 Musterstadt', iban: 'DE19123456780000002002' };
const pixels = { supplier: 'Pixel Forge Inc.', address: '500 Anvil Street, Springfield, IL 62701, USA', iban: '' };
const reverse = 'Steuerschuldnerschaft des Leistungsempfängers.';

/** Ein IT-Techniker allein: viele kleine Abos, Hardware für Kunden, Wartung zum festen Preis. */
export const itService: Business = {
  company: 'IT-Service Kabelsalat', address: ['Steckergasse 4', '12345 Musterstadt'], about: { trades: ['it'], text: '' },
  booked: [121, 91, 61, 31].flatMap((d, i) => [
    { paper: { ...bill(hosting, d, `WH-${88120 + i * 37}`, 'Server und Speicher', 24000, 0), note: reverse }, category: 'Fremdleistungen §13b' },
    { paper: bill(phone, d - 2, `TT-${7201 + i}`, 'Glasfaser und Mobilfunk', 6900), category: 'Telekommunikation' },
    { paper: bill(backup, d - 4, `TB-${1901 + i}`, 'Sicherung für 12 Geräte', 4800), category: 'EDV-Kosten' },
    { paper: bill(office, d - 6, `FK-${1201 + i}`, 'Laufende Buchführung', 11000), category: 'Buchführungskosten' },
  ]),
  unpaid: [],
  waiting: [
    { ...bill(hosting, 2, 'WH-88268', 'Server und Speicher', 24000, 0), note: reverse },
    bill(phone, 3, 'TT-7205', 'Glasfaser und Mobilfunk', 6900),
    bill(hardware, 6, 'BC-5510', 'Notebook 14 Zoll', 99916),
    bill(hardware, 6, 'BC-5511', 'Notebook 14 Zoll', 99916),
    bill(office, 1, 'FK-1205', 'Jahresabschluss', 148000),
    { ...bill(pixels, 9, 'PF-30417', 'Pro plan, 1 seat, monthly', 4500, 0), currency: 'USD' },
  ],
  inFolder: [bill(hardware, 2, 'BC-5533', 'Netzwerkkabel und Dose', 4370)],
  quote: { number: 'AG-0901', customer: 'Tischlerei Hobelspan', daysAgo: 8, items: [{ name: 'Netzwerk im Büro einrichten', quantity: 6, unit: 'Stunde', unitCents: 9500 }, { name: 'WLAN-Zugangspunkt', quantity: 2, unit: 'Stück', unitCents: 14900 }] },
  invoices: [
    { id: 'r1', number: 'RE-1201', customer: 'Praxis Nord GmbH', grossCents: 35700, daysAgo: 12, dueDaysAgo: -2 },
    { id: 'r2', number: 'RE-1202', customer: 'Praxis Nord MVZ', grossCents: 35700, daysAgo: 12, dueDaysAgo: -2 },
    { id: 'r3', number: 'RE-1188', customer: 'Autohaus Radkappe', grossCents: 78540, daysAgo: 49, dueDaysAgo: 35 },
    { id: 'r4', number: 'RE-1204', customer: 'Tischlerei Hobelspan', grossCents: 59500, daysAgo: 10, dueDaysAgo: -4 },
  ],
  transactions: [
    { daysAgo: 1, name: 'Praxis Nord', purpose: 'Wartung', cents: 35700 },
    { daysAgo: 1, name: 'Wolkenburg Hosting S.à r.l.', purpose: 'WH-88268', cents: -24000 },
    { daysAgo: 2, name: 'Tresorwacht Backup GmbH', purpose: 'Lastschrift Mandat 4471', cents: -5712 },
    { daysAgo: 3, name: 'Tischlerei Hobelspan', purpose: 'RE-1204 erste Rate', cents: 30000 },
    { daysAgo: 5, name: 'Blechkiste Computerhandel', purpose: 'BC-5510 BC-5511', cents: -237800 },
    { daysAgo: 8, name: 'Pixel Forge Inc.', purpose: 'Kartenzahlung 45,00 USD', cents: -4170 },
    { daysAgo: 8, name: 'Burgbank', purpose: 'Auslandseinsatzentgelt Karte', cents: -73 },
    { daysAgo: 7, name: 'Supermarkt Einkaufskorb', purpose: 'Kartenzahlung', cents: -4316 },
  ],
  contacts: ['Turmfunk Telekom GmbH', 'Tresorwacht Backup GmbH', 'Blechkiste Computerhandel', 'Steuerbüro Federkiel'],
  rules: [],
  categories: ['Fremdleistungen §13b', 'Fremdleistungen §13b Drittland', 'Lizenzen und Konzessionen §13b', 'Lizenzen und Konzessionen §13b Drittland', 'Telekommunikation', 'EDV-Kosten', 'Buchführungskosten', 'Abschluss- und Prüfungskosten', 'Wareneinkauf', 'Geringwertige Wirtschaftsgüter', 'Betriebs-und Geschäftsausstattung', 'Privatentnahmen'],
};
