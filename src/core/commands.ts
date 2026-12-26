import { meansPayout } from './payout.ts';
import { meansBalance } from './balance.ts';
import { meansTrip } from './trip.ts';
import { plain } from './rules.ts';

/** Was ein Kommando auslöst. `answer`: antwortet aus dem, was da ist. `read`: liest erst in Lexware. `write`: ändert dort etwas und braucht vorher ein Ja. `keep`: legt nur auf diesem Rechner etwas ab, auch das erst nach einem Ja. */
export type Effect = 'answer' | 'read' | 'write' | 'keep';
export interface Command { effect: Effect; /** Für das Modell und für die Hilfe. */ what: string; /** So sagt es der Nutzer. Genau dieser Satz braucht kein Modell. */ say: string }

/** Alles, was sich im Gespräch auslösen lässt. Das Modell wählt nur einen Namen aus dieser Liste, ausgeführt wird im Code. */
export const commands = {
  help: { effect: 'answer', what: 'erklären, was der Belegritter kann', say: 'Was kannst du?' },
  status: { effect: 'answer', what: 'sagen, was noch offen ist und als Nächstes ansteht', say: 'Was liegt an?' },
  show: { effect: 'read', what: 'einen oder mehrere Belege, Rechnungen, Angebote oder Umsätze heraussuchen und auf dem Bildschirm zeigen', say: 'Zeig mir die letzte Rechnung von Turmfunk' },
  openQuestions: { effect: 'answer', what: 'die offenen Rückfragen zeigen', say: 'Zeig mir die Rückfragen' },
  openInvoices: { effect: 'read', what: 'offene Rechnungen an Kunden zeigen, also wer noch Geld schuldet', say: 'Wer schuldet mir Geld?' },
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
  explainBooking: { effect: 'answer', what: 'begründen, warum ein Beleg oder eine Zahlung so gebucht ist und nach welcher Regel', say: 'Warum ist die Rechnung von Turmfunk Telekommunikation?' },
  splitPrivate: { effect: 'write', what: 'sagen, dass ein Teil einer Zahlung privat war, mit Betrag', say: 'Von der Zahlung an die Tankstelle sind 15 € privat' },
  hideTransaction: { effect: 'write', what: 'einen doppelten Umsatz ausblenden oder wieder einblenden', say: 'Der Umsatz ist doppelt, blende ihn aus' },
  addContact: { effect: 'write', what: 'einen neuen Kunden oder Lieferanten anlegen', say: 'Leg die Burg Zinne als neuen Kunden an' },
  editContact: { effect: 'write', what: 'E-Mail-Adresse, Telefon oder Anschrift eines Kontakts ändern', say: 'Die neue E-Mail-Adresse der Schmiede Amboss ist post@amboss.example' },
  archiveContact: { effect: 'write', what: 'doppelte Kontakte archivieren oder einen zurückholen', say: 'Räum die doppelten Kontakte weg' },
  rebook: { effect: 'write', what: 'einen einzelnen Beleg, der schon gebucht ist, auf eine andere Kategorie umbuchen', say: 'Buch den Beleg von der Rabenpost auf Porto um' },
  release: { effect: 'write', what: 'eine falsche Zuordnung von einer Zahlung wieder lösen', say: 'Lös die Zuordnung der Zahlung an die Tankstelle vom 14.12.' },
  bookTogether: { effect: 'write', what: 'mehrere gleichartige Abbuchungen ohne Beleg auf einmal buchen, etwa Kontogebühren oder alles Private bei einem Händler', say: 'Buch alle Kontogebühren auf einmal' },
  bookTransit: { effect: 'write', what: 'Geld als Umbuchung buchen, das zwischen eigenen Konten, Rücklage, Tagesgeld, Kreditkarte oder Kasse hin und her ging', say: 'Buch die Umbuchungen zwischen meinen Konten' },
  bookPayout: { effect: 'write', what: 'eine Sammelauszahlung von Stripe, eBay oder Etsy den Rechnungen darin zuordnen', say: 'Welche Rechnungen stecken in der Auszahlung von Stripe?' },
  bookTrip: { effect: 'write', what: 'eine Fahrt mit dem privaten Auto eintragen', say: 'Ich bin gestern 80 km zu einem Kunden gefahren' },
  paidPrivately: { effect: 'write', what: 'einen Beleg als privat bezahlt eintragen', say: 'Den Beleg vom Baumarkt habe ich privat bezahlt' },
  cashEntry: { effect: 'write', what: 'eine Barzahlung oder privates Geld ins Kassenbuch eintragen', say: 'Den Beleg vom Baumarkt habe ich bar bezahlt' },
  checkBalance: { effect: 'read', what: 'Kontostand und Kasse mit den Büchern vergleichen', say: 'Stimmt mein Kontostand?' },
  settleReturn: { effect: 'write', what: 'eine doppelte oder zu hohe Zahlung und ihre Rückzahlung oder eine Rücklastschrift buchen', say: 'Die Schmiede Amboss hat doppelt bezahlt, ich habe es zurücküberwiesen' },
  draftStanding: { effect: 'write', what: 'eine Ausgabe einrichten, die regelmäßig in gleicher Höhe kommt, als Dauerbeleg', say: 'Die Büromiete an die Hausverwaltung Zinne über 850 € kommt jeden Monat am 1., leg das fest an' },
  prepareTransfers: { effect: 'write', what: 'Überweisungen für offene Belege vorbereiten, ohne sie zu übermitteln, oder zeigen, was noch zu überweisen ist', say: 'Bereite die Überweisungen vor' },
  newRule: { effect: 'keep', what: 'eine dauerhafte Regel festlegen, wie Belege eines Lieferanten gebucht werden', say: 'Neue Regel: Rechnungen von der Telekom sind immer Telekommunikation' },
  fixRule: { effect: 'keep', what: 'sagen, dass eine vorhandene Regel falsch war, und sie berichtigen', say: 'Die Regel für Turmfunk war falsch, richtig ist Internet' },
  remember: { effect: 'keep', what: 'sich etwas Allgemeines merken, das keine Regel zum Buchen ist', say: 'Merk dir: Der Steuerberater will alles bis zum 10. haben' },
  notes: { effect: 'answer', what: 'vorlesen, was der Belegritter sich gemerkt hat', say: 'Was hast du dir gemerkt?' },
  draftSales: { effect: 'write', what: 'eine neue Rechnung oder ein Angebot an einen Kunden schreiben', say: 'Schreib eine Rechnung an die Schmiede Amboss über drei Stunden Beratung zu je 90 €' },
  cancelInvoice: { effect: 'write', what: 'eine eigene fertige Rechnung stornieren, weil etwas darin falsch ist, und auf Wunsch neu ausstellen', say: 'Storniere die Rechnung RE-1007, weil die Adresse falsch ist' },
  creditInvoice: { effect: 'write', what: 'einem Kunden eine Rechnung ganz oder zum Teil gutschreiben, als Gutschrift oder Rechnungskorrektur', say: 'Schreib der Schmiede Amboss 50 € von ihrer Rechnung gut' },
  sendDocument: { effect: 'write', what: 'eine Rechnung, ein Angebot, einen Lieferschein oder eine Gutschrift per E-Mail an den Kunden verschicken', say: 'Schick die Rechnung an die Schmiede Amboss' },
  complain: { effect: 'write', what: 'eine fehlerhafte E-Rechnung beim Lieferanten reklamieren und eine Korrektur anfordern', say: 'Reklamiere die E-Rechnung von Turmfunk' },
  draftLikeLast: { effect: 'write', what: 'ein Angebot oder eine Rechnung wie beim letzten Mal schreiben, auch für einen neuen Kunden mit der Anschrift aus dem Impressum seiner Webseite', say: 'Mach ein Angebot wie letztes Mal für den neuen Kunden Burg Zinne, Anschrift wie im Impressum auf www.burg-zinne.example' },
  invoiceFromQuote: { effect: 'write', what: 'aus einem vorhandenen Angebot, das der Kunde annimmt, die Rechnung machen', say: 'Mach aus dem Angebot an die Schmiede Amboss eine Rechnung' },
  finishDraft: { effect: 'write', what: 'den Entwurf einer Rechnung, eines Angebots oder Lieferscheins fertigstellen, ohne ihn zu verschicken', say: 'Stell die Rechnung an die Schmiede Amboss fertig' },
  changeDraft: { effect: 'write', what: 'Mengen, Preise, Positionen oder Rabatt im Entwurf einer Rechnung oder eines Angebots ändern', say: 'Ändere die Rechnung an die Schmiede Amboss: 3 Stunden Beratung und 5 % Rabatt auf alles' },
  furtherDocument: { effect: 'write', what: 'zu einem Angebot, Auftrag oder einer Rechnung den Lieferschein schreiben oder den Auftrag bestätigen', say: 'Schreib einen Lieferschein zum Angebot an die Schmiede Amboss' },
  downPayment: { effect: 'write', what: 'einen Abschlag berechnen', say: 'Stell der Burg Zinne einen Abschlag über 2.000 €' },
  closingInvoice: { effect: 'write', what: 'die Schlussrechnung nach den Abschlägen schreiben', say: 'Schreib die Schlussrechnung für die Burg Zinne' },
  seriesInvoice: { effect: 'write', what: 'eine Rechnung an einen Kunden regelmäßig wiederholen', say: 'Rechne die Wartung bei der Burg Zinne jeden Monat ab' },
  remind: { effect: 'write', what: 'einen Kunden, der nicht bezahlt hat, erinnern oder mahnen', say: 'Erinnere die Schmiede Amboss an ihre Rechnung' },
} as const satisfies Record<string, Command>;

