import { containsName, plain } from './rules.ts';

/** Die Kategorie, die der Nutzer statt `current` haben will. Zuerst zählt, was wörtlich im Satz steht, dann ein Teil des Namens, wie „Bewirtung“. `undefined`: Er nennt keine. */
export function targetCategory(text: string, names: string[], current: string, said?: string): string | undefined {
  const written = names.filter((n) => containsName(text, n)), others = written.filter((n) => n !== current);
  // „Miete/Pacht“ enthält „Miete“: Gemeint ist der längere Name.
  const full = others.filter((n) => !others.some((o) => o !== n && containsName(o, n)));
  if (full.length === 1) return full[0]!;
  if (full.length > 1) throw new Error(`In deinem Satz stehen mehrere Kategorien: ${full.join(', ')}. Nenn mir bitte nur die richtige.`);
  const after = /(?<!\p{L})(?:auf|als|unter|zu)\s+([\p{L}\d-]{4,})(?!.*(?<!\p{L})(?:auf|als|unter|zu)\s+\p{L})/iu.exec(text)?.[1];
  for (const word of [after, said]) {
    if (!word) continue;
    const near = names.filter((n) => plain(n).includes(plain(word)));
    if (near.length === 1) return near[0]!;
    if (near.length > 1) throw new Error(`Zu „${word}“ passen mehrere Kategorien: ${near.slice(0, 8).join(', ')}. Sag es mir bitte noch einmal mit dem ganzen Namen.`);
  }
  if (written.includes(current)) return current;
  if (said) throw new Error(`Die Kategorie „${said}“ finde ich in Lexware nicht.`);
  return undefined;
}
