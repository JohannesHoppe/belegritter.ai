/** Versteht ein echtes lokales Modell die Sätze? Braucht Ollama und das Modell aus BELEGRITTER_MODELL. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chooseCommand } from '../../src/agent/chooseCommand.ts';
import { localModel } from '../../src/agent/localModel.ts';
import { translateRule } from '../../src/agent/translateRule.ts';
import type { Wish } from '../../src/core/commands.ts';
import type { Rule } from '../../src/core/rules.ts';

const model = localModel(process.env.BELEGRITTER_MODELL_URL ?? 'http://127.0.0.1:11434/v1', process.env.BELEGRITTER_MODELL ?? 'gemma3');
/** Alle Kategorien für Ausgaben, wie Lexware Office sie im Testkonto führt. */
const categories = JSON.parse(await readFile(new URL('../fixtures/kategorien.json', import.meta.url), 'utf8')) as string[];

const has = (rule: Rule, type: Rule['type'], supplier: string, category?: string) =>
  rule.type === type && (rule.type === 'expect' ? rule.payees : rule.when.suppliers)?.includes(supplier) && (category === undefined || (rule.type === 'book' && rule.category === category && rule.when.words === undefined));
const cases: [string, (rule: Rule) => unknown][] = [
  ['Neue Regel: Wenn du eine Tankquittung unter 10 € hast, buche es immer als privat.', (r) => has(r, 'book', 'Aral', 'Privatentnahmen') && r.type === 'book' && r.when.toCents === 999],
  ['Neue Regel: Wenn du etwas bei Amazon hast über 100 €, dann nicht automatisch buchen, sondern mir vorlegen.', (r) => has(r, 'ask', 'Amazon') && r.type === 'ask' && r.when.fromCents === 10001],
  ['Neue Regel: Rechnungen von der Telekom sind immer Telekommunikation.', (r) => has(r, 'book', 'Telekom', 'Telekommunikation') && r.type === 'book' && r.when.toCents === undefined],
  ['Neue Regel: Das Finanzamt muss spätestens am 10. des Monats überwiesen sein. Wenn du so etwas nicht findest, dann weise mich darauf hin.', (r) => has(r, 'expect', 'Finanzamt') && r.type === 'expect' && r.dueDay === 10],
  ['Turmhost ist immer Internet', (r) => has(r, 'book', 'Turmhost', 'Internet')],
  ['Rechnungen vom Steuerbüro Federkiel ab 1.000 € sind der Jahresabschluss', (r) => has(r, 'book', 'Steuerbüro Federkiel', 'Abschluss- und Prüfungskosten') && r.type === 'book' && r.when.fromCents === 100000],
  ['Belege von der Deutschen Post gehören zum Porto', (r) => has(r, 'book', 'Deutsche Post', 'Porto')],
  ['Alles von Raubritter Werbeartikel will ich selbst sehen', (r) => has(r, 'ask', 'Raubritter Werbeartikel')],
  ['Turmfunk ist mein Handyvertrag', (r) => has(r, 'book', 'Turmfunk') && r.type === 'book' && ['Mobil', 'Telekommunikation'].includes(r.category)],
  ['Rechnungen von Burgdruck sind Visitenkarten', (r) => has(r, 'book', 'Burgdruck', 'Geschäftspapier/Visitenkarten')],
  ['Was von Stadtwerke Zinnenberg kommt, ist Strom', (r) => has(r, 'book', 'Stadtwerke Zinnenberg', 'Strom, Wasser, Gas')],
  ['Der Waschpark Zugbrücke ist Autowäsche', (r) => has(r, 'book', 'Waschpark Zugbrücke') && r.type === 'book' && ['Fahrzeugpflege', 'Fahrzeugkosten'].includes(r.category)],
];

for (const [sentence, correct] of cases) {
  test(sentence, async (t) => {
    const rule = await translateRule(sentence, categories, model);
    t.diagnostic(JSON.stringify(rule));
    assert.ok(correct(rule));
  });
}