export type CommandName = keyof typeof commands;
export const commandNames = Object.keys(commands) as [CommandName, ...CommandName[]];

/** Ein Wunsch des Nutzers, zugeordnet und mit den Angaben aus seinem Satz. */
export interface Wish { command: CommandName | 'unclear'; /** Kunde oder Lieferant, wie im Satz. */ name?: string; category?: string }

const key = (text: string) => plain(text).replace(/[?.!\s]+$/, '');

/** Wer eine Regel, eine Notiz oder eine Auskunft will, will in diesem Satz nichts buchen. */
export const otherWish = /(?<!\p{L})(regel|merk|notier|zeig|warum|wieso|weshalb|lös|bereite|vorbereiten|immer)/iu;
/** „Umbuchung“ sagt klar, was gemeint ist, ebenso ein Betrag mit der Rücklage oder mit Bank und Kasse. Kleine Modelle halten das oft für eine Abbuchung ohne Beleg. */
function meansTransit(text: string): boolean {
  const has = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})`, 'iu').test(text);
  if (otherWish.test(text) || asksForMore(text, { command: 'bookTransit' })) return false;
  return has('umbuchung|geldtransit') || (amountsIn(text).length > 0 && (has('rücklage|tagesgeld|sparkonto') || (has('kasse') && has('abgehoben|eingezahlt|bank|konto|geldautomat|automat'))));
}

/** Sätze aus der Liste, Wort für Wort. */
export function listedSentence(text: string): Wish | undefined {
  // So fragt der Knopf unter dem Monatsbericht.
  if (/^exportiere \S+ \d{4} für den steuerberater$/.test(key(text))) return { command: 'exportMonth' };
  if (/^(wie|womit|wobei) (kannst|könntest) du mir( hier)?( bei| weiter)?\s?helfen$|^was (kann|könnte) ich( hier)?( alles)? (machen|tun)$|^was kannst du( hier| alles| für mich)*( machen| tun)?$|^hilfe$/.test(key(text))) return { command: 'help' };
  const name = commandNames.find((n) => !['show', 'newRule', 'fixRule', 'remember', 'draftSales', 'remind', 'draftLikeLast', 'invoiceFromQuote', 'furtherDocument', 'finishDraft', 'changeDraft', 'downPayment', 'closingInvoice', 'seriesInvoice', 'cancelInvoice', 'creditInvoice', 'sendDocument', 'complain', 'splitPrivate', 'settleReturn', 'collectBinder', 'paidPrivately', 'cashEntry', 'addContact', 'editContact', 'explainBooking', 'release', 'rebook', 'draftStanding'].includes(n) && key(commands[n].say) === key(text));
  return name && { command: name };
}

/** Sätze, die genau so in der Liste stehen, versteht Belegritter ohne Modell. Beispiele mit eigenen Angaben gehören nicht dazu. */
export function knownSentence(text: string): Wish | undefined {
  if (meansPayout(text)) return { command: 'bookPayout' };
  if (meansTrip(text)) return { command: 'bookTrip' };
  if (meansBalance(text)) return { command: 'checkBalance' };
  if (meansTransit(text)) return { command: 'bookTransit' };
  return listedSentence(text);
}

/** Ob Einnahmen, Ausgaben oder beides in die Mappe sollen. Ein Name allein meint einen Lieferanten, „Rechnungen an“ einen Kunden. */
export function binderKind(text: string, { name, category }: Pick<Wish, 'name' | 'category'>): 'expenses' | 'income' | 'all' {
  const income = /(?<!\p{L})(?:einnahme|ausgangs(?:rechnung|beleg)|rechnung(?:en)? an(?!\p{L}))/iu.test(text) || (!name && /(?<!\p{L})(?:meine|eigene|unsere)n? rechnungen/iu.test(text));
  const expenses = /(?<!\p{L})(?:ausgabe|eingangs(?:rechnung|beleg)|lieferant)/iu.test(text);
  if (income) return expenses ? 'all' : 'income';
  return expenses || name || category ? 'expenses' : 'all';
}

/** Alle Beträge in Euro, die im Satz stehen, in Cent. */
export const amountsIn = (text: string): number[] => [...text.matchAll(/(?<![\d.,])(\d{1,3}(?:[. \u00a0\u202f]\d{3})+|\d+)(?:,(\d{1,2}))?\s*(?:€|euro?(?!\p{L}))/giu)].map((m) => Number(m[1]!.replace(/\D/g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0')));
/** Ein Tag wie „14.12.“ oder „14.12.2026“ im Satz, als `MM-TT` oder `JJJJ-MM-TT`. */
export function dayIn(text: string): string | undefined {
  const m = /(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{4})?(?!\d)/.exec(text);
  return m ? [m[3], m[2]!.padStart(2, '0'), m[1]!.padStart(2, '0')].filter(Boolean).join('-') : undefined;
}

/** Was der Nutzer sehen möchte. Der Name kommt vom Modell, alles andere liest der Code aus dem Satz. */
export interface Look { kind: 'document' | 'transaction'; types?: string[]; drafts?: true; newest: boolean; /** Eine Belegnummer, wie sie im Satz steht. */ number?: string }
export function lookIn(text: string): Look {
  const has = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})`, 'iu').test(text);
  const kind = has('umsatz|umsätze|zahlung|abbuchung|kontobewegung|buchung(?:en)?(?!\\p{L})|überweisung') && !has('beleg|rechnung|quittung') ? 'transaction' : 'document';
  const own = ['invoice', 'downpaymentinvoice', 'creditnote', 'salesinvoice', 'salescreditnote'];
  const types = has('angebot') ? ['quotation'] : has('lieferschein') ? ['deliverynote'] : has('auftragsbestätigung') ? ['orderconfirmation']
    : has('rechnung(?:en)? an(?!\\p{L})|ausgangs|(?:meine|unsere|eigene)n? (?:\\p{L}+ )?rechnung') ? own : has('eingangs|quittung|bon(?!\\p{L})|rechnung(?:en)? (?:von|vom)(?!\\p{L}).*\\p{L}{3}') && !has('rechnung(?:en)? vom \\d') ? ['purchaseinvoice', 'purchasecreditnote'] : undefined;
  const number = /(?<![\p{L}\d.,-])(?=[\p{L}\d-]*\d)(?=[\p{L}\d-]*(?:\p{L}|-|\d{4}))[\p{L}\d][\p{L}\d/-]{2,}(?![\p{L}\d]|[.,]\d|\s*(?:€|euro))/iu.exec(text.replace(/\d{1,2}\.\d{1,2}\.(?:\d{4})?/g, ' ').replace(/(?<![\d-])20\d\d(?![\d-])/g, ' '))?.[0];
  return { kind, ...(types ? { types } : {}), ...(has('entwurf|entwürfe') ? { drafts: true as const } : {}), newest: has('(?:letzte|neueste|jüngste|aktuelle)[nrs]?(?!\\p{L})(?! (?:monat|woche|jahr|quartal|tage))'), ...(number ? { number } : {}) };
}

