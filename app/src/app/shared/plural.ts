/** Zählt aus: `plural(1, 'Beleg', 'Belege')` ergibt „1 Beleg“, mit 0 oder 4 steht die Mehrzahl. */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
