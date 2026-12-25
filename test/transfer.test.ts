import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Receipt } from '../src/core/decide.ts';
import { describeRule } from '../src/core/describeRule.ts';
import { ownTaxNumber, taxNamed, transferWish } from '../src/core/transferSentence.ts';
import { checkRule } from '../src/core/rules.ts';
import { inventedIban } from '../testdaten/belege.ts';
import { bankText, howPaid, planTransfer, type TransferFacts } from '../src/core/transfer.ts';

const iban = inventedIban('3003'), other = inventedIban('1001');
const receipt: Receipt = { id: 'a', kind: 'invoice', supplier: 'Drachenfels Elektrogroßhandel GmbH', number: 'DE-55071', date: '2026-12-10', grossCents: 17857, ibans: [iban], positions: [] };
const plan = (more: Partial<TransferFacts> = {}, changes: Partial<Receipt> = {}) =>
  planTransfer({ receipt: { ...receipt, ...changes }, text: 'Bitte überweisen Sie den Betrag bis 24.12.2026.', categories: ['Waren'], openCents: 17857, rules: [], knownIbans: [iban], ...more });
const rule = (more: object) => checkRule({ type: 'transfer', name: 'Umsatzsteuer', text: 'So überweise ich die Umsatzsteuer.', when: { suppliers: ['Finanzamt Burgstadt'] }, prepare: 'always', ...more });

test('der Beleg sagt, wie er bezahlt wird', () => {
  const cases: Record<string, string[]> = {
    debit: [
      'Der Rechnungsbetrag wird am 15.12.2026 von Ihrem Konto abgebucht.', 'Wir buchen den Betrag in den nächsten Tagen ab.', 'Zahlungsart: SEPA-Lastschrift. Fällig am 15.12.2026', 'Der Betrag wird per\nBankeinzug eingezogen.',
      'Bitte überweisen Sie nicht, der Betrag wird abgebucht.', '<cbc:PaymentMeansCode name="x">59</cbc:PaymentMeansCode>',
    ],
    paid: ['Der Betrag wurde bereits bezahlt.', 'Betrag dankend erhalten', 'Bezahlt mit PayPal', 'Zahlungsart: Kreditkarte', 'Ihre Kreditkarte wurde mit 12,00 € belastet.', 'Offener Betrag: 0,00 €', '<ram:SpecifiedTradeSettlementPaymentMeans>\n<ram:TypeCode>48</ram:TypeCode>'],
    transfer: ['Bitte überweisen Sie 39,90 €.', 'Zahlbar innerhalb von 14 Tagen auf IBAN DE22', 'Zahlungsziel: 14 Tage', 'Zahlungsart: Überweisung', '<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>58</ram:TypeCode>'],
    unclear: ['', 'Vielen Dank für Ihren Auftrag. IBAN DE22', 'Zahlung per Überweisung oder Lastschrift', 'Bereits bezahlt per PayPal. Sonst bitte überweisen.', 'Barbara Karteikarte', 'Wir ziehen ein Fazit und danken.'],
  };
  for (const [how, texts] of Object.entries(cases)) for (const text of texts) assert.equal(howPaid(text), how, text);
});

test('unbezahlt und selbst zu zahlen: Die Überweisung ist fertig bis auf das Übermitteln', () => {
  assert.deepEqual(plan(), { action: 'prepare', why: 'Der Beleg bittet um eine Überweisung.', transfer: { recipient: 'Drachenfels Elektrogrosshandel GmbH', iban, cents: 17857, purpose: 'Rechnung DE-55071 vom 10.12.2026' } });
  const partly = plan({ openCents: 5000 });
  assert.equal(partly.action === 'prepare' && partly.transfer.cents, 5000, 'nur was noch offen ist');
});

