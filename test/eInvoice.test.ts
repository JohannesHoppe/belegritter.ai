import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { decide } from '../src/core/decide.ts';
import { readInvoice, type InvoiceData } from '../src/core/eInvoice.ts';
import { readText } from '../src/core/readText.ts';
import { parseXml } from '../src/core/xml.ts';
import { readDocument } from '../src/documents/readDocument.ts';
import { xmlText } from '../src/documents/xmlText.ts';
import { checkFile } from '../src/flow/inbox.ts';
import { inventedIban } from '../testdaten/belege.ts';
import { createEInvoice } from '../testdaten/eRechnung.ts';

const source = join(import.meta.dirname, '..', 'testdaten', 'fremd', 'e-rechnung');
const corpus = join(source, 'zugferd-corpus');
const suite = join(source, 'xrechnung-testsuite');
const file = (dir: string, name: string) => new Uint8Array(readFileSync(join(dir, name)));
const xml = (dir: string, name: string) => xmlText(file(dir, name));
const iban = inventedIban('4711');
const simple = xml(corpus, 'EN16931_Einfach.ubl.xml');

/** Die Positionen stehen je Format in eigener Reihenfolge, und Nachlässe heißen verschieden. */
const comparable = ({ positions, doubts, ibans, ...values }: Pick<InvoiceData, 'positions' | 'ibans'> & { doubts?: string[] }) =>
  ({ ...values, doubts: doubts ?? [], ibans: [...ibans].sort(), positions: positions.map((p) => `${p.netCents} ${p.taxPercent}`).sort() });
const sumFits = ({ positions, grossCents, foreign }: Pick<InvoiceData, 'positions' | 'grossCents' | 'foreign'>) =>
  Math.abs(positions.reduce((s, p) => s + p.netCents * (100 + p.taxPercent), 0) / 100 - (grossCents ?? foreign?.cents ?? NaN)) <= positions.length;

test('ZUGFeRD und XRechnung: dieselbe Rechnung ergibt als PDF, als CII und als UBL dieselben Angaben', async (t) => {
  const names = readdirSync(corpus).filter((f) => f.endsWith('.pdf')).map((f) => f.slice(0, -4));
  assert.ok(names.length >= 20);
  await Promise.all(names.map((name) => t.test(name, async () => {
    const cii = readInvoice(xml(corpus, `${name}.cii.xml`));
    assert.deepEqual(comparable(readInvoice(xml(corpus, `${name}.ubl.xml`))), comparable(cii));
    assert.ok(cii.supplier && cii.number && cii.date && sumFits(cii));
    // Auf dem PDF können weitere Bankverbindungen gedruckt sein, und die Sammlung datiert die XRechnungen im PDF anders.
    const printed = readText(await readDocument(file(corpus, `${name}.pdf`), 'ohne-modelle'));
    const { ibans, ...pdf } = comparable({ ...printed, ...(name.startsWith('XRECHNUNG') ? { date: cii.date } : {}) });
    // Eine Gutschrift, die der Kunde selbst ausstellt, ist in den Daten eine Rechnung. Darüber soll der Nutzer entscheiden.
    const selfBilled = /TypeCode>389</.test(xml(corpus, `${name}.cii.xml`));
    if (selfBilled) { assert.match(pdf.doubts.join(), /Gedruckt ist es eine Gutschrift/); pdf.doubts = []; }
    const { ibans: expectedIbans, ...expected } = comparable(cii);
    assert.deepEqual(pdf, { ...expected, electronic: true });
    assert.ok(expectedIbans.every((iban) => ibans.includes(iban)));
  })));
});

test('XRechnung-Testsuite: beide Schreibweisen ergeben dasselbe, und die Positionen ergeben die Summe', () => {
  const names = readdirSync(suite);
  for (const name of names) assert.ok(sumFits(readInvoice(xml(suite, name))), name);
  const pairs = names.filter((n) => n.endsWith('_ubl.xml') && names.includes(n.replace('_ubl.xml', '_uncefact.xml')));
  assert.ok(pairs.length >= 18);
  for (const name of pairs) assert.deepEqual(comparable(readInvoice(xml(suite, name))), comparable(readInvoice(xml(suite, name.replace('_ubl.xml', '_uncefact.xml')))), name);
});

test('eine E-Rechnung im Einzelnen', () => {
  assert.deepEqual(readInvoice(simple), {
    kind: 'invoice', supplier: 'Lieferant GmbH', number: '471102', date: '2018-03-05', grossCents: 52987, ibans: [], doubts: [],
    positions: [{ text: 'Trennblätter A4', netCents: 19800, taxPercent: 19 }, { text: 'Joghurt Banane', netCents: 27500, taxPercent: 7 }],
  });
  const credit = readInvoice(xml(corpus, 'ubl-tc434-creditnote1.xml'));
  assert.equal(credit.kind, 'creditNote');
  assert.equal(credit.grossCents, -10011);
  assert.ok(sumFits(credit));
});

test('der Empfänger zählt: eigene Rechnung, fremde Rechnung, selbst ausgestellte Gutschrift', () => {
  assert.equal(readInvoice(simple, 'Kunden AG Mitte').foreignNames, undefined);
  assert.deepEqual(readInvoice(simple, 'Elektro Ritterberg').foreignNames, ['Kunden AG Mitte']);
  assert.equal(readInvoice(simple, 'Lieferant GmbH').supplier, undefined);
});