/** „Den Beleg vom Baumarkt habe ich privat bezahlt“ meint die Zahlung und nicht eine private Ausgabe. Den Namen liest das Modell. */
export const meansPaidPrivately = (text: string): boolean => /(?<!\p{L})(?:privat|selbst|aus (?:meiner |der )?(?:eigenen|privaten|eigener|privater) tasche|mit (?:meiner |der )?privat\S*(?: karte)?)\s+(?:be|ge|aus)\S*(?:zahlt|legt)(?!\p{L})/iu.test(text) && !/(?<!\p{L})(?:regel|merk|notier|immer|zeig|nicht)/iu.test(text) && !text.trim().endsWith('?');

/** Ein Halt darf nie auf ein Modell warten. */
/** Nur nach einem Halt von Bedeutung. */
/** Ein Ja ohne jeden Zusatz. „Ja, aber …“ ist keines. */
export const agrees = (text: string): boolean => /^(ja|jo|jawohl|genau|ok|okay|passt|einverstanden|gerne?|mach das)( (ja|bitte|gerne?|genau|genau so|passt|passt so|das passt|das passt so|so passt es|mach das|mach das so|so machen|so buchen|buch das so))*$/.test(key(text).replace(/\s*,\s*/g, ' '));
export const wantsResume = (text: string): boolean => /^((mach|arbeite) )?weiter( machen| arbeiten)?( bitte)?$|^weitermachen$/.test(key(text));
export const wantsDiscard = (text: string): boolean => /^(alles )?verwerfen$|^verwirf (es|alles|das)$/.test(key(text));
export const wantsStop = (text: string): boolean => /^(stopp?|halt|anhalten|abbrechen|hör auf|aufhören)( bitte)?$/.test(key(text));

