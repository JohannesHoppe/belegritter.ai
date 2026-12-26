/** `paid`: ein Beleg wurde bar bezahlt. `in` und `out`: privates Geld kam in die Kasse oder ging heraus. */
export type CashWish = 'paid' | 'in' | 'out';

/** Kategorien für privates Geld im Kassenbuch. */
export const privateCash = { in: 'Privateinlagen', out: 'Privatentnahmen allgemein' } as const;
