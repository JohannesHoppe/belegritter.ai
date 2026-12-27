import { bill, type Business } from '../../src/practice/business.ts';

const rooms = { supplier: 'Hausverwaltung Treppenhaus', address: 'Giebelstraße 4, 12345 Musterstadt', iban: 'DE72123456780000018001' };
const center = { supplier: 'Abrechnungszentrum Rezeptfix GmbH', address: 'Stempelweg 11, 20002 Beispielhausen', iban: '' };
const supplies = { supplier: 'Praxisbedarf Rollkur', address: 'Liegenweg 6, 10001 Beispielstadt', iban: 'DE45123456780000018002' };
const software = { supplier: 'Terminwerk Software GmbH', address: 'Kalenderplatz 1, 30003 Beispielheim', iban: 'DE18123456780000018003' };
const course = { supplier: 'Akademie Kreuzband', address: 'Muskelallee 20, 20002 Beispielhausen', iban: 'DE88123456780000018004' };

/** Eine Physiopraxis: Heilbehandlungen sind steuerfrei, aber sie ist keine Kleinunternehmerin. Vom Abrechnungszentrum kommt nur an, was nach Zuzahlungen und Gebühr übrig bleibt. */
export const physio: Business = {
  company: 'Physiotherapie Leichtfuß', legalForm: 'Freiberufler', address: ['Lindenhof 7', '12345 Musterstadt'], about: { trades: ['heilberuf'], text: 'Ich habe eine Angestellte. Abends gebe ich einen Rückenkurs.' }, taxFree: 'Umsatzsteuerbefreite Leistung nach § 4 Nr. 14 a) UStG.',
  booked: [115, 85, 55, 25].flatMap((d, i) => [
    { paper: bill(rooms, d, `HT-${701 + i}`, 'Miete Praxisräume', 118000, 0), category: 'Miete/Pacht' },
    { paper: bill(center, d - 4, `RF-${2210 + i}`, 'Gebühr für die Abrechnung', 3500 + i * 50), category: 'Nebenkosten des Geldverkehrs' },
    { paper: bill(software, d - 8, `TW-${88 + i}`, 'Terminplaner, monatlich', 3900), category: 'Lizenzen und Konzessionen' },
  ]),
  unpaid: [],
  waiting: [
    { ...bill(center, 3, 'RF-2214', 'Gebühr für die Abrechnung', 3600), note: 'Rezepte 4.800,00 €, davon Zuzahlungen in der Praxis kassiert 520,00 €. Kassenanteil 4.280,00 € abzüglich Gebühr 42,84 €, Auszahlung 4.237,16 €. Die Gebühr ist verrechnet.' },
    bill(supplies, 5, 'PR-6120', 'Massageöl und Papierauflagen', 8740),
    bill(software, 6, 'TW-92', 'Terminplaner, monatlich', 3900),
    bill(course, 9, 'AK-415', 'Fortbildung Manuelle Therapie, Teil 2', 49000, 0),
  ],
  inFolder: [bill(supplies, 1, 'PR-6131', 'Behandlungsliege, höhenverstellbar', 142000)],
  quote: { number: 'AG-0011', customer: 'Schreinerei Spanplatte', daysAgo: 6, items: [{ name: 'Rückentraining für das Team', quantity: 5, unit: 'Termin', unitCents: 9000 }] },
  invoices: [
    { id: 'r1', number: 'RE-0088', customer: 'Berta Sandkorn', grossCents: 12000, daysAgo: 20, dueDaysAgo: 6 },
    { id: 'r2', number: 'RE-0085', customer: 'Konrad Federkiel', grossCents: 18450, daysAgo: 41, dueDaysAgo: 27 },
  ],
  transactions: [
    { daysAgo: 1, name: 'Abrechnungszentrum Rezeptfix GmbH', purpose: 'Auszahlung RF-2214', cents: 423716 },
    { daysAgo: 2, name: 'Berta Sandkorn', purpose: 'RE-0088 Krankengymnastik', cents: 12000 },
    { daysAgo: 3, name: 'Emil Tannenzapfen', purpose: 'Rückenkurs Januar', cents: 12000 },
    { daysAgo: 4, name: 'Praxisbedarf Rollkur', purpose: 'PR-6120', cents: -10401 },
    { daysAgo: 5, name: 'Terminwerk Software GmbH', purpose: 'TW-92', cents: -4641 },
    { daysAgo: 6, name: 'Frieda Kieselstein', purpose: 'Gehalt Dezember', cents: -198240 },
    { daysAgo: 8, name: 'Akademie Kreuzband', purpose: 'AK-415', cents: -49000 },
  ],
  cash: { openingCents: 8000, entries: [] },
  contacts: ['Hausverwaltung Treppenhaus', 'Abrechnungszentrum Rezeptfix GmbH', 'Terminwerk Software GmbH'],
  rules: [],
};
