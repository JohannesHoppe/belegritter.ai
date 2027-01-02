import { plain } from './rules.ts';

/** Was ein Kommando auslöst. `answer`: antwortet aus dem, was da ist. `read`: liest erst in Lexware. `write`: ändert dort etwas und braucht vorher ein Ja. `keep`: legt nur auf diesem Rechner etwas ab, auch das erst nach einem Ja. */
export type Effect = 'answer' | 'read' | 'write' | 'keep';
export interface Command { effect: Effect; /** Für das Modell und für die Hilfe. */ what: string; /** Ein Beispiel, wie der Nutzer es sagt. Auf Knöpfen steht genau das. */ say: string }

/** Alles, was sich im Gespräch auslösen lässt. Das Modell wählt nur einen Namen aus dieser Liste, ausgeführt wird im Code. */
export const commands = {
  help: { effect: 'answer', what: 'erklären, was der Belegritter kann', say: 'Was kannst du?' },
  status: { effect: 'answer', what: 'sagen, was noch offen ist und als Nächstes ansteht', say: 'Was liegt an?' },
  show: { effect: 'read', what: 'einen oder mehrere Belege, Rechnungen, Angebote oder Umsätze heraussuchen und auf dem Bildschirm zeigen', say: 'Zeig mir die letzte Rechnung von Mustertel' },
  openQuestions: { effect: 'answer', what: 'die offenen Rückfragen zeigen', say: 'Zeig mir die Rückfragen' },
  openInvoices: { effect: 'read', what: 'offene Rechnungen an Kunden zeigen, also wer noch Geld schuldet', say: 'Wer schuldet mir Geld?' },
  unpaidBills: { effect: 'read', what: 'zeigen, welche Rechnungen der Nutzer noch bezahlen muss und bis wann', say: 'Was muss ich noch bezahlen?' },
  readMonth: { effect: 'read', what: 'Einnahmen, Ausgaben, Gewinn und Umsatzsteuer eines Monats zusammenzählen', say: 'Wie lief der letzte Monat?' },
  fetchFromBank: { effect: 'write', what: 'die Bank abrufen, also das Bankkonto in Lexware aktualisieren', say: 'Hol die neuesten Umsätze von der Bank' },
  readTransactions: { effect: 'read', what: 'Kontoumsätze holen und zeigen, zu welchen Abbuchungen noch ein Beleg oder eine Rechnung fehlt', say: 'Wo fehlt mir noch ein Beleg?' },
  searchMail: { effect: 'read', what: 'im E-Mail-Postfach nach Rechnungen zu Abbuchungen ohne Beleg suchen', say: 'Such die fehlenden Belege in meinem Postfach' },
  searchAmazon: { effect: 'read', what: 'bei Amazon in den Bestellungen die Rechnungen zu Abbuchungen ohne Beleg holen', say: 'Hol die fehlenden Rechnungen bei Amazon' },
  checkBooks: { effect: 'read', what: 'den Bestand prüfen: doppelte Kontakte und Belege, alte Entwürfe', say: 'Ist mein Lexware in Ordnung?' },
  previewReceipts: { effect: 'read', what: 'neue Belege nur ansehen und zeigen, wie sie gebucht würden', say: 'Sieh dir die neuen Belege an' },
  collectBinder: { effect: 'read', what: 'gebuchte Belege oder Rechnungen eines Zeitraums, einer Kategorie, eines Lieferanten oder Kunden herunterladen und in einer Mappe sammeln, etwa für das Finanzamt', say: 'Stell mir alle Bewirtungsbelege vom letzten Jahr zusammen' },
  exportMonth: { effect: 'write', what: 'einen Monat für den Steuerberater oder DATEV fertig machen und als Datei exportieren', say: 'Mach den letzten Monat für den Steuerberater fertig' },
  prepareVat: { effect: 'read', what: 'die Umsatzsteuer-Voranmeldung vorbereiten, also vor dem Abgeben prüfen, was noch fehlt', say: 'Bereite die Umsatzsteuer-Voranmeldung für den letzten Monat vor' },
  fetchBwa: { effect: 'read', what: 'die BWA (betriebswirtschaftliche Auswertung) aus Lexware als PDF holen', say: 'Gib mir die BWA vom letzten Monat' },
  suggestRules: { effect: 'read', what: 'aus bisherigen Buchungen neue Regeln vorschlagen', say: 'Welche Regeln schlägst du mir vor?' },
  uploadReceipts: { effect: 'write', what: 'Belege aus dem Ordner auf diesem Rechner zu Lexware hochladen', say: 'Lade meine Belege hoch' },
  bookReceipts: { effect: 'write', what: 'neue Belege buchen', say: 'Buche die neuen Belege' },
  linkTransactions: { effect: 'write', what: 'Zahlungen auf dem Konto mit ihren Belegen verknüpfen', say: 'Ordne die Zahlungen zu' },
  reviewBookings: { effect: 'write', what: 'frühere Buchungen mit den heutigen Regeln vergleichen', say: 'Passen meine Buchungen noch zu den Regeln?' },
  recallWork: { effect: 'answer', what: 'aus dem Logbuch auflisten, was der Belegritter in einer Zeit selbst gebucht oder geändert hat', say: 'Was hast du letzte Woche allein gebucht?' },
  explainBooking: { effect: 'answer', what: 'begründen, warum ein Beleg oder eine Zahlung so gebucht ist und nach welcher Regel', say: 'Warum ist die Rechnung von Mustertel Telekommunikation?' },
  splitPrivate: { effect: 'write', what: 'sagen, dass ein Teil einer Zahlung privat war, mit Betrag', say: 'Von der Zahlung an die Tankstelle sind 15 € privat' },
  splitLoan: { effect: 'write', what: 'eine Kreditrate in Zinsen und Tilgung aufteilen, mit dem Betrag der Zinsen', say: 'Von der Kreditrate vom 14.12. sind 45,20 € Zinsen' },
  remarkPayment: { effect: 'answer', what: 'sich zu einer Zahlung eine Notiz merken oder sie abhaken, weil jemand anders sie gebucht hat', say: 'Die Miete vom Januar hat die Kanzlei schon gebucht' },
  hideTransaction: { effect: 'write', what: 'einen doppelten Umsatz ausblenden oder wieder einblenden', say: 'Der Umsatz ist doppelt, blende ihn aus' },
  addContact: { effect: 'write', what: 'einen neuen Kunden oder Lieferanten anlegen', say: 'Leg die Druckerei Muster als neuen Kunden an' },
  editContact: { effect: 'write', what: 'E-Mail-Adresse, Telefon oder Anschrift eines Kontakts ändern', say: 'Die neue E-Mail-Adresse der Autowerkstatt Beispiel ist post@autowerkstatt.example' },
  archiveContact: { effect: 'write', what: 'doppelte Kontakte archivieren oder einen zurückholen', say: 'Räum die doppelten Kontakte weg' },
  rebook: { effect: 'write', what: 'einen einzelnen Beleg, der schon gebucht ist, auf eine andere Kategorie umbuchen', say: 'Buch den Beleg von der Musterpost auf Porto um' },
  linkPayment: { effect: 'write', what: 'eine bestimmte Zahlung einem oder mehreren Belegen zuordnen, auch als Teilzahlung oder mit Skonto', say: 'Ordne die 500 € der Autowerkstatt Beispiel der Rechnung RE-1007 zu' },
  release: { effect: 'write', what: 'eine falsche Zuordnung von einer Zahlung wieder lösen', say: 'Lös die Zuordnung der Zahlung an die Tankstelle vom 14.12.' },
  confirmPayments: { effect: 'write', what: 'Zahlungen, bei denen ich nicht ganz sicher bin, mit einem einzigen Ja zuordnen', say: 'Ordne die Telefonzahlungen alle zusammen zu' },
  bookTogether: { effect: 'write', what: 'mehrere gleichartige Zahlungen ohne Beleg auf einmal buchen, etwa Kontogebühren, Steuern ans Finanzamt, alles Private bei einem Händler oder privates Geld, das hereinkam', say: 'Buch alle Kontogebühren auf einmal' },
  bookTransit: { effect: 'write', what: 'Geld als Umbuchung buchen, das zwischen eigenen Konten, Rücklage, Tagesgeld, Kreditkarte oder Kasse hin und her ging', say: 'Buch die Umbuchungen zwischen meinen Konten' },
  bookPayout: { effect: 'write', what: 'eine Sammelauszahlung von Stripe, eBay oder Etsy den Rechnungen darin zuordnen', say: 'Welche Rechnungen stecken in der Auszahlung von Stripe?' },
  ownReceipt: { effect: 'write', what: 'einen Eigenbeleg schreiben und buchen, wenn es zu einer Ausgabe keinen Beleg gibt', say: 'Schreib mir einen Eigenbeleg über 18 € für Eier vom Markt' },
  taxReceipt: { effect: 'write', what: 'die Belege für deine Steuervorauszahlungen anlegen, mit dem Bescheid daran', say: 'Leg die Belege für meine Steuervorauszahlungen an' },
  bookMeals: { effect: 'write', what: 'die Verpflegungspauschale für einen langen Tag oder eine Reise eintragen', say: 'Ich war gestern von 7 bis 18 Uhr bei einem Kunden, trag die Verpflegungspauschale ein' },
  bookTrip: { effect: 'write', what: 'eine Fahrt mit dem privaten Auto eintragen', say: 'Ich bin gestern 80 km zu einem Kunden gefahren' },
  undoPrivate: { effect: 'write', what: 'zurücknehmen, dass ein Beleg privat bezahlt ist', say: 'Den Beleg vom Baumarkt habe ich doch nicht privat bezahlt' },
  paidPrivately: { effect: 'write', what: 'einen Beleg als privat bezahlt eintragen', say: 'Den Beleg vom Baumarkt habe ich privat bezahlt' },
  bookTakings: { effect: 'write', what: 'die Tageseinnahmen aus der Kasse buchen, bar und mit Karte', say: 'Heute hatte ich 231 € bar mit 7 % in der Kasse' },
  cancelCash: { effect: 'write', what: 'einen Eintrag im Kassenbuch stornieren', say: 'Storniere die 25 € vom 22.12. im Kassenbuch, die waren falsch' },
  cashEntry: { effect: 'write', what: 'eine Barzahlung, privates Geld oder ausgezahltes Trinkgeld ins Kassenbuch eintragen', say: 'Den Beleg vom Baumarkt habe ich bar bezahlt' },
  showCash: { effect: 'read', what: 'zeigen, was im Kassenbuch steht und wie viel in der Kasse ist', say: 'Was steht im Kassenbuch?' },
  reviewTaxes: { effect: 'read', what: 'nachsehen, ob gebuchte Steuern in Lexware unter der richtigen Kategorie stehen', say: 'Sind meine Steuern richtig gebucht?' },
  showOutlook: { effect: 'read', what: 'zeigen, wie lange das Geld auf dem Konto reicht und welche festen Kosten regelmäßig abgehen', say: 'Wie lange reicht mein Geld?' },
  sumPeriod: { effect: 'read', what: 'Einnahmen und Ausgaben mehrerer Monate oder eines Jahres zusammenzählen', say: 'Wie viel habe ich dieses Jahr eingenommen?' },
  readCompany: { effect: 'read', what: 'die Angaben zum Betrieb neu aus den Einstellungen von Lexware lesen', say: 'Lies meine Betriebsdaten neu ein' },
  checkBalance: { effect: 'read', what: 'Kontostand und Kasse mit den Büchern vergleichen', say: 'Stimmt mein Kontostand?' },
  settleReturn: { effect: 'write', what: 'eine doppelte oder zu hohe Zahlung und ihre Rückzahlung oder eine Rücklastschrift buchen', say: 'Die Autowerkstatt Beispiel hat doppelt bezahlt, ich habe es zurücküberwiesen' },
  draftStanding: { effect: 'write', what: 'eine Ausgabe einrichten, die regelmäßig in gleicher Höhe kommt, als Dauerbeleg', say: 'Die Büromiete an die Hausverwaltung Treppenhaus über 850 € kommt jeden Monat am 1., leg das fest an' },
  prepareTransfers: { effect: 'write', what: 'Überweisungen für offene Belege vorbereiten, ohne sie zu übermitteln', say: 'Bereite die Überweisungen vor' },
  newRule: { effect: 'keep', what: 'eine dauerhafte Regel festlegen, wie Belege eines Lieferanten gebucht werden', say: 'Neue Regel: Rechnungen von der Telekom sind immer Telekommunikation' },
  fixRule: { effect: 'keep', what: 'sagen, dass eine vorhandene Regel falsch war, und sie berichtigen', say: 'Die Regel für Mustertel war falsch, richtig ist Internet' },
  remember: { effect: 'keep', what: 'sich etwas Allgemeines merken, das keine Regel zum Buchen ist', say: 'Merk dir: Der Steuerberater will alles bis zum 10. haben' },
  notes: { effect: 'answer', what: 'vorlesen, was der Belegritter sich gemerkt hat', say: 'Was hast du dir gemerkt?' },
  draftSales: { effect: 'write', what: 'eine neue Rechnung oder ein Angebot an einen Kunden schreiben', say: 'Schreib eine Rechnung an die Autowerkstatt Beispiel über drei Stunden Beratung zu je 90 €' },
  markQuote: { effect: 'write', what: 'an einem Angebot eintragen, dass der Kunde es angenommen oder abgelehnt hat', say: 'Die Druckerei Muster hat das Angebot abgelehnt' },
  writeOff: { effect: 'write', what: 'eine Rechnung ausbuchen, die der Kunde nie mehr bezahlt, etwa nach einer Insolvenz', say: 'Die Rechnung RE-1007 bezahlt der Kunde nie mehr, er ist insolvent. Buch sie aus' },
  cancelInvoice: { effect: 'write', what: 'eine eigene fertige Rechnung stornieren, weil etwas darin falsch ist, und auf Wunsch neu ausstellen', say: 'Storniere die Rechnung RE-1007, weil die Adresse falsch ist' },
  creditInvoice: { effect: 'write', what: 'einem Kunden eine Rechnung ganz oder zum Teil gutschreiben, als Gutschrift oder Rechnungskorrektur', say: 'Schreib der Autowerkstatt Beispiel 50 € von ihrer Rechnung gut' },
  sendDocument: { effect: 'write', what: 'eine Rechnung, ein Angebot, einen Lieferschein oder eine Gutschrift per E-Mail an den Kunden verschicken', say: 'Schick die Rechnung an die Autowerkstatt Beispiel' },
  complain: { effect: 'write', what: 'eine fehlerhafte E-Rechnung beim Lieferanten reklamieren und eine Korrektur anfordern', say: 'Reklamiere die E-Rechnung von Mustertel' },
  draftLikeLast: { effect: 'write', what: 'ein Angebot oder eine Rechnung wie beim letzten Mal schreiben, auch für einen neuen Kunden mit der Anschrift aus dem Impressum seiner Webseite', say: 'Mach ein Angebot wie letztes Mal für den neuen Kunden Druckerei Muster, Anschrift wie im Impressum auf www.druckerei-muster.example' },
  invoiceFromQuote: { effect: 'write', what: 'aus einem vorhandenen Angebot, das der Kunde annimmt, die Rechnung machen', say: 'Mach aus dem Angebot an die Autowerkstatt Beispiel eine Rechnung' },
  finishDraft: { effect: 'write', what: 'den Entwurf einer Rechnung, eines Angebots oder Lieferscheins fertigstellen, ohne ihn zu verschicken', say: 'Stell die Rechnung an die Autowerkstatt Beispiel fertig' },
  deleteDraft: { effect: 'write', what: 'den Entwurf einer Rechnung, eines Angebots oder eines anderen Belegs an Kunden löschen', say: 'Lösch den Entwurf an die Autowerkstatt Beispiel' },
  deleteReceipt: { effect: 'write', what: 'einen doppelten Eingangsbeleg löschen', say: 'Die Rechnung von Mustertel ist doppelt, lösch eine davon' },
  changeDraft: { effect: 'write', what: 'Mengen, Preise, Positionen oder Rabatt im Entwurf einer Rechnung oder eines Angebots ändern', say: 'Ändere die Rechnung an die Autowerkstatt Beispiel: 3 Stunden Beratung und 5 % Rabatt auf alles' },
  furtherDocument: { effect: 'write', what: 'zu einem Angebot, Auftrag oder einer Rechnung den Lieferschein schreiben oder den Auftrag bestätigen', say: 'Schreib einen Lieferschein zum Angebot an die Autowerkstatt Beispiel' },
  downPayment: { effect: 'write', what: 'einen Abschlag berechnen', say: 'Stell der Druckerei Muster einen Abschlag über 2.000 €' },
  closingInvoice: { effect: 'write', what: 'die Schlussrechnung nach den Abschlägen schreiben', say: 'Schreib die Schlussrechnung für die Druckerei Muster' },
  changeSeries: { effect: 'write', what: 'eine Serienrechnung anhalten oder ab einem Tag wieder laufen lassen', say: 'Halt die Serienrechnung an die Druckerei Muster an' },
  seriesInvoice: { effect: 'write', what: 'eine Rechnung an einen Kunden regelmäßig wiederholen', say: 'Rechne die Wartung bei der Druckerei Muster jeden Monat ab' },
  remind: { effect: 'write', what: 'einen Kunden, der nicht bezahlt hat, erinnern oder mahnen', say: 'Erinnere die Autowerkstatt Beispiel an ihre Rechnung' },
} as const satisfies Record<string, Command>;

