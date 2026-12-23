import { containsName, type ExpectRule, type Rule } from './rules.ts';

export interface Payment { payee: string; date: string; cents: number }
export interface Missing { rule: ExpectRule; dueDate: string; overdue: boolean; message: string }

const leadDays = 3;

/** Meldet Zahlungen, die diesen Monat fällig werden und noch fehlen. `readUntil` ist der Tag, bis zu dem die Kontoumsätze bekannt sind: Ohne aktuelle Umsätze ist „fehlt“ nur eine Vermutung, und das sagt die Meldung. */
export function findMissing(rules: Rule[], payments: Payment[], today: string, readUntil: string): Missing[] {
  const month = today.slice(0, 7);
  const lastDay = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
  return rules.filter((r): r is ExpectRule => r.type === 'expect').flatMap((rule) => {
    const day = Math.min(rule.dueDay, lastDay);
    if (Number(today.slice(8)) < day - leadDays) return [];
    const paid = payments.some((p) => p.cents < 0 && p.date.startsWith(month) && p.date <= today && rule.payees.some((name) => containsName(p.payee, name)));
    if (paid) return [];
    const dueDate = `${month}-${String(day).padStart(2, '0')}`;
    const overdue = today > dueDate;
    const stale = readUntil < today ? ` Die Kontoumsätze sind nur bis ${readUntil} bekannt.` : '';
    return [{ rule, dueDate, overdue, message: `Keine Zahlung an ${rule.payees.join(' / ')} gefunden, fällig ${overdue ? 'war' : 'ist'} sie am ${dueDate}.${stale}` }];
  });
}
