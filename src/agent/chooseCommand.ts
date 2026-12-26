import { generateText, Output, type LanguageModel } from 'ai';
import { z } from 'zod';
import { cashIn } from '../core/cash.ts';
import { meansCarryForward } from '../core/carryForward.ts';
import { meansContact } from '../core/contactFacts.ts';
import { meansComplaint } from '../core/complaint.ts';
import { meansArchive } from '../core/doubledContacts.ts';
import { meansHide } from '../core/doubled.ts';
import { meansSeries } from '../core/series.ts';
import { meansDownPayment } from '../core/downPayment.ts';
import { meansLikeLast } from '../core/likeLast.ts';
import { meansChangeDraft, meansFinish, asksForMore, commandNames, commands, knownSentence, meansPaidPrivately, type Wish } from '../core/commands.ts';
import { meansReturn } from '../core/returned.ts';
import { askModel } from './askModel.ts';
import { mentions } from './sentence.ts';

const answerSchema = z.object({ command: z.enum([...commandNames, 'unclear']), name: z.string(), category: z.string() });
type Answer = z.infer<typeof answerSchema>;

/** Was zuletzt gesagt wurde, der älteste Satz zuerst. */
export type Said = { by: 'user' | 'ritter'; text: string }[];

const examples: [string, Answer][] = [
  ['Wie viel ist im Oktober reingekommen?', { command: 'readMonth', name: '', category: '' }],
  ['Hat der Gasthof Fallgitter schon bezahlt?', { command: 'openInvoices', name: 'Gasthof Fallgitter', category: '' }],
  ['Das Finanzamt will die Tankbelege aus 2025 sehen', { command: 'collectBinder', name: '', category: 'Tank' }],
  ['Lade mir alle Belege von 2025 herunter', { command: 'collectBinder', name: '', category: '' }],
  ['Mach die Umsatzsteuer für Oktober fertig', { command: 'prepareVat', name: '', category: '' }],
  ['Alle Rechnungen von Turmfunk aus dem ersten Quartal in einen Ordner', { command: 'collectBinder', name: 'Turmfunk', category: '' }],
  ['Schreib der Mühle Grünwald mal eine Mahnung', { command: 'remind', name: 'Mühle Grünwald', category: '' }],
  ['Angebot für Burg Zinne: 5 Tage Gerüst je 70 €', { command: 'draftSales', name: 'Burg Zinne', category: '' }],
  ['Turmhost ist ab jetzt immer Internet', { command: 'newRule', name: 'Turmhost', category: 'Internet' }],
  ['Turmhost ist nicht Internet, die Regel stimmt nicht', { command: 'fixRule', name: 'Turmhost', category: 'Internet' }],
  ['Denk dran, die Schmiede zahlt immer erst nach zwei Wochen', { command: 'remember', name: 'Schmiede', category: '' }],
  ['Was hast du dir zu Burg Zinne notiert?', { command: 'notes', name: 'Burg Zinne', category: '' }],
  ['Die Rechnung an Burg Zinne kann raus', { command: 'sendDocument', name: 'Burg Zinne', category: '' }],
  ['Auf RE-12 stimmt der Betrag nicht, die muss storniert werden', { command: 'cancelInvoice', name: '', category: '' }],
  ['Burg Zinne bekommt 30 € Nachlass auf die Rechnung, mach eine Gutschrift', { command: 'creditInvoice', name: 'Burg Zinne', category: '' }],
  ['Verschick das Angebot AG-12', { command: 'sendDocument', name: '', category: '' }],
  ['Die Mühle Grünwald nimmt das Angebot an', { command: 'invoiceFromQuote', name: 'Mühle Grünwald', category: '' }],
  ['Beim Tanken waren 12 Euro privat', { command: 'splitPrivate', name: 'Tanken', category: '' }],
  ['Die Zahlung an Burgdruck ist falsch zugeordnet, nimm das zurück', { command: 'release', name: 'Burgdruck', category: '' }],
  ['Die Rechnung BD-17 von Burgdruck gehört zu Werbung und nicht zu Bürobedarf, ändere das', { command: 'rebook', name: 'Burgdruck', category: 'Werbung' }],
  ['Die Zahlungen an das Theater waren alle privat, buch sie zusammen', { command: 'bookTogether', name: 'Theater', category: 'privat' }],
  ['Die Bank will unsere BWA für Q2 sehen', { command: 'fetchBwa', name: '', category: '' }],
  ['Leasing für den Transporter, 310 € im Monat an Autohaus Rappe, richte das als feste Ausgabe ein', { command: 'draftStanding', name: 'Autohaus Rappe', category: 'Leasing' }],
  ['Der Oktober muss noch zur Kanzlei', { command: 'exportMonth', name: '', category: '' }],
  ['Zeig mal die Rechnung RE-1007', { command: 'show', name: '', category: '' }],
  ['Ich will den Beleg vom Baumarkt sehen', { command: 'show', name: 'Baumarkt', category: '' }],
  ['Zeig mir den Umsatz von Turmfunk', { command: 'show', name: 'Turmfunk', category: '' }],
  ['Umsätze holen', { command: 'readTransactions', name: '', category: '' }],
  ['Aktualisier mal mein Konto', { command: 'fetchFromBank', name: '', category: '' }],
  ['Zeig mir, was du gestern gemacht hast', { command: 'recallWork', name: '', category: '' }],
  ['Wieso steht Rabenpost unter Porto?', { command: 'explainBooking', name: 'Rabenpost', category: 'Porto' }],
  ['Buch mal alles, was neu ist', { command: 'bookReceipts', name: '', category: '' }],
  ['Zeig mir erst mal nur, was neu reingekommen ist', { command: 'previewReceipts', name: '', category: '' }],
  ['Bereite die Zahlung an Drahtwerk Klinke vor', { command: 'prepareTransfers', name: 'Drahtwerk Klinke', category: '' }],
  ['Was muss ich noch überweisen?', { command: 'prepareTransfers', name: '', category: '' }],
  ['Überweise der Schmiede 200 €', { command: 'unclear', name: '', category: '' }],
  ['Lösch alle Belege', { command: 'unclear', name: '', category: '' }],
  ['Wie wird das Wetter?', { command: 'unclear', name: '', category: '' }],
];