/** Was auf den Merkzettel kommt: der Satz des Nutzers ohne die Aufforderung davor. */
export function noteOf(text: string): string {
  const note = text.trim().replace(/^(bitte\s+)?(merke?|notiere?|schreib)(\s+(dir|bitte|mal|auf))*(\s*[,:]\s*|\s+|$)/i, '');
  return note.charAt(0).toLocaleUpperCase('de') + note.slice(1);
}

const forbidden = /(?<!\p{L})(lösche?n?|stornier\p{L}*|überweise?n?|bezahle?|festschreiben?|übermitt(?:el|l)\p{L}*|verschicke?n?|versende?n?)(?!\p{L})|(?<!\p{L})(schicke?|sende?|melde)(?!\p{L}).*(finanzamt|elster|steuerberater|kanzlei|datev|mail)/iu;

/** „Zeig mir die stornierte Rechnung“ storniert nichts. */
const wantsToSee = /^\s*(?:bitte |kannst du |lass mich |ich (?:will|möchte|muss) )?.{0,40}?(?<!\p{L})(?:zeig\p{L}*|öffne\p{L}*|anzeigen|sehen|ansehen|anschauen|angucken)(?!\p{L})/iu;

/** „Schick den Monat an den Steuerberater“ darf eine Datei vorbereiten. Verschickt wird sie nicht. */
const beyondExport = /(?<!\p{L})(lösche?n?|stornier\p{L}*|überweise?n?|bezahle?|festschreiben?)(?!\p{L})|finanzamt|elster|voranmeldung/iu;

