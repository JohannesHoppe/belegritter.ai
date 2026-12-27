import { german } from './day.ts';
import { euro } from './decide.ts';
import { groupIban, isPrivate, type Condition, type Rule } from './rules.ts';

const list = (names: string[]) => names.map((n) => `„${n}“`).join(', ').replace(/, ([^,]*)$/, ' oder $1');

/** Sagt in normalem Deutsch, was die Regel wirklich tut. Der Text entsteht aus der Regel selbst, nicht aus dem Modell, damit der Nutzer einen Übersetzungsfehler sieht. */
export function describeRule(rule: Rule): string {
  if (rule.type === 'expect') return `Jeden Monat bis zum ${rule.dueDay}. muss eine Zahlung an ${list(rule.payees)} vom Konto gegangen sein. Fehlt sie, melde ich mich.`;
  const which = `Belege ${conditions(rule.when)}`;
  if (rule.type === 'transfer') {
    if (rule.prepare === 'never') return `Für ${which} bereite ich nie eine Überweisung vor.`;
    return [
      `Für ${which} bereite ich immer eine Überweisung vor${rule.iban ? ` an ${groupIban(rule.iban)}` : ''}.`,
      ...(rule.purpose ? [`Als Verwendungszweck schreibe ich „${rule.purpose}“.`] : []),
      ...(/\{(Monat|Jahr)\}/.test(rule.purpose ?? '') ? ['{Monat} und {Jahr} sind die vom Belegdatum. Meinst du den Monat davor, schreib {Vormonat} und {Jahr des Vormonats}.'] : []),
      'Übermitteln musst du sie in Lexware immer selbst.',
    ].join(' ');
  }
  if (rule.type === 'ask') return `${which} buche ich nie selbst, sondern lege sie dir vor.`;
  return [
    `${which} bekommen die Kategorie „${rule.category}“${rule.contact ? ` und laufen unter dem Sammelkontakt „${rule.contact}“` : ''}.`,
    ...(isPrivate(rule.category) ? ['Zahlungen ohne Beleg, auf die das passt, gelten auch als privat.'] : []),
    rule.autonomous ? 'Das darf ich ohne Rückfrage buchen, wenn sonst nichts auffällt.' : 'Jeden Treffer zeige ich dir vorher.',
  ].join(' ');
}

function conditions({ suppliers, words, fromCents, toCents, before }: Condition): string {
  const amount = fromCents !== undefined && toCents !== undefined ? `von ${euro(fromCents)} bis ${euro(toCents)}`
    : fromCents !== undefined ? `ab ${euro(fromCents)}` : toCents !== undefined ? `bis ${euro(toCents)}` : '';
  return [suppliers && `von ${list(suppliers)}`, amount, words && `mit ${list(words)} in der Position`, before && `aus der Zeit vor dem ${german(before)}`].filter(Boolean).join(' ');
}
