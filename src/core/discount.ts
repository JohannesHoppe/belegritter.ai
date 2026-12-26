import type { Discount } from './salesDraft.ts';

export interface SaidDiscount extends Discount { /** Das Wort nach „auf“, etwa „Lampen“. Fehlt, wenn der Satz es offenlässt. */ on?: string; /** Der Rabatt gilt ausdrücklich für alles. */ whole?: true }

const word = '(?:sonder|treue|mengen|preis|gesamt)?(?:rabatt|nachlass)', value = '(\\d[\\d.]*(?:,\\d{1,2})?)\\s*(%|prozent(?!\\p{L})|€|euro?(?!\\p{L}))';
const lead = '(?:,?\\s*(?:und\\s+)?(?:abzüglich|minus|mit|dazu|darauf|davon|gib|gewähre)(?:\\s+(?:ihm|ihr|ihnen|einem|einen|noch))*)?\\s*';
const target = '(?:\\s+auf\\s+(?:(?:die|den|das|der|alle)\\s+)?(\\p{L}[\\p{L}-]*))?';
const phrase = new RegExp(`${lead}(?<!\\p{L})(?:${value}\\s*${word}|${word}\\s+(?:von\\s+|über\\s+|in höhe von\\s+)?${value})(?!\\p{L})${target}`, 'giu');
const whole = /^(?:alles|ganze|gesamte?\p{L}*|summe|betrag|preise?|rechnung|angebot)$/iu;

/**
 * Trennt den Rabatt vom übrigen Satz. Das Modell bekommt ihn nicht zu sehen, denn kleine Modelle machen daraus gern eine Position.
 * Zurück kommt der Satz ohne Rabatt oder ein Text, der sagt, was unklar ist.
 */
export function discountIn(text: string): { rest: string; discount?: SaidDiscount } | { why: string } {
  const [found, more] = [...text.matchAll(phrase)];
  if (!found) return { rest: text };
  if (more) return { why: 'Ich kann einen Rabatt eintragen, nicht mehrere.' };
  const [all, before, beforeUnit, after, afterUnit, on] = found, amount = Number((before ?? after)!.replaceAll('.', '').replace(',', '.')), unit = (beforeUnit ?? afterUnit)!;
  // „auf die Rechnung an Burg Zinne“ nennt den Beleg, den der Satz noch braucht.
  const keep = on && /^(?:rechnung|angebot)$/i.test(on) ? ` ${on}` : '';
  const rest = `${text.slice(0, found.index)}${keep} ${text.slice(found.index + all.length)}`.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/[\s,;]+$/, '').trim();
  if (/^\s*auf(?!\p{L})/iu.test(text.slice(found.index + all.length))) return { why: 'Worauf der Rabatt gilt, verstehe ich nicht. Schreib bitte „Rabatt auf alles“ oder nenn die Position.' };
  const percent = /%|prozent/i.test(unit);
  if (!(amount > 0) || (percent && amount >= 100)) return { why: 'Der Rabatt muss größer als 0 und kleiner als 100 % sein.' };
  return { rest, discount: { ...(percent ? { percent: amount } : { cents: Math.round(amount * 100) }), ...(!on ? {} : whole.test(on) ? { whole: true as const } : { on }) } };
}