test('abgebucht, bezahlt oder Gutschrift: keine Überweisung', () => {
  for (const [p, why] of [
    [plan({ text: 'Wird abgebucht: ja, der Betrag wird abgebucht.' }), /abgebucht/], [plan({ text: 'Bezahlt mit PayPal' }), /schon bezahlt/], [plan({ openCents: 0 }), /schon bezahlt/], [plan({}, { kind: 'creditNote' }), /Gutschrift/],
    [plan({ rules: [rule({ prepare: 'never', text: 'Drachenfels nie überweisen', when: { suppliers: ['Drachenfels'] } })] }), /nie überweisen/],
  ] as const) {
    assert.equal(p.action, 'none');
    assert.match(String(p.why), why);
  }
});

test('im Zweifel wird gefragt, bei fehlenden Angaben ohne Vorschlag', () => {
  const unclear = plan({ text: 'Danke für den Auftrag.' });
  assert.ok(unclear.action === 'ask' && unclear.transfer && /nicht eindeutig/.test(unclear.why.join()));
  for (const [p, why] of [
    [plan({}, { ibans: [other] }), /möglicher Betrug/], [plan({ knownIbans: [] }, { ibans: [iban, other] }), /mehrere Bankverbindungen/], [plan({ knownIbans: [] }, { ibans: [] }), /keine gültige IBAN/], [plan({ knownIbans: [] }, { ibans: ['DE00123456780000003003'] }), /keine gültige IBAN/],
    [plan({}, { foreign: { currency: 'USD', cents: 2000 } }), /fremder Währung/], [plan({}, { supplier: '' }), /Name des Empfängers/],
  ] as const) {
    assert.ok(p.action === 'ask' && p.transfer === undefined, String(why));
    assert.match(p.why.join(' '), why);
  }
  assert.equal(plan({}, { ibans: [other, iban] }).action, 'prepare', 'eine bekannte darunter genügt');
  const before = plan({}, { ibans: [] });
  assert.ok(before.action === 'ask' && before.transfer?.iban === iban, 'die von früher ist nur ein Vorschlag');
});

test('Umsatzsteuer ans Finanzamt: Regel mit eigenem Verwendungszweck, Steuernummer und IBAN', () => {
  const tax = { rules: [rule({ when: { suppliers: ['Finanzamt Burgstadt'], words: ['Umsatzsteuer'] }, purpose: 'Umsatzsteuervorauszahlung {Vormonat} {Jahr des Vormonats}, St.-Nr. {Steuernummer}', iban })], text: 'Übertragungsprotokoll zur Umsatzsteuer-Voranmeldung', knownIbans: [], taxNumber: '12/345/67890' };
  const office = { supplier: 'Finanzamt Burgstadt', ibans: [], date: '2027-01-10' };
  const done = plan(tax, office);
  assert.deepEqual(done.action === 'prepare' && done.transfer, { recipient: 'Finanzamt Burgstadt', iban, cents: 17857, purpose: 'Umsatzsteuervorauszahlung Dezember 2026, St.-Nr. 12/345/67890' });
  const { taxNumber: _, ...without } = tax;
  const asked = plan(without, office);
  assert.ok(asked.action === 'ask' && /fehlt deine Steuernummer/.test(asked.why.join()));
  assert.equal(plan({ ...tax, text: 'Bescheid über Einkommensteuer' }, office).action, 'ask', 'andere Schreiben des Amts nicht');
});

test('eine Regel überstimmt nicht, was auf dem Beleg steht, und zwei Regeln nicht einander', () => {
  const always = rule({ when: { suppliers: ['Drachenfels'] } });
  assert.equal(plan({ rules: [always], text: 'Danke' }).action, 'prepare');
  for (const more of [{ text: 'Der Betrag wird abgebucht.' }, { text: 'Bezahlt mit PayPal' }, { rules: [always, rule({ prepare: 'never', when: { suppliers: ['Drachenfels'] } })] }]) assert.equal(plan({ rules: [always], ...more }).action, 'ask');
  const long = plan({ rules: [rule({ when: { suppliers: ['Drachenfels'] }, purpose: `{Belegnummer} ${'lang '.repeat(30)}` })] });
  assert.ok(long.action === 'ask' && /erlaubt sind 140/.test(long.why.join()));
});

