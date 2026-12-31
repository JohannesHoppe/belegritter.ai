import { german } from './day.ts';
import { shiftDay } from './period.ts';
import { containsName, type ExpectRule, type Rule } from './rules.ts';

/** `payee` darf auch den Verwendungszweck enthalten. */
export interface Payment { payee: string; date: string; cents: number }
export interface Missing { rule: ExpectRule; dueDate: string; overdue: boolean; /** Der Tag ist vorbei, und auch spätere Umsätze sind bekannt. Sonst weiß er es nicht sicher. */ certain: boolean; message: string }

const leadDays = 3;
/** So viele Tage vor der Fälligkeit zählt eine Zahlung schon für sie, auch wenn der Monat noch nicht begonnen hat. */
const earlyDays = 10;

/**
 * Meldet Zahlungen, die fällig werden oder waren und noch fehlen. `known` ist der Zeitraum, aus dem Umsätze gelesen sind; ohne ihn hat noch niemand nachgesehen.
 * Bis die nächste Frist naht, zählt die vorige: Sonst verschwände eine versäumte Zahlung am Monatsersten.
 * Jede Zahlung gilt für eine Frist, und zwar für die ältere, wenn die noch offen ist. Weiter als eine Frist geht er nicht zurück, sonst fehlte nach einem ausgelassenen Monat für immer etwas.
 */
export function findMissing(rules: Rule[], payments: Payment[], today: string, known?: { from: string; until: string }): Missing[] {
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
  return rules.filter((r): r is ExpectRule => r.type === 'expect').flatMap((rule) => {
    const dueIn = (offset: number) => {
      const last = new Date(Date.UTC(year, month + offset, 0));
      return `${last.toISOString().slice(0, 8)}${String(Math.min(rule.dueDay, last.getUTCDate())).padStart(2, '0')}`;
    };
    const offset = [1, 0].find((n) => today >= shiftDay(dueIn(n), -leadDays)) ?? -1;
    const dueDate = dueIn(offset);
    const monthStart = (due: string) => `${due.slice(0, 8)}01`, counts = (due: string) => [monthStart(due), shiftDay(due, -earlyDays)].sort()[0]!;
    // Über einen vergangenen Monat lässt sich nur etwas sagen, wenn seine Umsätze ganz bekannt sind.
    if (offset < 0 && !(known && known.from <= monthStart(dueDate))) return [];
    const paid = payments.filter((p) => p.cents < 0 && p.date <= today && rule.payees.some((name) => containsName(p.payee, name))).map((p) => p.date).sort();
    const before = dueIn(offset - 1);
    // Hat er vorher nie gezahlt, gab es die frühere Frist wohl noch nicht.
    if (known && known.from <= counts(before) && paid.some((d) => d < counts(dueDate))) {
      const late = paid.findIndex((d) => d >= counts(before));
      if (late >= 0) paid.splice(late, 1);
    }
    if (paid.some((d) => d >= counts(dueDate))) return [];
    const overdue = today > dueDate;
    const to = rule.payees.join(' / '), due = `fällig ${overdue ? 'war' : 'ist'} sie am ${german(dueDate)}`;
    return [{ rule, dueDate, overdue, certain: overdue && known !== undefined && known.until > dueDate, message: !known ? `Ob die Zahlung an ${to} schon raus ist, weiß ich noch nicht, ${due}. Hol die Umsätze, dann sehe ich nach.`
      : `Keine Zahlung an ${to} gefunden, ${due}.${known.until < today ? ` Der jüngste Umsatz, den ich kenne, ist vom ${german(known.until)}.` : ''}` }];
  });
}
