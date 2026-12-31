import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hotelAbroad, proofOfArrival, saleAbroad, stayedIn, vatIdFirst, worksThere } from '../src/core/tripAbroad.ts';
import { referencesOf } from '../src/knowledge/sources.ts';

const guest = 'Elektro Ritterberg GmbH\nAm Wall 3\n12345 Musterstadt\nDeutschland';

test('erkennt am Beleg, dass das Hotel im Ausland steht', () => {
  for (const [text, code] of [
    [`Hotel Seeblick\nUferweg 1\n6003 Luzern, Schweiz\n${guest}\n2 Nächte Übernachtung CHF 380.00`, 'CH'],
    [`Hotel Seeblick\n6003 Luzern\nÜbernachtung\nTotal CHF 380.00`, 'CH'],
    [`Gasthof Alpenblick\nDorfplatz 2\n5020 Salzburg\nUID: ATU12345678\n${guest}\nLogis 120,00 €`, 'AT'],
    [`Hotel du Port\n12 rue du Quai\n67000 Strasbourg\nFrance\n${guest}\nOvernight stay 140,00 €`, 'FR'],
  ] as const) assert.equal(stayedIn(text), code, text);
});

test('schweigt bei Hotels in Deutschland, bei Buchungsportalen und bei anderen Rechnungen aus dem Ausland', () => {
  for (const text of [
    `Hotel Österreich\nLange Gasse 4\n01067 Dresden\n${guest}\nÜbernachtung 89,00 €`,
    `Berghotel\nTalweg 1\n01814 Bad Schandau, Sächsische Schweiz\n${guest}\nÜbernachtung 89,00 €`,
    `Booking.com B.V.\nAmsterdam\nNiederlande\n${guest}\nHotel Adler, Musterstadt, Übernachtung 89,00 €`,
    `Cloud Services Ltd\nDublin\nIreland\n${guest}\nServer 20,00 €`,
    'Hotel am Markt\nÜbernachtung 89,00 €', '',
  ]) assert.equal(stayedIn(text), undefined, text);
});

test('nur Arbeit beim Kunden zählt, nicht die aus der Ferne', () => {
  for (const text of ['Schulung, 2 Tage', 'Workshop\nAnfahrt', 'Beratung vor Ort', 'Montage der Schaltanlage', 'Online-Vorbereitung\nSchulung\nReisekosten']) assert.equal(worksThere(text), true, text);
  for (const text of ['Schulung remote', 'Online-Workshop', 'Entwicklung einer Website', 'Beratung per Telefon', 'Softwarelizenz', '']) assert.equal(worksThere(text), false, text);
});

test('beim Angebot rät er zum Antrag vor der Reise, bei Hotelbeleg und Rechnung sagt er, dass es nachträglich geht', () => {
  const offer = (country: string, text = 'Schulung', kind: 'quotation' | 'invoice' = 'quotation') => saleAbroad({ customer: 'Seilbahn Muster AG', country, kind, text }, '2027-01-10');
  const swiss = offer('CH')!, french = offer('FR')!;
  assert.match(swiss.text, /in der Schweiz.*vor der Reise.*auch nachträglich/);
  assert.match(french.text, /in Frankreich.*immer vor der Reise/);
  assert.doesNotMatch(french.text, /nachträglich/);
  for (const code of ['DE', 'US', 'GB']) assert.equal(offer(code), undefined, code);
  assert.equal(offer('CH', 'Schulung remote'), undefined);
  const hotel = hotelAbroad('Hotel Seeblick\n6003 Luzern, Schweiz\nÜbernachtung', '2027-02-15')!;
  assert.match(hotel.text, /Hast du dort gearbeitet.*Steht die Reise noch bevor.*schon vorbei.*nachträglich/);
  assert.notEqual(hotel.key, swiss.key);
  assert.equal(hotel.key, offer('CH', 'Schulung', 'invoice')!.key, 'zu einer Reise gehört ein Hinweis');
  assert.equal(referencesOf([hotel.topic])[0]?.form, true, 'mit Knopf zum Antrag');
});

test('der Nachweis der Ankunft gehört nur zur steuerfreien Lieferung ins EU-Ausland', () => {
  const sale = { customer: 'Bergladen Muster GmbH', country: 'AT', kind: 'invoice', text: 'Holzkisten' } as const;
  assert.match(proofOfArrival({ ...sale, goodsInEu: true }, '2027-01-10')!.text, /Bergladen Muster GmbH.*angekommen.*Steuerberater/);
  assert.equal(proofOfArrival(sale, '2027-01-10'), undefined, 'eine Dienstleistung');
  assert.equal(proofOfArrival({ ...sale, kind: 'quotation', goodsInEu: true }, '2027-01-10'), undefined, 'noch nichts geliefert');
});

test('die USt-IdNr. prüfen lässt er beim Angebot, solange noch nichts geliefert ist', () => {
  const sale = { customer: 'Bergladen Muster GmbH', country: 'AT', kind: 'quotation', text: 'Holzkisten' } as const;
  assert.match(vatIdFirst({ ...sale, goodsInEu: true }, '2027-01-10')!.text, /Bergladen Muster GmbH.*vor der Lieferung.*Steuerberater/);
  assert.equal(vatIdFirst(sale, '2027-01-10'), undefined, 'eine Dienstleistung');
  assert.equal(vatIdFirst({ ...sale, kind: 'invoice', goodsInEu: true }, '2027-01-10'), undefined, 'dann zählt der Nachweis der Ankunft');
});