test('Regel: verständlich beschrieben, Unbekanntes abgelehnt', () => {
  assert.match(describeRule(rule({ purpose: 'USt {Monat}', iban })), /immer eine Überweisung vor an DE\d\d 1234 5678 0000 0030 03\. Als Verwendungszweck schreibe ich „USt \{Monat\}“\. \{Monat\} und \{Jahr\} sind die vom Belegdatum\..* Übermitteln musst du/);
  assert.match(describeRule(rule({ prepare: 'never' })), /nie eine Überweisung/);
  for (const [more, why] of [[{ purpose: '{Mond}' }, /Platzhalter \{Mond\}/], [{ iban: 'DE00123456780000003003' }, /IBAN/], [{ prepare: 'oft' }, /immer oder nie/], [{ when: { fromCents: 1 } }, /Empfänger/], [{ prepare: 'never', purpose: 'x' }, /kein/]] as const) assert.throws(() => rule(more), why);
});

test('Banktext: nur erlaubte Zeichen', () => assert.equal(bankText('Müller & Söhne – Größe „9“ é'), 'Mueller + Soehne - Groesse 9 e'));

test('aus dem Satz: immer oder nie, Verwendungszweck mit Platzhaltern, IBAN', () => {
  assert.deepEqual(transferWish('Für die Umsatzsteuervorauszahlung ans Finanzamt Burgstadt soll der Überweisungszweck so aussehen: Umsatzsteuer Vormonat Jahr des Vormonats, St.-Nr. Steuernummer'),
    { prepare: 'always', purpose: 'Umsatzsteuer {Vormonat} {Jahr des Vormonats}, St.-Nr. {Steuernummer}' });
  assert.deepEqual(transferWish(`Bereite für Drahtwerk Klinke immer eine Überweisung vor, Verwendungszweck „Kunde 4711, nie ändern {Belegnummer}“ an ${iban.replace(/(.{4})/g, '$1 ').trim()}`), { prepare: 'always', purpose: 'Kunde 4711, nie ändern {Belegnummer}', iban });
  for (const text of ['Bereite für Turmhost niemals eine Zahlung vor', 'Für Turmhost keine Überweisung vorbereiten', 'Turmhost nie überweisen']) assert.deepEqual(transferWish(text), { prepare: 'never' }, text);
  assert.deepEqual(transferWish('Wenn ein Beleg vom Finanzamt kommt, bereite immer eine Zahlung vor.'), { prepare: 'always' });
  for (const text of ['Turmhost ist immer Internet', 'Die Miete muss bis zum 3. bezahlt sein', 'Die Miete muss ich immer bis zum 3. überweisen, sonst sag Bescheid', 'Belege von der Post sind Porto']) assert.equal(transferWish(text), undefined, text);
});

test('die Steuerart gehört zur Bedingung, nicht aus dem Verwendungszweck', () => {
  assert.equal(taxNamed('Für die Umsatzsteuervorauszahlung ans Finanzamt: Zweck „Gewerbesteuer“'), 'Umsatzsteuer');
  for (const text of ['Finanzamt immer überweisen, Verwendungszweck: Umsatzsteuer {Monat}', 'Meine Steuernummer steht im Zweck', 'Der Steuerberater bekommt immer eine Überweisung']) assert.equal(taxNamed(text), undefined, text);
});

test('die eigene Steuernummer, und nur die eigene', () => {
  assert.equal(ownTaxNumber('Meine Steuernummer ist 12/345/67890.'), '12/345/67890');
  assert.equal(ownTaxNumber('meine St.-Nr. lautet 123 456 78901'), '123 456 78901');
  for (const text of ['Wo steht meine Steuernummer?', 'Die Steuernummer der Schmiede ist 12/345/67890', 'Meine Steuernummer ist 12345']) assert.equal(ownTaxNumber(text), undefined, text);
});