export type CommandName = keyof typeof commands;

// Was ein Knopf im Gespräch auch kann, geht mit genau diesen Worten auch getippt. Halt und Ja dürfen nicht an einem Modell hängen. Alles andere versteht der Assistent.
const key = (text: string) => plain(text).replace(/[?.!\s]+$/, '');
/** Ein Ja ohne jeden Zusatz. „Ja, aber …“ ist keines. */
export const agrees = (text: string): boolean => /^(ja|jo|jawohl|genau|ok|okay|passt|einverstanden|gerne?|mach das)( (ja|bitte|gerne?|genau|genau so|passt|passt so|das passt|das passt so|so passt es|mach das|mach das so|mach ruhig|mach es|so machen|so buchen|buch das so|buche?|buche? (das|es|ihn|sie)|(das )?kannst du( so| ruhig)? (machen|buchen|eintragen)|trag (das|es|ihn|sie)( so)? ein|leg los))*$/.test(key(text).replace(/\s*,\s*/g, ' '));
/** Der Satz fängt mit einem Ja an und schränkt es nicht ein. Ob er damit die offene Frage meint, beurteilt der Assistent. */
export const startsWithYes = (text: string): boolean => /^(ja|jo|jawohl|jep|genau|ok|okay|passt|einverstanden|gerne?)(?![\p{L}\d])/u.test(key(text)) && !/(?<!\p{L})(aber|nein|nee?|nicht?|kein\p{L}*|doch|erst|nur|statt|stattdessen|sondern|anders|außer|ausser|ohne|falsch|warte|moment|oder|wenn|falls)(?!\p{L})/u.test(key(text));
/** Nur nach einem Halt von Bedeutung. */
export const wantsResume = (text: string): boolean => /^((mach|arbeite) )?weiter( machen| arbeiten)?( bitte)?$|^weitermachen$/.test(key(text));
export const wantsDiscard = (text: string): boolean => /^(alles )?verwerfen$|^verwirf (es|alles|das)$/.test(key(text));
/** Ein Halt darf nie auf ein Modell warten. */
export const wantsStop = (text: string): boolean => /^(stopp?|halt|anhalten|abbrechen|hör auf|aufhören)( bitte)?$/.test(key(text));

/** Was es im Übungsbetrieb nicht gibt, weil dort Bank, Postfach, Versand und Teile von Lexware fehlen. */
export const onlyReal: ReadonlySet<CommandName> = new Set<CommandName>(['fetchFromBank', 'searchMail', 'searchAmazon', 'exportMonth', 'fetchBwa', 'checkBalance', 'readCompany', 'complain', 'hideTransaction', 'addContact', 'editContact', 'archiveContact', 'draftStanding', 'prepareTransfers',
  'changeDraft', 'markQuote', 'cancelInvoice', 'creditInvoice', 'sendDocument', 'draftLikeLast', 'furtherDocument', 'finishDraft', 'deleteDraft', 'deleteReceipt', 'downPayment', 'closingInvoice', 'seriesInvoice', 'changeSeries']);
