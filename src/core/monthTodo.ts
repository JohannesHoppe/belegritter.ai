import type { BankLine } from './bankFile.ts';
import { companyKey, type Entry } from './books.ts';
import { german } from './day.ts';
import { shiftDay, shiftMonth } from './period.ts';

/** Was in einem Monat noch zu klären ist, bevor jemand mit seinen Zahlen weiterarbeitet. `items` nennt Beispiele beim Namen. */
export interface MonthTodo { kind: 'running' | 'unchecked' | 'undated' | 'draft' | 'open' | 'unread' | 'missing'; message: string; items: string[] }

/** So viele Monate in Folge muss eine Rechnung gekommen sein, damit ihr Ausbleiben auffällt. */
const regularMonths = 3;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Unter einem Sammelkontakt stehen verschiedene Firmen. Dort bleibt nichts regelmäßig aus. */
const collective = /sammel/i;

/** `lines` sind die gelesenen Umsätze; ohne sie ist unbekannt, wo ein Beleg fehlt, und das steht dann da. */
export function monthTodos(entries: Entry[], lines: (BankLine & { state: string })[], month: string, today: string): MonthTodo[] {
  const todos: MonthTodo[] = [];
  const add = (kind: MonthTodo['kind'], message: string, items: string[] = []) => { todos.push({ kind, message, items }); };
  const label = (e: Entry) => [e.name || 'Ohne Namen', e.number].filter(Boolean).join(', ');
  const inMonth = entries.filter((e) => e.date?.startsWith(month));
  const over = today.slice(0, 7) > month;
  if (!over) add('running', 'Der Monat läuft noch. Es können weitere Belege und Umsätze dazukommen.');

  const unchecked = inMonth.filter((e) => e.status === 'unchecked');
  if (unchecked.length > 0) add('unchecked', `${count(unchecked.length, 'Beleg ist', 'Belege sind')} noch nicht gebucht und ${unchecked.length === 1 ? 'fehlt' : 'fehlen'} in den Zahlen.`, unchecked.map(label));
  const undated = entries.filter((e) => e.status === 'unchecked' && !e.date);
  if (undated.length > 0) add('undated', `${count(undated.length, 'Beleg hat', 'Belege haben')} noch kein Datum und ${undated.length === 1 ? 'könnte' : 'könnten'} hierher gehören.`, undated.map(label));
  const drafts = inMonth.filter((e) => e.status === 'draft' && ['invoice', 'creditnote', 'downpaymentinvoice'].includes(e.type));
  if (drafts.length > 0) add('draft', `${count(drafts.length, 'eigene Rechnung liegt', 'eigene Rechnungen liegen')} in Lexware noch als Entwurf.`, drafts.map(label));

  const days = lines.map((l) => l.date).sort(), first = days[0], last = days.at(-1);
  if (first === undefined) add('unread', 'Die Umsätze dieses Monats kenne ich noch nicht. Hol sie, dann sehe ich, wo ein Beleg fehlt.');
  else if (first > `${month}-01`) add('unread', `Umsätze kenne ich erst ab dem ${german(first)}. Was davor war, konnte ich nicht vergleichen.`);
  if (over && last !== undefined && last < shiftDay(`${shiftMonth(month, 1)}-01`, -1)) add('unread', `Der jüngste Umsatz, den ich kenne, ist vom ${german(last)}. Hol die Umsätze noch einmal, falls danach etwas dazukam.`);
  const open = lines.filter((l) => l.date.startsWith(month) && l.state !== 'assigned');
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