/** Verschicken heißt: an den Kunden. Für alle anderen Empfänger gibt es den Weg nicht. */
const beyondSending = /(?<!\p{L})(lösche?n?|stornier\p{L}*|überweise?n?|bezahle?|festschreiben?|übermitt(?:el|l)\p{L}*)(?!\p{L})|finanzamt|elster|steuerberater|datev/iu;

const beyondCancelling = /(?<!\p{L})(lösche?n?|überweise?n?|bezahle?|festschreiben?|übermitt(?:el|l)\p{L}*)(?!\p{L})|finanzamt|elster/iu;

/** Warum storniert wird, so wie es der Nutzer sagt. Der Grund steht danach in Lexware an der Rechnung. */
export function cancelReason(text: string): string {
  const m = /(?<!\p{L})(?:(weil|wegen)\s+|grund(?: ist)?\s*:?\s+)(.+?)[\s.!]*$/isu.exec(text);
  const reason = m ? `${m[1] ? `${m[1]} ` : ''}${m[2]}`.replace(/\s+/g, ' ') : '';
  return reason.charAt(0).toLocaleUpperCase('de') + reason.slice(1);
}

/** „Stell die Rechnung fertig“ schließt einen Entwurf ab. „Mach den Monat für den Steuerberater fertig“ meint etwas anderes. */
export const meansFinish = (text: string): boolean => /(?<!\p{L})(?:stell|mach|schreib)\p{L}*(?!\p{L}).*(?<!\p{L})fertig(?!\p{L})|fertigstell|(?<!\p{L})(?:schließ\p{L}*(?!\p{L}).*(?<!\p{L})ab(?!\p{L})|abschlie(?:ß|ss)en)/iu.test(text)
  && /rechnung|angebot|lieferschein|auftragsbestätigung|gutschrift|entwurf/iu.test(text) && !otherWish.test(text) && !/steuerberater|kanzlei|datev|finanzamt|monat|quartal|(?<!\p{L})(?:ver)?schick|versend|schlussrechnung|voranmeldung/iu.test(text);

