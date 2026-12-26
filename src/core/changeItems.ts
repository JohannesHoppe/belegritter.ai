import { discountCents, itemCents, type Discount, type SalesItem } from './salesDraft.ts';

/** Eine Position der Vorlage. */
export interface Position extends SalesItem { taxPercent: number }
export interface Changed { /** So lang wie die Vorlage. Gestrichenes ist `undefined`. */ items: (Position | undefined)[]; /** Neue Positionen, sie kommen ans Ende. */ added: Position[]; discount?: Discount; /** Was anders ist, für den Nutzer. */ said: string[] }

/** Was am Ende dasteht, auch bei verschiedenen Steuersätzen. `net` sagt, ob die Preise ohne Steuer gelten. Gerundet wird wie in Lexware: erst der Rabatt, dann die Steuer je Satz. */
export function positionsTotal(items: Position[], net: boolean, discount: Discount = {}): number {
  const sum = items.reduce((t, i) => t + itemCents(i), 0), left = sum - discountCents(items, discount);
  if (sum <= 0 || !net) return Math.max(0, left);
  const at = (rate: number) => items.filter((i) => i.taxPercent === rate).reduce((t, i) => t + itemCents(i), 0);
  return [...new Set(items.map((i) => i.taxPercent))].reduce((t, rate) => t + Math.round((at(rate) * left * rate) / (sum * 100)), left);
}
