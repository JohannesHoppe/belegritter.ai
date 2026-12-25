import type { BankLine } from './bankFile.ts';
import { collectiveContact } from './books.ts';
import { companyKey, containsName, fold, similarCompany } from './rules.ts';
import type { ReadValues } from './readText.ts';

/** Was die Suche von einer Abbuchung kennt. */
export type BankPayment = Pick<BankLine, 'name' | 'purpose' | 'date' | 'cents'>;
/** Die Quelle gibt nichts mehr her, etwa weil die Anmeldung abgelaufen ist. Dann hat es keinen Sinn, mit der nächsten Abbuchung weiterzumachen. */
export class SourceGone extends Error {}

/** So weit liegen Rechnung und Abbuchung höchstens auseinander, mit der Rechnungsnummer im Verwendungszweck weiter. */
const daysNear = 20, daysNamed = 40;
const day = 86_400_000;

/** Wörter, die im Namen eines Empfängers stehen, ohne ihn zu benennen. */
const common = /^(?:sagt|danke|vielen|dank|europe|europa|deutschland|germany|international|online|service|services|shop|payments?|zahlung|rechnung|lastschrift|kartenzahlung|visa|mastercard|paypal|klarna|sumup|gesellschaft|verwaltung|und|der|die|das|fuer|von|gmbh|inc|ltd|sarl|luxembourg)$/;

/** Das Wort, unter dem sich der Absender am ehesten findet: das erste aussagekräftige aus dem Namen, bei Zahlungsdiensten aus dem Verwendungszweck. */
export function searchWord({ name, purpose }: Pick<BankLine, 'name' | 'purpose'>): string | undefined {
  const words = (text: string) => companyKey(text).split(' ').filter((w) => /^\p{L}[\p{L}\p{N}]{3,}$/u.test(w) && !common.test(fold(w)));
  return words(name)[0] ?? words(purpose)[0];
}

/**
 * Die Suchen für eine Abbuchung in der Sprache von Gmail, die genaueste zuerst. Zeiten stehen in Sekunden, denn Tage deutet Gmail in kalifornischer Zeit.
 * Gesucht wird nur, was der Nutzer bekommen hat, nicht was er selbst verschickt.
 */
export function mailQueries(line: BankPayment): string[] {
  const at = Date.parse(`${line.date}T12:00:00Z`), seconds = (days: number) => Math.round((at + days * day) / 1000);
  const frame = `has:attachment -in:sent -in:drafts after:${seconds(-daysNamed)} before:${seconds(daysNear)}`;
  const word = searchWord(line), amount = (Math.abs(line.cents) / 100).toFixed(2);
  return [...(word ? [`${frame} "${word}"`] : []), `${frame} {"${amount.replace('.', ',')}" "${amount}"}`];
}

/** `sure`: Betrag, Zeit und Absender passen. `maybe`: Der Name passt nicht erkennbar, dann entscheidet der Nutzer. */
export function fitsPayment(line: BankPayment, found: ReadValues): 'sure' | 'maybe' | undefined {
  if (line.cents >= 0 || found.kind !== 'invoice' || found.grossCents !== -line.cents || !found.date) return undefined;
  const squeeze = (text: string) => fold(text).replace(/[^\p{L}\p{N}]+/gu, '');
  const named = found.number !== undefined && squeeze(found.number).length >= 5 && squeeze(line.purpose).includes(squeeze(found.number));
  if (Math.abs(Date.parse(line.date) - Date.parse(found.date)) > (named ? daysNamed : daysNear) * day) return undefined;
  if (named) return 'sure';
  const supplier = found.supplier && collectiveContact.test(found.supplier) ? undefined : found.supplier;
  return supplier && (similarCompany(supplier, line.name) || containsName(`${line.name} ${line.purpose}`, companyKey(supplier))) ? 'sure' : 'maybe';
}

/** Zu so vielen Abbuchungen sucht er auf einmal, im Takt und auf Wunsch. */
const perRound = 5, atOnce = 40;
/** Eine Rechnung kommt manchmal später. Von selbst sucht er danach noch einmal, aber nicht jede Stunde und nicht ewig. */
const againAfterDays = 7, forDays = 90;

/** Wozu er jetzt das Postfach durchsucht: erst, was noch nie dran war, dann das Neueste. `known` nennt frühere Suchen, `waiting` die Dateien im Belegordner. */
export function dueForSearch<T extends { id: string; date: string }>(missing: T[], known: Map<string, { at: string; result: { did: string; file?: string } }>, waiting: string[], today: string, alone: boolean): { now: T[]; left: number } {
  const since = (at: string) => (Date.parse(today) - Date.parse(at)) / day;
  const due = missing.filter(({ id, date }) => {
    const before = known.get(id);
    if (before?.result.did === 'found' && (alone || waiting.includes(before.result.file ?? ''))) return false;
    return !alone || (since(date) <= forDays && (!before || since(before.at) >= againAfterDays));
  }).sort((a, b) => (known.get(a.id)?.at ?? '').localeCompare(known.get(b.id)?.at ?? '') || b.date.localeCompare(a.date));
  const now = due.slice(0, alone ? perRound : atOnce);
  return { now, left: due.length - now.length };
}
