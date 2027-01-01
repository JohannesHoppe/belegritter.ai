import { euro, fits, type Booked } from './decide.ts';
import { mealCategory } from './mealAllowance.ts';
import { tripCategory } from './trip.ts';
import { plain, type BookRule, type Rule } from './rules.ts';

/** Ein Muster aus dem Bestand, das der Nutzer als Regel annehmen kann. */
export interface Suggestion {
  rule: BookRule;
  /** Belege, die das Muster stützen. */
  evidence: string[];
  /** Belege desselben Lieferanten, die anders gebucht sind: entweder Ausnahmen oder alte Fehler. */
  deviating: string[];
}

export const minEvidence = 3;
const minShare = 0.8;

/** Ans Finanzamt gehen mehrere Steuern unter demselben Namen, und ihre Kategorien stehen fest (`taxes`). Alte Fehler würden sonst zur Regel. */
const taxOffice = /(?<!\p{L})(?:finanzamt|finanzkasse)(?!\p{L})/iu;

/** Sucht im Bestand Lieferanten, die immer gleich gebucht wurden. Vorschläge buchen nie selbstständig, das entscheidet der Nutzer. */
export function suggestRules(booked: Booked[], rules: Rule[]): Suggestion[] {
  const bookRules = rules.filter((r): r is BookRule => r.type === 'book');
  const covered = (b: Booked) => bookRules.some((r) => {
    // Wörter prüft der Bestand nicht immer, weil Positionen fehlen können.
    const { words: _, ...when } = r.when;
    return b.categories.length > 0 && b.categories.some((c) => plain(c) === plain(r.category)) && fits(when, b.supplier!, b.grossCents!, '');
  });

  const groups = new Map<string, Booked[]>(), known = new Set<string>();
  for (const b of booked) {
    // Eigenbelege über Fahrten und Verpflegung schreibt Belegritter selbst, dafür braucht es keine Regel.
    if (b.categories.includes(tripCategory) || b.categories.includes(mealCategory)) continue;
    if (b.supplier && taxOffice.test(b.supplier)) continue;
    if (!b.supplier || b.kind !== 'invoice' || b.grossCents === undefined || b.categories.length === 0) continue;
    if (covered(b)) known.add(b.id);
    const key = plain(b.supplier);
    groups.set(key, [...(groups.get(key) ?? []), b]);
  }

  return [...groups.values()]
    .flatMap((group) => bySupplier(group))
    // Gezählt wird über alle Belege. Was eine Regel schon abdeckt, braucht danach keinen Vorschlag.
    .filter(({ evidence }) => evidence.some((id) => !known.has(id)))
    .sort((a, b) => b.evidence.length - a.evidence.length || a.rule.name.localeCompare(b.rule.name, 'de'));
}

function bySupplier(group: Booked[]): Suggestion[] {
  const supplier = group[0]!.supplier!;
  const byCategory = new Map<string, Booked[]>();
  for (const b of group) {
    const key = b.categories.map(plain).sort().join('|');
    byCategory.set(key, [...(byCategory.get(key) ?? []), b]);
  }
  const ranked = [...byCategory.values()].sort((a, b) => b.length - a.length);
  const main = ranked[0]!;
  const ids = (list: Booked[]) => list.map((b) => b.id);

  // Zwei Kategorien, sauber nach Betrag getrennt: kleine Rechnung Buchführung, große Jahresabschluss.
  if (ranked.length === 2 && main.length >= minEvidence && ranked[1]!.length >= 2 && ranked.every((l) => l[0]!.categories.length === 1)) {
    const amounts = (list: Booked[]) => list.map((b) => b.grossCents!);
    const [small, large] = [...ranked].sort((a, b) => Math.min(...amounts(a)) - Math.min(...amounts(b))) as [Booked[], Booked[]];
    const toCents = Math.max(...amounts(small));
    const fromCents = Math.min(...amounts(large));
    if (toCents < fromCents) {
      // Beträge dazwischen bleiben ohne Regel, also eine Rückfrage.
      return [
        { rule: rule(supplier, small[0]!.categories[0]!, { toCents }), evidence: ids(small), deviating: [] },
        { rule: rule(supplier, large[0]!.categories[0]!, { fromCents }), evidence: ids(large), deviating: [] },
      ];
    }
  }

  if (main[0]!.categories.length !== 1 || main.length < minEvidence || main.length / group.length < minShare) return [];
  return [{ rule: rule(supplier, main[0]!.categories[0]!, {}), evidence: ids(main), deviating: ids(group.filter((b) => !main.includes(b))) }];
}

function rule(supplier: string, category: string, amount: { fromCents?: number; toCents?: number }): BookRule {
  const limit = amount.fromCents !== undefined ? ` ab ${euro(amount.fromCents)}` : amount.toCents !== undefined ? ` bis ${euro(amount.toCents)}` : '';
  return {
    type: 'book', name: `${supplier}${limit}`, text: `Rechnungen von ${supplier}${limit} sind immer ${category}.`,
    when: { suppliers: [supplier], ...amount }, category, autonomous: false,
  };
}