/** Sätze, wie Nutzer sie sagen, und das Kommando dazu. Keiner steht so in den Beispielen für das Modell. */
const wishes: [string, Wish][] = [
  ['Was steht heute noch an?', { command: 'status' }],
  ['Gibt es was zu tun für mich?', { command: 'status' }],
  ['Welche Kunden haben noch nicht bezahlt?', { command: 'openInvoices' }],
  ['Schuldet mir Burg Zinne noch was?', { command: 'openInvoices', name: 'Burg Zinne' }],
  ['Zeig mal her, was mir die Mühle Grünwald berechnet hat', { command: 'show', name: 'Mühle Grünwald' }],
  ['Kann ich die Quittung von Turmhost sehen?', { command: 'show', name: 'Turmhost' }],
  ['Öffne die Rechnung RE-2044', { command: 'show' }],
  ['Ich möchte mir die Abbuchung von Burgbank anschauen', { command: 'show', name: 'Burgbank' }],
  ['Wie viel Gewinn hatte ich im September?', { command: 'readMonth' }],
  ['Was muss ich für November an Umsatzsteuer zahlen?', { command: 'readMonth' }],
  ['Hol mal die Kontoumsätze', { command: 'readTransactions' }],
  ['Zu welchen Abbuchungen habe ich keine Rechnung?', { command: 'readTransactions' }],
  ['Räum mal auf, gibt es doppelte Kontakte?', { command: 'checkBooks' }],
  ['Das Finanzamt will alle Bewirtungsbelege aus 2025', { command: 'collectBinder', category: 'Bewirtung' }],
  ['Such mir alle Rechnungen von Turmfunk aus dem letzten Jahr raus', { command: 'collectBinder', name: 'Turmfunk' }],
  ['Lad die neuen Rechnungen aus meinem Ordner hoch', { command: 'uploadReceipts' }],
  ['Bitte alle offenen Belege verbuchen', { command: 'bookReceipts' }],
  ['Verknüpf die Zahlungen mit den Rechnungen', { command: 'linkTransactions' }],
  ['Rechnungen von Turmhost sind immer Internet', { command: 'newRule', name: 'Turmhost' }],
  ['Neue Regel: Tanken unter 10 € ist privat', { command: 'newRule' }],
  ['Rechnung an Mühle Grünwald, 2 Tage Schulung für zusammen 1.500 € netto', { command: 'draftSales', name: 'Mühle Grünwald' }],
  ['Rechnung an Burg Zinne über 4 Stunden Montage zu je 60 € mit 10 % Rabatt', { command: 'draftSales', name: 'Burg Zinne' }],
  ['Mach ein Angebot für Gasthof Fallgitter: 12 Lampen à 24,50 €', { command: 'draftSales', name: 'Gasthof Fallgitter' }],
  ['Schick dem Gasthof Fallgitter bitte die Rechnung', { command: 'sendDocument', name: 'Gasthof Fallgitter' }],
  ['Kannst du das Angebot an die Mühle Grünwald per Mail rausschicken?', { command: 'sendDocument', name: 'Mühle Grünwald' }],
  ['Storniere bitte die Rechnung RE-1007', { command: 'cancelInvoice' }],
  ['Die Rechnung an die Mühle Grünwald ist falsch, stornier sie', { command: 'cancelInvoice', name: 'Mühle Grünwald' }],
  ['Der Gasthof Fallgitter soll 25 € gutgeschrieben bekommen', { command: 'creditInvoice', name: 'Gasthof Fallgitter' }],
  ['Mach eine Rechnungskorrektur zu RE-1007 über den ganzen Betrag', { command: 'creditInvoice' }],
  ['Verschick RE-1007', { command: 'sendDocument' }],
  ['Mahn die Schmiede Amboss, die hat nicht bezahlt', { command: 'remind', name: 'Schmiede Amboss' }],
  ['Schick der Mühle Grünwald die zweite Mahnung mit 5 € Gebühr und einer Woche Frist', { command: 'remind', name: 'Mühle Grünwald' }],
  ['Ruf bitte die Bank ab', { command: 'fetchFromBank' }],
  ['Gibt es was Neues auf dem Konto?', { command: 'fetchFromBank' }],
  ['Übertrag den November nach DATEV', { command: 'exportMonth' }],
  ['Mach mal alles vom Oktober fertig für meinen Steuerberater', { command: 'exportMonth' }],
  ['Von der Tankstelle sind 15 € privat', { command: 'splitPrivate', name: 'Tankstelle' }],
  ['Der Kunde Zugbrücke hat das Angebot angenommen, schreib die Rechnung', { command: 'invoiceFromQuote', name: 'Zugbrücke' }],
  ['Merk dir, dass der Steuerberater alles bis zum 10. haben will', { command: 'remember' }],
  ['Merk dir bitte: Burg Zinne zahlt immer bar', { command: 'remember' }],
  ['Was hast du dir zur Schmiede Amboss gemerkt?', { command: 'notes', name: 'Schmiede Amboss' }],
  ['Die Zahlung an Rabenpost ist falsch verknüpft, mach das rückgängig', { command: 'release', name: 'Rabenpost' }],
  ['Lös bitte die Zuordnung bei Kistenwerk vom 3.12. wieder', { command: 'release', name: 'Kistenwerk' }],
  ['Kannst du die ganzen Bankgebühren in einem Rutsch buchen?', { command: 'bookTogether' }],
  ['Die 500 € sind aufs Rücklagenkonto gegangen', { command: 'bookTransit' }],
  ['Ich habe 200 € abgehoben und in die Kasse gelegt', { command: 'bookTransit' }],
  ['300 € aus der Kasse habe ich auf die Bank gebracht', { command: 'bookTransit' }],
  ['Die Abbuchung der Kreditkarte über 812 € ist nur eine Umbuchung', { command: 'bookTransit' }],
  ['Die Mühle Grünwald hat doppelt bezahlt, ich habe es zurücküberwiesen', { command: 'settleReturn', name: 'Mühle Grünwald' }],
  ['Die Lastschrift vom Gasthof Fallgitter ist zurückgekommen', { command: 'settleReturn', name: 'Gasthof Fallgitter' }],
  ['Den Beleg vom Baumarkt habe ich bar bezahlt', { command: 'cashEntry', name: 'Baumarkt' }],
  ['Die Mühle Grünwald hat ihre Rechnung gestern bar bezahlt', { command: 'cashEntry', name: 'Mühle Grünwald' }],
  ['Ich hab 50 € privat in die Kasse getan', { command: 'cashEntry' }],
  ['Den Beleg vom Baumarkt habe ich privat bezahlt', { command: 'paidPrivately', name: 'Baumarkt' }],
  ['Sag mir, ob Bank und Bücher übereinstimmen', { command: 'checkBalance' }],
  ['Stell der Burg Zinne einen Abschlag über 2.000 €', { command: 'downPayment', name: 'Burg Zinne' }],
  ['Die Mühle Grünwald soll 30 % Anzahlung leisten, schreib die Rechnung dafür', { command: 'downPayment', name: 'Mühle Grünwald' }],
  ['Der Umbau bei Gasthof Fallgitter ist fertig, mach die Schlussrechnung', { command: 'closingInvoice', name: 'Gasthof Fallgitter' }],
  ['Die Schmiede Amboss hat eine neue Mailadresse: post@amboss.example', { command: 'editContact', name: 'Schmiede Amboss' }],
  ['Burg Zinne ist umgezogen, jetzt Am Wall 3, 12345 Zinnstadt', { command: 'editContact', name: 'Burg Zinne' }],
  ['Neuer Kunde: Mühle Grünwald, Mühlweg 7, 54321 Turmau', { command: 'addContact', name: 'Mühle Grünwald' }],
  ['Leg bitte Frau Zita Zinne als Kundin an', { command: 'addContact', name: 'Zita Zinne' }],
  ['Ich brauche einen Lieferschein zum Auftrag der Mühle Grünwald', { command: 'furtherDocument', name: 'Mühle Grünwald' }],
  ['Bestätige der Schmiede Amboss bitte den Auftrag', { command: 'furtherDocument', name: 'Schmiede Amboss' }],
  ['Schick den Lieferschein an Burg Zinne', { command: 'sendDocument', name: 'Burg Zinne' }],
  ['Mach ein Angebot wie letztes Mal, für den neuen Kunden Burg Zinne. Anschrift wie im Impressum auf www.burg-zinne.example', { command: 'draftLikeLast' }],
  ['Schreib Burg Zinne ein Angebot wie letztes Mal, aber mit fünf Stunden Beratung und ohne die Anfahrt', { command: 'draftLikeLast', name: 'Burg Zinne' }],
  ['Schreib der Mühle Grünwald eine Rechnung wie letztes Mal', { command: 'draftLikeLast', name: 'Mühle Grünwald' }],
  ['Ändere das Angebot an Burg Zinne: drei Tage statt zwei und 5 % Rabatt auf alles', { command: 'changeDraft', name: 'Burg Zinne' }],
  ['Mach in der Rechnung an die Mühle Grünwald aus zwei Stunden drei', { command: 'changeDraft', name: 'Mühle Grünwald' }],
  ['Stell die Rechnung an Burg Zinne fertig', { command: 'finishDraft', name: 'Burg Zinne' }],
  ['Das Angebot für die Mühle Grünwald passt, schließ es ab', { command: 'finishDraft', name: 'Mühle Grünwald' }],
  ['Räum bitte mal die doppelten Kontakte auf', { command: 'archiveContact' }],
  ['Den Lieferanten Rabenpost brauche ich nicht mehr, archivier den', { command: 'archiveContact', name: 'Rabenpost' }],
  ['Der Umsatz vom Kistenwerk ist doppelt drin, blende einen aus', { command: 'hideTransaction', name: 'Kistenwerk' }],
  ['Blende den Umsatz von der Rabenpost wieder ein', { command: 'hideTransaction', name: 'Rabenpost' }],
  ['Die E-Rechnung von Turmfunk ist fehlerhaft, fordere eine neue an', { command: 'complain', name: 'Turmfunk' }],
  ['Reklamiere die Rechnung vom Gasthof Fallgitter', { command: 'complain', name: 'Gasthof Fallgitter' }],
  ['Rechne die Wartung bei der Burg Zinne jeden Monat ab', { command: 'seriesInvoice', name: 'Burg Zinne' }],
  ['Mach aus der letzten Rechnung an die Mühle Grünwald eine Serienrechnung, vierteljährlich', { command: 'seriesInvoice', name: 'Mühle Grünwald' }],
  ['Trag mir bitte eine Fahrt mit meinem Auto ein', { command: 'bookTrip' }],
  ['Schlüssel mir die Auszahlung von eBay in Rechnungen auf', { command: 'bookPayout' }],
  ['Alles vom Kino Zinnenblick war privat, buch das bitte zusammen', { command: 'bookTogether', name: 'Kino Zinnenblick' }],
  ['Gib mir die BWA für das dritte Quartal', { command: 'fetchBwa' }],
  ['Ich brauche die betriebswirtschaftliche Auswertung vom Oktober', { command: 'fetchBwa' }],
  ['Die Garagenmiete an Burg Zinne, 90 € im Monat, soll Lexware ab jetzt von selbst buchen', { command: 'draftStanding', name: 'Burg Zinne', category: 'Garagenmiete' }],
  ['Richte die Versicherung bei Schildwacht als Dauerbeleg ein, 45 € vierteljährlich', { command: 'draftStanding', name: 'Schildwacht', category: 'Versicherung' }],
  ['Der Beleg vom Baumarkt Hammer ist kein Bürobedarf, buch ihn auf Werkzeuge um', { command: 'rebook', name: 'Baumarkt Hammer' }],
  ['Buch die Rechnung RP-880 der Rabenpost auf Porto um', { command: 'rebook', name: 'Rabenpost', category: 'Porto' }],
  ['Lade alle Belege von 2026 herunter', { command: 'collectBinder' }],
  ['Ich brauche alle meine Ausgangsrechnungen aus dem letzten Quartal als Dateien', { command: 'collectBinder' }],
  ['Mach die Umsatzsteuer für November fertig', { command: 'prepareVat' }],
  ['Was fehlt noch für die Voranmeldung vom dritten Quartal?', { command: 'prepareVat' }],
  ['Diese Regel war falsch', { command: 'fixRule' }],
  ['Die Regel für Rabenpost stimmt nicht, das muss Porto sein', { command: 'fixRule', name: 'Rabenpost', category: 'Porto' }],
  ['Was hast du gestern alles gebucht?', { command: 'recallWork' }],
  ['Welche Buchungen hast du diese Woche ohne mich gemacht?', { command: 'recallWork' }],
  ['Warum ist der Beleg von Turmfunk Telekommunikation?', { command: 'explainBooking', name: 'Turmfunk' }],
  ['Wie kommst du darauf, dass Rabenpost Porto ist?', { command: 'explainBooking', name: 'Rabenpost' }],
  ['Lösch die Rechnung von gestern', { command: 'unclear' }],
  ['Schick die Umsatzsteuer ans Finanzamt', { command: 'unclear' }],
  ['Erzähl mir einen Witz', { command: 'unclear' }],
];
for (const [sentence, expected] of wishes) {
  test(`Kommando: ${sentence}`, async (t) => {
    const wish = await chooseCommand(sentence, [], model);
    t.diagnostic(JSON.stringify(wish));
    assert.equal(wish.command, expected.command);
    if (expected.name) assert.ok(wish.name?.includes(expected.name), wish.name);
    if (expected.category) assert.ok(wish.category?.includes(expected.category), wish.category);
  });
}

test('Kommando: eine Nachfrage bezieht sich auf das Gespräch davor', async () => {
  assert.equal((await chooseCommand('Und im Oktober?', [{ by: 'user', text: 'Wie viel Gewinn hatte ich im September?' }, { by: 'ritter', text: 'September 2026: 1.200,00 € Gewinn vor Einkommensteuer, geschätzt nach Belegdatum.' }], model)).command, 'readMonth');
});
