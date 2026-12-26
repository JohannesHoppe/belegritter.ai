import { placeholderNames, validIban } from './rules.ts';

/** Was ein Satz über Überweisungen sagt. */
export interface TransferWish { prepare: 'always' | 'never'; purpose?: string; iban?: string }

const named = /(?<!\p{L})(?:(?:zahlung|überweisung)\p{L}* (?:\p{L}+ ){0,3}vor(?:bereiten|zubereiten|bereitest|bereitet)|bereite?s?t? (?:[^\s,;]+ ){0,8}(?:zahlung|überweisung)\p{L}* vor|(?:verwendungs|überweisungs)zweck)(?!\p{L})/iu;
/** „Bis zum 10. überweisen“ ist eine Frist, „immer überweisen“ eine Überweisung. */
const habit = /(?<!\p{L})(?:immer|nie|niemals|nicht|keine?n?)(?!\p{L}).*überweis|überweis.*(?<!\p{L})(?:immer|nie|niemals|nicht)(?!\p{L})/isu, deadline = /(?<!\p{L})(?:bis|spätestens)(?!\p{L}).{0,12}\d/iu;
const never = /(?<!\p{L})(?:nie|niemals|nicht|keine?n?)(?!\p{L})/iu;

/** Ob es um Überweisungen geht und um welche Art von Regel. Das entscheidet der Code, denn ein kleines Modell verwechselt „immer“ und „niemals“. */
export function transferWish(text: string): TransferWish | undefined {
  if (!named.test(text) && !(habit.test(text) && !deadline.test(text))) return undefined;
  const { purpose, rest } = purposeIn(text);
  const iban = [...rest.matchAll(/(?<![A-Z\d])[A-Z]{2}\d{2}(?: ?[A-Z\d]{4}){2,7}(?: ?[A-Z\d]{1,3})?(?![A-Z\d])/gi)].map((m) => m[0].replace(/ /g, '').toUpperCase()).find(validIban);
  if (never.test(rest)) return { prepare: 'never' };
  return { prepare: 'always', ...(purpose ? { purpose } : {}), ...(iban ? { iban } : {}) };
}

/** Der Verwendungszweck steht in Anführungszeichen oder nach einem Doppelpunkt am Ende des Satzes. */
function purposeIn(text: string): { purpose?: string; rest: string } {
  const at = text.search(/(?:verwendungs|überweisungs)?zweck/iu);
  if (at < 0) return { rest: text };
  const tail = text.slice(at);
  const found = /["„“”‚'»«]([^"“”„‘'»«]{3,})["“”‘'»«]/u.exec(tail) ?? /:\s*(\S.{2,})$/su.exec(tail);
  return found ? { purpose: withPlaceholders(found[1]!.trim()), rest: text.replace(found[0], ' ') } : { rest: text };
}

/** Der Satz ohne den Verwendungszweck. Nur was hier steht, sagt, um welche Belege es geht. */
export const besidesPurpose = (text: string): string => purposeIn(text).rest;

/** Die Steuerart im Satz, etwa „Umsatzsteuer“ aus „Umsatzsteuervorauszahlung“. Ohne sie gälte eine Regel für jedes Schreiben des Finanzamts. */
export const taxNamed = (text: string): string | undefined => /(?<!\p{L})(\p{L}{3,}steuer)(?!nummer|berat)/iu.exec(besidesPurpose(text))?.[1];

/** „Monat Jahr“ ohne Klammern meint dasselbe wie „{Monat} {Jahr}“. Längere Namen zuerst, denn „Jahr des Vormonats“ enthält „Jahr“. */
function withPlaceholders(purpose: string): string {
  const names = [...placeholderNames].sort((a, b) => b.length - a.length);
  return purpose.replace(new RegExp(`\\{?(?<!\\p{L})(${names.join('|')})(?!\\p{L})\\}?`, 'giu'), (_, name: string) => `{${names.find((n) => n.toLowerCase() === name.toLowerCase())!}}`);
}

export const isTaxNumber = (text: string): boolean => /^\d[\d/ ]*\d$/.test(text) && /^\d{10,13}$/.test(text.replace(/\D/g, ''));
/** Die eigene Steuernummer, wenn der Nutzer sie nennt: „Meine Steuernummer ist 12/345/67890“. */
export function ownTaxNumber(text: string): string | undefined {
  const m = /(?<!\p{L})(?:meine|unsere) (?:steuernummer|st\.? ?-?nr\.?)(?!\p{L})[^\d]{0,20}(\d[\d/ ]{8,16}\d)/iu.exec(text);
  return m && isTaxNumber(m[1]!.trim()) ? m[1]!.trim() : undefined;
}