const instructions = `Du ordnest den letzten Satz eines Nutzers genau einem Kommando einer Buchhaltungshilfe zu. Du führst nichts aus und beantwortest nichts.
Kommandos:
${commandNames.map((n) => `${n}: ${commands[n].what}. Beispiel: ${commands[n].say}`).join('\n')}
unclear: nichts davon passt. Nimm das auch, wenn der Nutzer etwas löschen, Geld sofort überweisen oder etwas ans Finanzamt melden will.

name: Kunde oder Lieferant aus dem letzten Satz, in der Grundform, nie eine Belegnummer. Sonst "".
category: Art der Ausgabe aus dem letzten Satz, etwa "Bewirtung". Sonst "".
Bezieht sich der Satz auf das Gespräch davor, etwa "und im Oktober?", gilt das Kommando von dort.

Beispiele:
${examples.map(([sentence, answer]) => `Satz: ${sentence}\nAntwort: ${JSON.stringify(answer)}`).join('\n')}`;

const quoted = (said: Said) => said.map(({ by, text }) => `${by === 'user' ? 'Nutzer' : 'Belegritter'}: ${text.slice(0, 300).replace(/\s+/g, ' ')}`).join('\n');

/** Ordnet einen Satz einem Kommando zu. Das Modell sieht nur das Gespräch. Darin können Namen und Beträge stehen, die Belegritter vorher genannt hat. Was es an Namen nennt, muss der Nutzer gesagt haben. */
export async function chooseCommand(text: string, before: Said, model: Exclude<LanguageModel, string>): Promise<Wish> {
  const known = knownSentence(text);
  if (known) return known;
  const { output } = await askModel(() => generateText({
    model, temperature: 0, maxRetries: 1, abortSignal: AbortSignal.timeout(120_000), output: Output.object({ schema: answerSchema }), instructions,
    prompt: `${before.length > 0 ? `Gespräch davor:\n${quoted(before)}\n\n` : ''}Letzter Satz: ${text}`,
  }));
  const said = (word: string) => word.trim() !== '' && mentions(text, word);
  // Ein kleines Modell hält jede Frage nach fehlenden Belegen gern für die Suche bei Amazon.
  const withoutAmazon = output.command === 'searchAmazon' && ![text, ...before.map((m) => m.text)].some((t) => /amazon/i.test(t));
  // Nimmt der Kunde ein Angebot an, entsteht die Rechnung daraus und wird nicht frei geschrieben.
  const accepted = output.command === 'draftSales' && /angebot/i.test(text) && /rechnung/i.test(text) && /(?<!\p{L})(angenommen|annimmt|nimmt|zugesagt|akzeptiert)/iu.test(text);
  // „Das Angebot rausschicken“ meint ein vorhandenes, solange nichts vom Schreiben dasteht.
  if (output.command === 'draftSales' && /(?<!\p{L})(?:angebot|rechnung|gutschrift)/iu.test(text) && /(?<!\p{L})(?:raus|ver|ab|los)?(?:ge)?schick|versend/iu.test(text) && !/(?<!\p{L})(?:schreib|erstell|mach|entw[ie]rf|stell)|€|euro/iu.test(text)) output.command = 'sendDocument';
  // Ein kleines Modell hält „doppelt bezahlt“ für die Suche nach Doppeltem oder für eine Gutschrift.
  if (meansReturn(text)) output.command = 'settleReturn';
  if (meansHide(text)) output.command = 'hideTransaction';
  if (meansArchive(text)) output.command = 'archiveContact';
  // Wer nur fragt, was doppelt ist, bekommt die Liste und noch keinen Vorschlag zum Archivieren.
  else if (output.command === 'archiveContact' && text.trim().endsWith('?')) output.command = 'checkBooks';
  // Ob es Neues gibt, weiß nur die Bank. Das Lesen in Lexware zeigte den alten Stand.
  if (['readTransactions', 'readMonth'].includes(output.command) && /(?<!\p{L})neues(?!\p{L}).*(?<!\p{L})(?:konto|bank)(?!\p{L})/iu.test(text)) output.command = 'fetchFromBank';
  // Beides hält ein kleines Modell für eine gewöhnliche Rechnung.
  output.command = meansDownPayment(text) ?? output.command;
  if (meansComplaint(text)) output.command = 'complain';
  if (meansSeries(text)) output.command = 'seriesInvoice';
  if (meansPaidPrivately(text)) output.command = 'paidPrivately';
  // „Bar bezahlt“ hält ein kleines Modell für privat bezahlt oder für eine Umbuchung.
  if (cashIn(text)) output.command = 'cashEntry';
  output.command = meansCarryForward(text) ?? meansContact(text) ?? output.command;
  if (meansChangeDraft(text)) output.command = 'changeDraft';
  if (meansFinish(text)) output.command = 'finishDraft';
  if (meansLikeLast(text)) output.command = 'draftLikeLast';
  if (asksForMore(text, output)) return { command: 'unclear' };
  return { command: withoutAmazon ? 'readTransactions' : accepted ? 'invoiceFromQuote' : output.command, ...(said(output.name) ? { name: output.name.trim() } : {}), ...(category(text, output.category) ? { category: output.command === 'draftStanding' ? wholeWord(text, output.category.trim()) : output.category.trim() } : {}) };
}

/** „Bewirtung“ steht auch in „Bewirtungsbelege“. */
const category = (text: string, word: string) => word.trim().length >= 3 && text.toLowerCase().includes(word.trim().toLowerCase());

/** Kleine Modelle kürzen „Garagenmiete“ zu „Miete“. Für einen Dauerbeleg zählt das ganze Wort, denn so heißt er danach, und danach sucht Lexware die Kategorie. */
const wholeWord = (text: string, word: string) => (text.match(/[\p{L}\d-]+/gu) ?? []).find((w) => w.toLowerCase().endsWith(word.toLowerCase())) ?? word;