test('fremde Währung, Abschlag und beschädigte Daten führen zur Rückfrage', () => {
  const usd = readInvoice(simple.replace(/(DocumentCurrencyCode>)EUR/, '$1USD'));
  assert.deepEqual([usd.grossCents, usd.foreign], [undefined, { currency: 'USD', cents: 52987 }]);
  assert.match(readInvoice(simple.replace(/(PayableAmount[^>]*>)529\.87/, '$1100.00')).doubts.join(), /Teil angerechnet/);
  assert.deepEqual(readInvoice(simple.replace(/(PayableAmount[^>]*>)529\.87/, '$10.00')).doubts, []);
  const broken = readText(simple.slice(0, 3000));
  assert.match(broken.doubts!.join(), /beschädigt/);
  assert.equal(broken.grossCents, undefined);
  assert.match(readText(`${simple}\n${simple}`).doubts!.join(), /mehrere E-Rechnungen/);
});

test('steht gedruckt etwas anderes als in den Daten, wird gefragt', () => {
  const printed = (total: string) => readText(`Rechnung\nRechnungsnummer: 471102\nDatum: 05.03.2018\nGesamtbetrag ${total} €\nIBAN ${iban}\n${simple}`);
  assert.equal(printed('529,87').doubts, undefined);
  assert.deepEqual(printed('529,87').ibans, [iban]);
  const different = printed('52,98');
  assert.deepEqual(different.doubts, ['Gedruckt und in den Daten der E-Rechnung steht Verschiedenes für den Betrag: 52,98 € und 529,87 €.']);
  const { action, questions } = decide({ id: '1', ...different }, { rules: [], booked: [], today: '2018-03-06' });
  assert.equal(action, 'ask');
  assert.ok(questions.some((q) => q.reason === 'mismatch'));
});

test('ZUGFeRD: ein PDF, dessen Anhang eine andere Summe nennt, fällt auf', async () => {
  const { content } = await createEInvoice('ZUGFeRD', { supplier: 'Zinnenbau GmbH', number: 'Z-1', date: '2026-12-01' });
  const read = async (pdf: Uint8Array) => readText(await readDocument(pdf, 'ohne-modelle'), 'Elektro Ritterberg');
  const honest = await read(content);
  assert.deepEqual([honest.supplier, honest.number, honest.grossCents, honest.doubts], ['Zinnenbau GmbH', 'Z-1', 52987, undefined]);
  // Gleich lang, damit das PDF heil bleibt.
  const forged = Buffer.from(Buffer.from(content).toString('latin1').replaceAll('529.87', '929.87'), 'latin1');
  assert.match((await read(new Uint8Array(forged))).doubts!.join(), /529,87 € und 929,87 €/);
});

test('XML von Fremden: nichts wird nachgeladen, vervielfacht oder geraten', () => {
  assert.deepEqual(parseXml('<?xml version="1.0"?><!-- x --><a:b c="1 &amp; 2"><d/>A&#246;<![CDATA[<e>]]></a:b>'), { name: 'b', attributes: { c: '1 & 2' }, children: [{ name: 'd', attributes: {}, children: [], text: '' }], text: 'Aö<e>' });
  const bad = ['<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>', '<a>&x;</a>', '<a><b></a>', '<a', '<a b=1/>', '', '<a>&#x110000;</a>', '<a>'.repeat(100) + '</a>'.repeat(100)];
  for (const text of bad) assert.throws(() => parseXml(text), /beschädigt/, text.slice(0, 40));
});

test('der Beleg-Ordner nimmt E-Rechnungen, aber kein anderes XML', () => {
  assert.deepEqual(checkFile('rechnung.xml', file(corpus, 'EN16931_Einfach.cii.xml')), { type: 'application/xml' });
  assert.deepEqual(checkFile('Rechnung.XML', file(corpus, 'EN16931_Einfach.ubl.xml')), { type: 'application/xml' });
  assert.ok('why' in checkFile('andere.xml', new TextEncoder().encode('<konto/>')));
  assert.ok('why' in checkFile('rechnung.xml', file(corpus, 'EN16931_Einfach.pdf')));
});

test('ohne lesbares Bild zählen die eingebetteten Daten', async () => {
  const values = readText(await readDocument(file(source, 'ohne-lesbares-bild.pdf'), 'ohne-modelle'));
  assert.deepEqual([values.number, values.grossCents, values.positions.length], ['00.123.456.7-2018-1', 116340, 1]);
});

test('gedruckt steht eine andere Art oder ein anderer Absender als in den Daten', () => {
  assert.match(readText(`Rechnungskorrektur\nGesamtbetrag 529,87 €\n${simple}`).doubts!.join(), /Gedruckt ist es eine Gutschrift/);
  const other = 'Drachenfels GmbH\nBurgweg 1\n12345 Musterstadt\nKunden AG Mitte\nHauptstraße 5\n12345 Musterstadt\nGesamtbetrag 529,87 €\n';
  assert.match(readText(other + simple, 'Kunden AG Mitte').doubts!.join(), /Drachenfels GmbH und Lieferant GmbH/);
  assert.equal(readText(other.replace('Drachenfels', 'Lieferant') + simple, 'Kunden AG Mitte').doubts, undefined);
});

test('präparierte Daten halten das Programm nicht auf', { timeout: 20_000 }, () => {
  const start = performance.now();
  readText('<Invoice '.repeat(100_000));
  readText(`${' '.repeat(200_000)}B\nGesamtbetrag${' '.repeat(200_000)}B\n${simple}`);
  readText('<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"></Invoice>'.repeat(20_000));
  assert.ok(performance.now() - start < 5000, `${Math.round(performance.now() - start)} ms`);
  assert.throws(() => parseXml('<a>&valueOf;</a>'), /beschädigt/);
});

test('schuldet der Empfänger die Umsatzsteuer, steht es auch in den Daten', () => {
  for (const kind of ['ubl', 'uncefact']) assert.equal(readInvoice(xml(suite, `01.21a-INVOICE_${kind}.xml`)).taxOnMe, true, kind);
  assert.equal(readInvoice(simple).taxOnMe, undefined);
});
