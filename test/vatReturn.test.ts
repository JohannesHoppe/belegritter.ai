import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crossCheck, decide, type Receipt } from '../src/core/decide.ts';
import { readText } from '../src/core/readText.ts';
import { readVatReturn } from '../src/core/vatReturn.ts';

/** Aufbau nach dem amtlichen Vordruck USt 1 A, Beträge erfunden. */
const filed = (over: { zeitraum?: string; rest?: string } = {}) => `2026
Umsatzsteuer-Voranmeldung
Steuernummer 12/345/67890
An das Finanzamt
Musterstadt
Voranmeldungszeitraum
${over.zeitraum ?? 'November'}
zum Steuersatz von 19 % 81 10.000 1.900,00
Vorsteuerbeträge aus Rechnungen 66 483,00
Verbleibende Umsatzsteuer-Vorauszahlung
Verbleibender Überschuss - bitte dem Betrag ein Minus voranstellen -
(Bitte in jedem Fall ausfüllen) ${over.rest ?? '83 1.417,00'}`;

test('liest Zeitraum und Zahlbetrag aus Kennzahl 83, auch im Quartal, einzeilig und mit Überschuss', () => {
  assert.deepEqual(readVatReturn(filed()), { cents: 141_700, period: 'November 2026', until: '2026-11-30' });
  assert.deepEqual(readVatReturn(filed({ zeitraum: 'IV. Kalendervierteljahr', rest: '83 -217,50 €' })), { cents: -21_750, period: '4. Quartal 2026', until: '2026-12-31' });
  assert.deepEqual(readVatReturn(filed({ zeitraum: '1. Quartal' }))?.until, '2026-03-31');
  assert.deepEqual(readVatReturn('Umsatzsteuer-Voranmeldung\nZeitraum: Februar 2027\nKz 81 100 19,00\nVerbleibende Umsatzsteuer-Vorauszahlung: 83 19,00 €'), { cents: 1900, period: 'Februar 2027', until: '2027-02-28' });
  assert.equal(readVatReturn('Umsatzsteuer-Voranmeldung Mai 2026\nVerbleibende Umsatzsteuer-Vorauszahlung 19,00 €')?.cents, 1900);
});

test('rät nichts: mehrere Zeiträume oder Beträge bleiben leer', () => {
  assert.deepEqual(readVatReturn(filed({ zeitraum: 'X Januar X Mai X September X I. Kalendervierteljahr' })), { cents: 141_700 });
  assert.equal(readVatReturn(`${filed()}\n83 99,00`)?.cents, undefined);
  assert.equal(readVatReturn(filed({ rest: '83' }))?.cents, undefined);
});

test('eine Rechnung der Kanzlei und der Antrag auf Dauerfristverlängerung sind keine Voranmeldung', () => {
  assert.equal(readVatReturn('Kanzlei Muster\nRechnungsnummer: 4711\nUmsatzsteuer-Voranmeldung November 2026 120,00 €\nVerbleibender Betrag 142,80 €'), undefined);
  assert.equal(readVatReturn('Antrag auf Dauerfristverlängerung\nAnmeldung der Sondervorauszahlung\n(§§ 46 bis 48 UStDV)\nVerbleibende Umsatzsteuer-Vorauszahlung 38 500,00'), undefined);
});

test('fragt einmal mit der richtigen Kategorie, auch wenn Lexware etwas anderes darauf erkennt', () => {
  const receipt: Receipt = { id: 'a', ...readText(filed(), 'Elektro Ritterberg') };
  assert.deepEqual([receipt.supplier, receipt.number, receipt.date, receipt.grossCents], ['Finanzamt', 'Umsatzsteuer-Voranmeldung November 2026', '2026-11-30', 141_700]);
  const context = { rules: [], booked: [], today: '2026-12-09' }, { action, shares, questions } = decide(receipt, context);
  assert.deepEqual([action, shares.map((s) => [s.category, s.grossCents]), questions.map((q) => q.message)], ['ask', [['Umsatzsteuer-Vorauszahlungen', 141_700]], ['Das ist deine Umsatzsteuer-Voranmeldung November 2026. Sie ist der Beleg für die Zahlung ans Finanzamt und gehört zu „Umsatzsteuer-Vorauszahlungen“. Fällig ist sie am 10.12.2026.']]);
  assert.deepEqual(['2026-12-10', '2026-12-11', '2027-03-01'].map((today) => decide(receipt, { ...context, today }).due), ['2026-12-10', '2027-01-11', '2027-01-11'], 'danach gilt die verlängerte Frist');
  const own = decide(receipt, { ...context, rules: [{ type: 'book', name: 'Finanzamt', text: 'Finanzamt ist Umsatzsteuer', when: { suppliers: ['Finanzamt'] }, category: 'Umsatzsteuer-Vorauszahlungen', autonomous: true }] });
  assert.deepEqual([own.action, own.shares.length, own.questions.length], ['ask', 1, 1], 'auch mit eigener Regel bucht er sie nicht von selbst');
  assert.deepEqual(crossCheck(receipt, { kind: 'invoice', grossCents: 190_000, date: '2026-12-08' }), []);
});

test('bei einem Überschuss sagt er, dass es eine Einnahme ist, und schlägt keine Buchung vor', () => {
  const { shares, questions } = decide({ id: 'a', ...readText(filed({ rest: '83 -217,50' })) }, { rules: [], booked: [], today: '2026-12-09' });
  assert.deepEqual(shares, []);
  assert.match(questions.map((q) => q.message).join(' '), /erstattet dir das Finanzamt 217,50.*als Einnahme an/);
});
