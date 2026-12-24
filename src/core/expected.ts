import { containsName, type ExpectRule, type Rule } from './rules.ts';

/** `payee` darf auch den Verwendungszweck enthalten. */
export interface Payment { payee: string; date: string; cents: number }
export interface Missing { rule: ExpectRule; dueDate: string; overdue: boolean; message: string }

const leadDays = 3;
const german = (iso: string) => iso.split('-').reverse().join('.');

/**
 * Meldet Zahlungen, die fällig werden oder waren und noch fehlen. `known` ist der Zeitraum, aus dem Umsätze gelesen sind; ohne ihn hat noch niemand nachgesehen.
 * Bis die Frist dieses Monats naht, zählt die des vorigen: Sonst verschwände eine versäumte Zahlung am Monatsersten.
 */
export function findMissing(rules: Rule[], payments: Payment[], today: string, known?: { from: string; until: string }): Missing[] {
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
  return rules.filter((r): r is ExpectRule => r.type === 'expect').flatMap((rule) => {
    const dueIn = (offset: number) => {
      const last = new Date(Date.UTC(year, month + offset, 0));
      return `${last.toISOString().slice(0, 8)}${String(Math.min(rule.dueDay, last.getUTCDate())).padStart(2, '0')}`;
    };
    const current = dueIn(0);
    const near = Number(today.slice(8)) >= Number(current.slice(8)) - leadDays;
    const dueDate = near ? current : dueIn(-1);
    const start = `${dueDate.slice(0, 8)}01`;
    // Über den vorigen Monat lässt sich nur etwas sagen, wenn seine Umsätze ganz bekannt sind.
    if (!near && !(known && known.from <= start)) return [];
    if (payments.some((p) => p.cents < 0 && p.date >= start && p.date <= today && rule.payees.some((name) => containsName(p.payee, name)))) return [];
    const overdue = today > dueDate;
    const to = rule.payees.join(' / '), due = `fällig ${overdue ? 'war' : 'ist'} sie am ${german(dueDate)}`;
    return [{ rule, dueDate, overdue, message: !known ? `Ob die Zahlung an ${to} schon raus ist, weiß ich noch nicht, ${due}. Hol die Umsätze, dann sehe ich nach.`
      : `Keine Zahlung an ${to} gefunden, ${due}.${known.until < today ? ` Der jüngste Umsatz, den ich kenne, ist vom ${german(known.until)}.` : ''}` }];
  });
}
