/** `paid`: ein Beleg wurde bar bezahlt. `in` und `out`: privates Geld kam in die Kasse oder ging heraus. `tips`: Trinkgeld ging bar an Angestellte. */
export type CashWish = 'paid' | 'in' | 'out' | 'tips';

/** Kategorien für privates Geld im Kassenbuch. */
export const privateCash = { in: 'Privateinlagen', out: 'Privatentnahmen allgemein' } as const;

/** Selbst eingezahltes Bargeld. Es kam aus der Kasse und ist keine neue Einnahme. */
export const isDeposit = ({ name, purpose, cents }: { name: string; purpose: string; cents: number }): boolean => cents > 0 && /bareinzahlung/i.test(`${name} ${purpose}`);

/**
 * Der erste Tag, an dem nach dieser Ausgabe weniger als nichts in der Kasse läge. `cents` ist, was an dem Tag da war.
 * Ein Kassenbuch darf an keinem Tag im Minus stehen, auch nicht, wenn heute wieder genug da ist.
 */
export function shortDay(entries: { date: string; cents: number }[], balance: number, { date, cents }: { date: string; cents: number }): { date: string; cents: number } | undefined {
  if (cents >= 0) return undefined;
  const at = (day: string) => balance - entries.filter((e) => e.date > day).reduce((sum, e) => sum + e.cents, 0);
  const days = [...new Set([date, ...entries.map((e) => e.date).filter((d) => d > date)])].sort();
  const short = days.find((d) => at(d) + cents < 0);
  return short === undefined ? undefined : { date: short, cents: at(short) };
}
