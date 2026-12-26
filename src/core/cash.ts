import { otherWish } from './commands.ts';

/** `paid`: ein Beleg wurde bar bezahlt. `in` und `out`: privates Geld kam in die Kasse oder ging heraus. */
export type CashWish = 'paid' | 'in' | 'out';

/** Kategorien für privates Geld im Kassenbuch. */
export const privateCash = { in: 'Privateinlagen', out: 'Privatentnahmen allgemein' } as const;

/** Was mit Bargeld geschah. Geld von der Bank in die Kasse ist eine Umbuchung und gehört nicht hierher. */
export function cashIn(text: string): CashWish | undefined {
  const has = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})`, 'iu').test(text);
  if (text.trim().endsWith('?') || otherWish.test(text) || has('bank(?!\\p{L})|konto(?!\\p{L})|abgehoben|geldautomat|automat')) return undefined;
  if (has('kasse(?!\\p{L})|barkasse|kassenbuch') && has('privat')) {
    if (has('aus (?:der|meiner|unserer) (?:bar)?kasse|entnommen|entnahme|privatentnahme')) return 'out';
    if (has('in (?:die|meine|unsere) (?:bar)?kasse|eingelegt|einlage|privateinlage')) return 'in';
  }
  // Wer bar aus der eigenen Tasche zahlt, hat privat bezahlt.
  const settled = '(?:bezahlt|gezahlt|beglichen|bekommen|erhalten|kassiert)(?!\\p{L})', paid = has(`(?:in )?bar(?:geld)?(?!\\p{L}).{0,40}${settled}|aus (?:der|meiner|unserer) (?:bar)?kasse ${settled}`);
  return paid && !has('privat|eigene\\p{L}* tasche|nicht(?!\\p{L})') ? 'paid' : undefined;
}
