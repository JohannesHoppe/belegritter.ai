import { plain, type BookRule } from './rules.ts';

/** Dieselbe Regel mit der richtigen Kategorie. Sie fragt danach wieder vor jeder Buchung, denn einmal lag sie schon falsch. */
export function fixRule(rule: BookRule, category: string): BookRule {
  const at = plain(rule.text).indexOf(plain(rule.category));
  // Nennt der Satz die alte Kategorie nicht wörtlich, etwa „Telefon“ statt „Telekommunikation“, entsteht ein neuer.
  const same = at >= 0 && rule.text.length === plain(rule.text).length;
  const text = same ? rule.text.slice(0, at) + category + rule.text.slice(at + rule.category.length) : `${rule.name} ist ${category}.`;
  return { ...rule, text, category, autonomous: false };
}
