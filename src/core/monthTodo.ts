import type { BankLine } from './bankFile.ts';
import { type Entry } from './books.ts';
import { companyKey } from './rules.ts';
import { isTakings } from './takings.ts';
import { german } from './day.ts';
import { euro } from './decide.ts';
import { shiftDay, shiftMonth } from './period.ts';
import { count } from './words.ts';

/** Was in einem Monat noch zu klären ist, bevor jemand mit seinen Zahlen weiterarbeitet. `items` nennt Beispiele beim Namen. */
export interface MonthTodo { kind: 'takings' | 'running' | 'unchecked' | 'undated' | 'draft' | 'open' | 'unread' | 'missing' | 'outdated'; message: string; items: string[] }

/** Kurz nach dem Hochladen liest Lexware den Beleg noch, dann heißt er `blank`. */
const unbooked = (e: Entry) => ['unchecked', 'blank'].includes(e.status);

/** So viele Monate in Folge muss eine Rechnung gekommen sein, damit ihr Ausbleiben auffällt. */
const regularMonths = 3;
/** Unter einem Sammelkontakt stehen verschiedene Firmen. Dort bleibt nichts regelmäßig aus. */
const collective = /sammel/i;

/** So steht Geld auf dem Konto, das vorher durch eine Ladenkasse oder ein Kartengerät ging. */
const fromTill = /bareinzahlung|karten(?:abrechnung|ums[aä]tz|zahlungen)|kassenabschluss|sumup|zettle/i;

/** An so vielen Tagen muss jemand bar oder mit Karte kassiert haben, damit eine Kasse zu erwarten ist. Eine einzelne Barzahlung macht noch keinen Laden. */
const tillDays = 3;

/** Montag bis Samstag, bis einschließlich `until`. */
function workdays(month: string, until: string): number {
  let days = 0;
  for (let day = `${month}-01`; day <= until; day = shiftDay(day, 1)) if (new Date(day).getUTCDay() !== 0) days++;
  return days;
}

