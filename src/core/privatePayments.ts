import type { Assignment } from './assignPayment.ts';
import type { BankLine } from './bankFile.ts';
import { fits, fitsPosition } from './decide.ts';
import { isPrivate, type Rule } from './rules.ts';

/** So heißt Privates an einem Umsatz. Am Beleg führt Lexware dafür andere Namen. */
export const privateAccount = 'Privatentnahmen allgemein';

/** Ein Umsatz, der nach einer Regel des Nutzers ohne Beleg auskommt. `rule` ist deren Kennung. */
export interface PrivatePayment { kind: 'category'; category: string; rule: number; sure: boolean; message: string }

/** Abbuchungen ohne Beleg, die nach einer Regel des Nutzers privat sind. Passt daneben eine Regel, die etwas anderes sagt, bleibt es offen. */
export function applyPrivateRules(lines: BankLine[], assignments: Assignment[], rules: { id: number; rule: Rule }[]): (Assignment | PrivatePayment)[] {
  return assignments.map((assignment, i) => {
    const line = lines[i]!;
    // Am Umsatz stehen nur Empfänger und Verwendungszweck. Beides zusammen dient als Name, denn bei Zahlungsdiensten steht der Händler nur im Zweck.
    if (assignment.kind !== 'none' || !assignment.missing) return assignment;
    // Beim Buchen zählt das Grundwort wie auf einem Beleg: Die Wartung der Kaffeemaschine ist kein Kaffee.
    const hits = rules.flatMap(({ id, rule }) => ((rule.type === 'book' || rule.type === 'ask') && fits(rule.when, `${line.name} | ${line.purpose}`, line.cents, line.purpose) && (rule.type === 'ask' || fitsPosition(rule.when, line.purpose)) ? [{ id, rule }] : []));
    const [first] = hits;
    if (first?.rule.type !== 'book' || !hits.every(({ rule }) => rule.type === 'book' && isPrivate(rule.category))) return assignment;
    // Will auch nur eine der Regeln gefragt werden, wird gefragt.
    const asking = hits.find(({ rule }) => rule.type === 'book' && !rule.autonomous), sure = !asking;
    const { id, rule } = asking ?? first;
    return { kind: 'category', category: privateAccount, rule: id, sure, message: `Nach deiner Regel „${rule.text}“ ist das privat.${sure ? '' : ' Stimmt das?'}` };
  });
}
