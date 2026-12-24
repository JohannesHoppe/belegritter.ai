import type { Booked } from '../core/decide.ts';
import { readEntries } from '../lexware/readBooks.ts';
import type { PublicApi } from '../lexware/publicApi.ts';

const settled = ['open', 'overdue', 'paid', 'paidoff', 'transferred', 'sepadebit'];
const collective = /^sammellieferant$/i;

/** Was in Lexware schon auf Kategorien gebucht ist, als Grundlage für Regelvorschläge. Kostet je Beleg eine Anfrage. Es zählen die letzten zwei Jahre, denn ältere Gewohnheiten sagen wenig über heute. */
export async function readBooked(api: Pick<PublicApi, 'get'>, today: string, mayContinue: () => void = () => {}): Promise<Booked[]> {
  const from = `${Number(today.slice(0, 4)) - 2}${today.slice(4)}`;
  const categories = new Map((await api.get<{ id: string; name: string }[]>('/posting-categories')).map((c) => [c.id, c.name]));
  const entries = (await readEntries(api)).filter((e) => e.type === 'purchaseinvoice' && settled.includes(e.status) && e.name && !collective.test(e.name) && (e.date ?? '') >= from);
  const result: Booked[] = [];
  for (const entry of entries) {
    mayContinue();
    const { voucherItems } = await api.get<{ voucherItems: { categoryId: string }[] }>(`/vouchers/${entry.id}`);
    result.push({
      id: entry.id, kind: 'invoice', supplier: entry.name, grossCents: entry.grossCents, ibans: [], positions: [], ...(entry.number ? { number: entry.number } : {}), ...(entry.date ? { date: entry.date } : {}),
      categories: [...new Set(voucherItems.map((i) => categories.get(i.categoryId) ?? i.categoryId))],
    });
  }
  return result;
}