/** `lines` sind die gelesenen Umsätze; ohne sie ist unbekannt, wo ein Beleg fehlt, und das steht dann da. */
/** `cash` ist das gelesene Kassenbuch. */
export function monthTodos(entries: Entry[], lines: (BankLine & { state: string; account?: string; /** Jemand anders hat ihn gebucht. */ settled?: true })[], month: string, today: string, cash?: readonly BankLine[]): MonthTodo[] {
  const todos: MonthTodo[] = [];
  const add = (kind: MonthTodo['kind'], message: string, items: string[] = []) => { todos.push({ kind, message, items }); };
  const label = (e: Entry) => [e.name || 'Ohne Namen', e.number].filter(Boolean).join(', ');
  const inMonth = entries.filter((e) => e.date?.startsWith(month));
  const over = today.slice(0, 7) > month;
  if (!over) add('running', 'Der Monat läuft noch. Es können weitere Belege und Umsätze dazukommen.');

  // Eine Einnahme, die nicht aus Lexware selbst stammt, ist eine Tageseinnahme oder eine hochgeladene Rechnung.
  // Eine Einnahme, die direkt ins Kassenbuch kam, hat keinen Beleg und fehlt deshalb in jeder Summe aus der Belegliste.
  const byHand = (cash ?? []).filter((c) => c.cents > 0 && c.date.startsWith(month) && /^einnahme/i.test(c.name));
  if (byHand.length > 0) add('takings', `${count(byHand.length, 'Einnahme steht', 'Einnahmen stehen')} nur im Kassenbuch, ohne Beleg, zusammen ${euro(byHand.reduce((sum, c) => sum + c.cents, 0))}. In den Zahlen hier ${byHand.length === 1 ? 'fehlt sie' : 'fehlen sie'}. Buch sie nicht noch einmal, sonst liegt das Geld doppelt in der Kasse.`, byHand.map((c) => `${german(c.date)}: ${euro(c.cents)}`));
  const till = lines.some((l) => l.cents > 0 && fromTill.test(`${l.name} ${l.purpose}`)) || new Set(entries.filter((e) => isTakings(e.number)).map((e) => e.date)).size >= tillDays;
  if (till && !inMonth.some((e) => e.type === 'salesinvoice' && !['voided', 'draft'].includes(e.status))) add('takings', 'Du nimmst auch Bargeld oder Kartenzahlungen ein, in diesem Monat ist aber keine Tageseinnahme gebucht. Ohne sie stimmen Gewinn und Umsatzsteuer nicht.');

  else if (till) {
    // Wer Tageseinnahmen bucht, bucht sie für jeden offenen Tag. Wie viele das sind, zeigt der Monat davor, sonst gelten Montag bis Samstag.
    const booked = (m: string) => [...new Set(entries.filter((e) => isTakings(e.number) && !['voided', 'draft'].includes(e.status) && e.date?.startsWith(m)).map((e) => e.date!))].sort();
    const now = booked(month), before = shiftMonth(month, -1), last = shiftDay(`${shiftMonth(month, 1)}-01`, -1), usual = booked(before).length;
    const share = usual === 0 ? 1 : Math.min(1, usual / workdays(before, shiftDay(`${month}-01`, -1)));
    if (now.length > 0 && now.length < workdays(month, today < last ? today : last) * share / 2) add('takings', `Tageseinnahmen sind in diesem Monat erst für ${count(now.length, 'Tag', 'Tage')} gebucht. Fehlen andere, stimmen Gewinn und Umsatzsteuer nicht.${cash ? '' : ' Sieh vorher ins Kassenbuch: Was dort schon steht, darf nicht noch einmal hinein.'}`, now.map(german));
  }

  const unchecked = inMonth.filter(unbooked);
  if (unchecked.length > 0) add('unchecked', `${count(unchecked.length, 'Beleg ist', 'Belege sind')} noch nicht gebucht und ${unchecked.length === 1 ? 'fehlt' : 'fehlen'} in den Zahlen.`, unchecked.map(label));
  const undated = entries.filter((e) => unbooked(e) && !e.date);
  if (undated.length > 0) add('undated', `${count(undated.length, 'Beleg hat', 'Belege haben')} noch kein Datum und ${undated.length === 1 ? 'könnte' : 'könnten'} hierher gehören.`, undated.map(label));
  const drafts = inMonth.filter((e) => e.status === 'draft' && ['invoice', 'creditnote', 'downpaymentinvoice'].includes(e.type));
  if (drafts.length > 0) add('draft', `${count(drafts.length, 'eigene Rechnung liegt', 'eigene Rechnungen liegen')} in Lexware noch als Entwurf.`, drafts.map(label));

  if (lines.length === 0) add('unread', 'Die Umsätze dieses Monats kenne ich noch nicht. Hol sie, dann sehe ich, wo ein Beleg fehlt.');
  // Je Konto, denn der Abruf kann bei einem scheitern. Ein Konto, auf dem sich lange nichts tat, ist eher stillgelegt.
  const accounts = [...Map.groupBy(lines, (l) => l.account ?? '')].map(([name, of]) => ({ name, days: of.map((l) => l.date).sort() })).filter(({ days }) => days.at(-1)! >= `${shiftMonth(month, -1)}-01`);
  const at = (name: string) => (accounts.length > 1 && name ? ` auf ${name}` : '');
  const firstDay = lines.map((l) => l.date).sort()[0];
  if (firstDay !== undefined && firstDay > `${month}-01`) add('unread', `Umsätze kenne ich erst ab dem ${german(firstDay)}. Was davor war, konnte ich nicht vergleichen.`);
  const ends = accounts.length > 0 ? accounts : lines.length > 0 ? [{ name: '', days: lines.map((l) => l.date).sort() }] : [];
  for (const { name, days } of ends) if (over && days.at(-1)! < shiftDay(`${shiftMonth(month, 1)}-01`, -1)) add('unread', `Der jüngste Umsatz${at(name)}, den ich kenne, ist vom ${german(days.at(-1)!)}. Hol die Umsätze noch einmal, falls danach etwas dazukam.`);
  const open = lines.filter((l) => l.date.startsWith(month) && l.state !== 'assigned' && !l.settled);
  if (open.length > 0) add('open', `${count(open.length, 'Umsatz hat', 'Umsätze haben')} noch keinen Beleg und keine Kategorie.`, open.map((l) => `${l.name || l.purpose}, ${german(l.date)}`));

  if (over) {
    const invoices = entries.filter((e) => e.type === 'purchaseinvoice' && e.status !== 'voided' && e.date && e.name && !collective.test(e.name));
    const suppliers = (m: string) => new Map(invoices.filter((e) => e.date!.startsWith(m)).map((e) => [companyKey(e.name), e.name]));
    const now = suppliers(month);
    const before = Array.from({ length: regularMonths }, (_, i) => suppliers(shiftMonth(month, -1 - i)));
    const missing = [...before[0]!].filter(([key]) => !now.has(key) && before.every((m) => m.has(key))).map(([, name]) => name);
    if (missing.length > 0) add('missing', `${missing.length === 1 ? 'Von diesem Lieferanten kam' : 'Von diesen Lieferanten kam'} zuletzt jeden Monat eine Rechnung, in diesem Monat keine.`, missing);
  }
  return todos;
}
