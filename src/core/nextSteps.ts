import { commands, onlyReal, type CommandName } from './commands.ts';
import type { PressName } from './orders.ts';
import { count } from './words.ts';

/** Was gerade ansteht. Daraus leitet Belegritter ab, was er als Nächstes vorschlägt. */
export interface Situation {
  /** Bei *Nur ansehen* schlägt er nichts vor, was in Lexware etwas ändert. */
  mayWrite: boolean;
  practice?: boolean;
  /** Kleinunternehmer geben in der Regel keine Voranmeldung ab, und das Finanzamt kann davon befreien. */
  taxFree?: true;
  questions: number;
  /** Belege, die noch nicht gebucht sind. */
  receipts: number;
  /** Dateien im Ordner auf diesem Rechner. */
  inbox: number;
  transactionsRead: boolean;
  /** Zahlungen, die eindeutig zu einem Beleg passen. */
  toLink: number;
  withoutReceipt: number;
  /** Darunter ist eine Zahlung an Amazon. */
  amazon: boolean;
  mailbox: boolean;
  overdue: number;
  /** JJJJ-MM-TT */
  today: string;
}
export interface NextStep { command: PressName; /** Warum gerade das, in einem Satz. */ why: string }

const vatDay = 10;

/** Was nach einem Kommando meist folgt. Es kommt nur vor, wenn sonst nichts drängt. */
const follows: Partial<Record<CommandName, PressName[]>> = {
  readMonth: ['fetchBwa', 'prepareVat', 'exportMonth'], fetchBwa: ['readMonth', 'exportMonth'], prepareVat: ['readTransactions', 'exportMonth'],
  openInvoices: ['readMonth'], bookReceipts: ['readTransactions', 'suggestRules'], linkTransactions: ['unpaidBills', 'readMonth'], previewReceipts: ['bookReceipts', 'suggestRules'],
  uploadReceipts: ['previewReceipts', 'bookReceipts'], readTransactions: ['linkTransactions'], suggestRules: ['reviewBookings'], checkBooks: ['openInvoices'], exportMonth: ['prepareVat'],
};

/** Die nächsten Schritte, der dringendste zuerst. Alles steht im Kern fest, kein Modell denkt sich etwas aus. */
export function nextSteps(s: Situation, last?: CommandName): NextStep[] {
  const steps: NextStep[] = [];
  const add = (command: PressName, why: string) => { if (command !== last && !(s.practice && onlyReal.has(command)) && !(s.taxFree && command === 'prepareVat') && (s.mayWrite || commands[command].effect !== 'write') && !steps.some((step) => step.command === command)) steps.push({ command, why }); };
  if (s.questions > 0) add('openQuestions', `${count(s.questions, 'Rückfrage wartet', 'Rückfragen warten')} auf deine Antwort.`);
  if (s.inbox > 0) add('uploadReceipts', `${count(s.inbox, 'Beleg liegt', 'Belege liegen')} in deinem Ordner und noch nicht in Lexware.`);
  if (s.receipts > 0) add(s.mayWrite ? 'bookReceipts' : 'previewReceipts', `${count(s.receipts, 'Beleg ist', 'Belege sind')} noch nicht gebucht.`);
  if (!s.transactionsRead) add('readTransactions', 'Deine Umsätze habe ich seit dem Start noch nicht gelesen.');
  if (s.toLink > 0) add('linkTransactions', `${count(s.toLink, 'Zahlung passt', 'Zahlungen passen')} eindeutig zu einem Beleg.`);
  if (s.withoutReceipt > 0) add(s.mailbox ? 'searchMail' : 'readTransactions', `Zu ${count(s.withoutReceipt, 'Abbuchung', 'Abbuchungen')} fehlt ein Beleg.`);
  if (s.overdue > 0) add('openInvoices', `${count(s.overdue, 'Rechnung ist', 'Rechnungen sind')} überfällig.`);
  if (Number(s.today.slice(8)) <= vatDay) add('prepareVat', 'Anfang des Monats steht oft die Umsatzsteuer an.');
  if (s.amazon) add('searchAmazon', 'Zu einer Zahlung an Amazon fehlt der Beleg.');
  for (const command of (last && follows[last]) ?? []) add(command, `Das passt oft zu dem, was wir gerade gemacht haben: ${commands[command].what}.`);
  add('readMonth', 'So siehst du, wo du gerade stehst.');
  add('suggestRules', 'Jede Regel erspart dir künftig Rückfragen.');
  add('checkBooks', 'Ich finde doppelte Belege und alte Entwürfe.');
  return steps;
}

/** Alles, was sich sagen lässt, nach Themen geordnet. */
export const topics: Record<string, CommandName[]> = {
  'Ansehen': ['show', 'openQuestions', 'status', 'recallWork', 'explainBooking'],
  'Belege': ['uploadReceipts', 'previewReceipts', 'bookReceipts', 'rebook', 'deleteReceipt', 'complain', 'searchMail', 'searchAmazon', 'draftStanding', 'paidPrivately', 'undoPrivate', 'bookTakings', 'cashEntry', 'cancelCash', 'ownReceipt', 'taxReceipt', 'bookTrip', 'bookMeals', 'collectBinder'],
  'Konto': ['fetchFromBank', 'readTransactions', 'linkTransactions', 'confirmPayments', 'splitPrivate', 'splitLoan', 'bookTogether', 'bookTransit', 'bookPayout', 'settleReturn', 'linkPayment', 'release', 'remarkPayment', 'hideTransaction', 'unpaidBills', 'prepareTransfers'],
  'Kunden': ['openInvoices', 'draftSales', 'draftLikeLast', 'markQuote', 'invoiceFromQuote', 'furtherDocument', 'changeDraft', 'finishDraft', 'deleteDraft', 'downPayment', 'closingInvoice', 'seriesInvoice', 'changeSeries', 'sendDocument', 'remind', 'writeOff', 'cancelInvoice', 'creditInvoice'],
  'Kontakte': ['addContact', 'editContact', 'archiveContact'],
  'Zahlen und Steuer': ['readMonth', 'sumPeriod', 'showOutlook', 'fetchBwa', 'prepareVat', 'reviewTaxes', 'exportMonth', 'checkBooks', 'checkBalance', 'showCash', 'readCompany'],
  'Regeln und Notizen': ['suggestRules', 'newRule', 'fixRule', 'reviewBookings', 'remember', 'notes'],
};