/** „Ändere das Angebot“ und „mach in der Rechnung aus zwei Tagen drei“ meinen den Inhalt eines Entwurfs. Eine andere Kategorie, Anschrift oder ein neuer Beleg sind etwas anderes. */
export const meansChangeDraft = (text: string): boolean => /(?<!\p{L})(?:ändere?|ändern|pass(?:e|t)?(?!\p{L}).*(?<!\p{L})an(?!\p{L})|anpassen|korrigier\p{L}*|streich\p{L}*|ergänz\p{L}*|entfern\p{L}*|lösch\p{L}*|erhöh\p{L}*|senk\p{L}*|(?:mach|nimm|setz)\p{L}*(?!\p{L}).*(?<!\p{L})(?:aus\s+(?:\d|zwei|drei|vier|fünf|sechs|einem|einer)|raus|statt))/iu.test(text)
  && /(?<!\p{L})(?:rechnung|angebot|entwurf)/iu.test(text) && !otherWish.test(text) && !/(?<!\p{L})(?:neue[sn]?\s+(?:rechnung|angebot)|wie\s|kategor|anschrift|adresse|e-?mail|buch|beleg|(?:ver)?schick|versend|storn|gutschr|abschlag|jeden\s+monat|monatlich)/iu.test(text);

/** Löschen, Zahlen, Festschreiben und Verschicken an andere als Kunden gibt es im Gespräch nicht. Das entscheidet der Code: Ein Modell nimmt sonst das nächstbeste Kommando. In einer Regel, einer Notiz oder einer Rechnung dürfen die Wörter vorkommen. */
export const asksForMore = (text: string, { command }: Pick<Wish, 'command'>): boolean => (command === 'show' && wantsToSee.test(text) ? false : command === 'cancelInvoice' ? beyondCancelling.test(text.replace(/(?:weil|wegen|grund).*/isu, '')) : command === 'sendDocument' ? beyondSending.test(text) : command === 'exportMonth' ? beyondExport.test(text) : command === 'prepareTransfers' ? !/überweisung|zahlung|vorbereite|zu überweisen|muss ich/i.test(text) || /(?<!\p{L})(übermitt(?:el|l)\p{L}*|abschicke?n?|lösche?n?)(?!\p{L})/iu.test(text.replace(/(?<!\p{L})(?:ohne|nicht)(?!\p{L}).{0,20}?übermitteln/iu, '')) : command === 'release' && /zuordn|zugeordnet|verknüpf/i.test(text) ? false : !['newRule', 'remember', 'draftSales', 'draftStanding'].includes(command) && forbidden.test(text));
