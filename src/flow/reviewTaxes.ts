import { countedInMonth, isExpense, type Entry } from '../core/books.ts';
import { shiftMonth, type Period } from '../core/period.ts';
import { isTaxOffice, sameCategory, taxes, taxOf, type Tax } from '../core/withoutReceipt.ts';
import type { PublicApi } from '../lexware/publicApi.ts';

/** Ein Beleg über eine Steuer, der woanders steht, als Lexware es vorsieht. Ohne `tax` nennt der Beleg die Steuer nicht. */
export interface OddTax { entry: Entry; categories: string[]; tax?: Tax; /** Die Kategorie, wie sie am Beleg heißt. */ expected?: string }
export interface TaxReview { /** So viele Belege vom Finanzamt oder über eine Steuer hat er angesehen. */ seen: number; odd: OddTax[] }

const atReceipt = (tax: Tax): string => { const t = taxes[tax]; return 'other' in t ? t.other : t.category; };
const vat: Tax[] = ['vat', 'vatDeposit', 'vatLastYear'];
const fits = (shown: string, tax: Tax) => sameCategory(shown, taxes[tax].category);

/** Sucht gebuchte Steuern, die unter einer anderen Kategorie stehen. Eine Stadt schickt auch Rechnungen über Müll oder Miete, deshalb zählt bei ihr nur, was eine Steuer nennt. Ändert in Lexware nichts. */
export async function reviewTaxes(api: Pick<PublicApi, 'get'>, entries: Entry[], { from, to }: Period, company = false, mayContinue: () => void = () => {}): Promise<TaxReview> {
  const months: string[] = [];
  for (let m = from; m <= to; m = shiftMonth(m, 1)) months.push(m);
  const asked = months.flatMap((m) => countedInMonth(entries, m)).filter((e) => isExpense(e.type) && (isTaxOffice({ name: e.name, purpose: '' }) || taxOf({ name: '', purpose: `${e.name} ${e.number ?? ''}` })));
  if (asked.length === 0) return { seen: 0, odd: [] };
  const names = new Map((await api.get<{ id: string; name: string }[]>('/posting-categories')).map((c) => [c.id, c.name])), odd: OddTax[] = [];
  let seen = 0;
  for (const entry of asked) {
    mayContinue();
    const { remark, voucherItems } = await api.get<{ remark?: string; voucherItems: { categoryId: string }[] }>(`/vouchers/${entry.id}`);
    const tax = taxOf({ name: '', purpose: [entry.name, entry.number, remark].filter(Boolean).join(' ') }), fromState = /finanz|bundeskasse|hauptzoll/i.test(entry.name);
    if (!tax && !fromState) continue;
    seen++;
    const categories = [...new Set(voucherItems.map((i) => names.get(i.categoryId) ?? 'einer unbekannten Kategorie'))];
    // Eine GmbH zahlt keine Einkommensteuer. Was dort so heißt, kann Lohnsteuer oder ein Irrtum sein, das beurteilt er nicht.
    if (tax === 'income' && company) continue;
    const allowed = tax ? (vat.includes(tax) ? vat : [tax]) : undefined;
    const right = (c: string) => (allowed ? allowed.some((t) => fits(c, t)) || (allowed === vat && /^umsatzsteuer/i.test(c)) : /steuer/i.test(c));
    if (!categories.every(right)) odd.push({ entry, categories, ...(tax ? { tax, expected: atReceipt(tax) } : {}) });
  }
  return { seen, odd };
}
