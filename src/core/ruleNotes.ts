import { fits, fitsPosition, weight, type Receipt } from './decide.ts';
import { containsName, plain, type Condition, type Rule } from './rules.ts';

interface Item { text: string; supplier: string }
/** Der Lieferant steht einmal hinter allen seinen Posten. */
function named(items: Item[]): string {
  const all = [...new Map(items.map((i) => [JSON.stringify([i.supplier, i.text]), i])).values()];
  const groups = [...Map.groupBy(all.slice(0, 4), (i) => i.supplier)].map(([supplier, of]) => `${of.map((i) => `„${i.text}“`).join(', ')} von ${supplier}`);
  return `${groups.join(', ')}${all.length > 4 ? ` und ${all.length - 4} weitere` : ''}`;
}
type Known = Pick<Receipt, 'supplier' | 'grossCents' | 'positions'>;

const share = (a: string[] | undefined, b: string[] | undefined, same: (x: string, y: string) => boolean) => !a || !b || a.some((x) => b.some((y) => same(x, y) || same(y, x)));
/** Ob es einen Posten geben kann, auf den beide Bedingungen passen. */
const overlap = (a: Condition, b: Condition) => share(a.suppliers, b.suppliers, containsName) && share(a.words, b.words, (x, y) => fitsPosition({ words: [y] }, x))
  && (a.fromCents ?? 0) <= (b.toCents ?? Infinity) && (b.fromCents ?? 0) <= (a.toCents ?? Infinity);

/** Ob die Regel mindestens einen Posten des Belegs trifft. */
export function ruleHits({ when }: Rule & { type: 'book' }, { supplier, grossCents, positions }: Known): boolean {
  const { words: _, ...rest } = when;
  return !!supplier && grossCents !== undefined && fits(rest, supplier, grossCents, '') && positions.some((p) => fitsPosition(when, p.text));
}

/** Was dem Nutzer vor dem Speichern auffallen soll: eine andere Regel, die widerspricht, und welche Posten der offenen Belege die neue trifft und welche nicht. */
export function ruleNotes(rule: Rule, others: Rule[], open: Known[]): string[] {
  if (rule.type !== 'book') return [];
  // Eine genauere Regel geht vor. Nur gleich genaue widersprechen sich.
  // Nennt die eine nur Lieferanten und die andere nur Posten, träfe fast jedes Paar auf irgendeinen denkbaren Beleg zu. Dann zählt nur einer, den es gibt. Beim Buchen fragt er bei einem Widerspruch immer.
  const alike = ({ when }: Rule & { type: 'book' }) => !!(when.suppliers && rule.when.suppliers) || !!(when.words && rule.when.words);
  const met = (o: Rule & { type: 'book' }) => open.some((r) => r.positions.some((p) => { const one = { ...r, positions: [p] }; return ruleHits(o, one) && ruleHits(rule, one); }));
  const against = others.filter((o) => o.type === 'book' && plain(o.category) !== plain(rule.category) && weight(o) === weight(rule) && overlap(o.when, rule.when) && (alike(o) || met(o)));
  const { words, ...rest } = rule.when, hit: Item[] = [], missed: Item[] = [];
  for (const { supplier, grossCents, positions } of open) {
    if (!supplier || grossCents === undefined || !fits(rest, supplier, grossCents, '')) continue;
    for (const { text } of positions) (fitsPosition(rule.when, text) ? hit : missed).push({ text, supplier });
  }
  // Ohne Lieferanten wäre die Liste der übrigen Posten nur lang.
  const outside = words && rule.when.suppliers ? missed : [];
  return [
    ...against.map((o) => `Widerspricht deiner Regel „${o.text}“. Gelten beide, frage ich dich jedes Mal.`),
    ...(hit.length > 0 ? [`Passt bei den offenen Belegen auf ${named(hit)}.`] : []),
    ...(outside.length > 0 ? [`Passt nicht auf ${named(outside)}.`] : []),
  ];
}
