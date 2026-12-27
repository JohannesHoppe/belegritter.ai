import { fits, fitsPosition, weight, type Receipt } from './decide.ts';
import { containsName, plain, type Condition, type Rule } from './rules.ts';

const named = (texts: string[]) => { const all = [...new Set(texts)]; return `${all.slice(0, 4).join(', ')}${all.length > 4 ? ` und ${all.length - 4} weitere` : ''}`; };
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
  const against = others.filter((o) => o.type === 'book' && plain(o.category) !== plain(rule.category) && weight(o) === weight(rule) && overlap(o.when, rule.when));
  const { words, ...rest } = rule.when, hit: string[] = [], missed: string[] = [];
  for (const { supplier, grossCents, positions } of open) {
    if (!supplier || grossCents === undefined || !fits(rest, supplier, grossCents, '')) continue;
    for (const { text } of positions) (fitsPosition(rule.when, text) ? hit : missed).push(`„${text}“ von ${supplier}`);
  }
  // Ohne Lieferanten wäre die Liste der übrigen Posten nur lang.
  const outside = words && rule.when.suppliers ? missed : [];
  return [
    ...against.map((o) => `Widerspricht deiner Regel „${o.text}“. Gelten beide, frage ich dich jedes Mal.`),
    ...(hit.length > 0 ? [`Passt bei den offenen Belegen auf ${named(hit)}.`] : []),
    ...(outside.length > 0 ? [`Passt nicht auf ${named(outside)}.`] : []),
  ];
}
