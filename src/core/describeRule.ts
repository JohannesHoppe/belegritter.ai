import { euro } from './decide.ts';
import { isPrivate } from './privatePayments.ts';
import type { Condition, Rule } from './rules.ts';

const list = (names: string[]) => names.map((n) => `„${n}“`).join(', ').replace(/, ([^,]*)$/, ' oder $1');

/** Sagt in normalem Deutsch, was die Regel wirklich tut. Der Text entsteht aus der Regel selbst, nicht aus dem Modell, damit der Nutzer einen Übersetzungsfehler sieht. */
export function describeRule(rule: Rule): string {
  if (rule.type === 'expect') return `Jeden Monat bis zum ${rule.dueDay}. muss eine Zahlung an ${list(rule.payees)} vom Konto gegangen sein. Fehlt sie, melde ich mich.`;
  const which = `Belege ${conditions(rule.when)}`;
  if (rule.type === 'ask') return `${which} buche ich nie selbst, sondern lege sie dir vor.`;
  return [
    `${which} bekommen die Kategorie „${rule.category}“${rule.contact ? ` und laufen unter dem Sammelkontakt „${rule.contact}“` : ''}.`,
    ...(isPrivate(rule.category) ? ['Zahlungen ohne Beleg, auf die das passt, gelten auch als privat.'] : []),
    rule.autonomous ? 'Das darf ich ohne Rückfrage buchen, wenn sonst nichts auffällt.' : 'Jeden Treffer zeige ich dir vorher.',
  ].join(' ');
}

function conditions({ suppliers, words, fromCents, toCents }: Condition): string {
  const amount = fromCents !== undefined && toCents !== undefined ? `von ${euro(fromCents)} bis ${euro(toCents)}`
    : fromCents !== undefined ? `ab ${euro(fromCents)}` : toCents !== undefined ? `bis ${euro(toCents)}` : '';
  return [suppliers && `von ${list(suppliers)}`, amount, words && `mit ${list(words)} in der Position`].filter(Boolean).join(' ');
}
