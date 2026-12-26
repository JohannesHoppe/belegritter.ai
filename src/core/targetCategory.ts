import { containsName, isPrivate, plain } from './rules.ts';

/** Die Kategorie in Lexware, die der Nutzer mit `wanted` meint. Ein Teil des Namens reicht, wenn er eindeutig ist, etwa „Bewirtung“. */
export function targetCategory(wanted: string, names: string[]): string {
  // „privat“ meint die Entnahme, auch wenn das Wort noch in anderen Kategorien vorkommt.
  const exact = names.find((n) => plain(n) === plain(wanted)) ?? (isPrivate(wanted) ? names.find(isPrivate) : undefined);
  if (exact !== undefined) return exact;
  const near = [names.filter((n) => containsName(n, wanted)), names.filter((n) => plain(n).includes(plain(wanted)))].find((found) => found.length > 0) ?? [];
  if (near.length === 1) return near[0]!;
  throw new Error(near.length > 1 ? `Zu „${wanted}“ passen mehrere Kategorien: ${near.slice(0, 8).join(', ')}. Welche ist gemeint?` : `Die Kategorie „${wanted}“ finde ich in Lexware nicht.`);
}
