import { isTaxFree, type TaxSettings } from '../core/taxFree.ts';
import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { german } from '../core/day.ts';
import { shiftDay } from '../core/period.ts';
import { euro } from '../core/decide.ts';
import { correctionNumber, difference, partCents, smallCategory, takingsCategory, takingsItems, takingsName, takingsNumber, type Side, type Takings, type TakingsItem } from '../core/takings.ts';
import { explain } from '../core/words.ts';
import { recent, type Logbook, type Trigger } from '../storage/logbook.ts';
import { certainlyNot, LexwareError, noon, type PublicApi } from './publicApi.ts';
import type { Assigned } from './transactions.ts';
import { voucherByNumber } from './trip.ts';

type Reader = Pick<PublicApi, 'get'>;
/** Ein Beleg des Plans. `id` steht da, wenn es ihn in Lexware schon gibt. Ein Korrekturbeleg, der etwas abzieht, hat einen negativen Betrag, seine Positionen sind positiv. */
export interface TakingsVoucher { side: Side; number: string; name: string; cents: number; items: TakingsItem[]; id?: string; paid?: true; /** Er ist noch offen und wird auf den neuen Betrag geändert. */ was?: { cents: number }; correction?: true }
export interface TakingsPlan {
  takings: Takings; vouchers: TakingsVoucher[];
  /** Belege desselben Tages, zu denen der Nutzer nichts gesagt hat. Sie bleiben, wie sie sind. */ kept?: { side: Side; cents: number }[];
  /** Der Tag stand mit dieser Summe schon im Kassenbuch. */ cashBefore?: number;
}

/** Die Auszahlung des Kartenanbieters kommt meist nach Tagen. Bis dahin ist der Beleg nicht überfällig. */
const cardDays = 14;

/** Je Position Steuersatz und Betrag, ohne die Reihenfolge. */
const split = (items: { taxPercent: number; cents: number }[]) => items.map((i) => `${i.taxPercent} ${i.cents}`).sort().join();
const isOpen = (v: { voucherStatus: string }) => ['open', 'overdue'].includes(v.voucherStatus);

/** Sieht nach, was von diesem Tag schon gebucht ist. Liest nur. */
export async function planTakings(api: Reader, takings: Takings, today: string): Promise<TakingsPlan> {
  const { date, cash, card, provider } = takings;
  if (date > today) throw new Error('Der Tag liegt in der Zukunft. Sag es mir bitte noch einmal, wenn du die Kasse abgerechnet hast.');
  const profile = await api.get<TaxSettings>('/profile'), taxFree = isTaxFree(profile);
  if (taxFree && [cash, card].some((p) => p.at7 + p.at19 > 0)) throw new Error('In Lexware ist eingestellt, dass du keine Umsatzsteuer ausweist. Nenn mir die Einnahmen bitte ohne Steuersatz.');
  if (!taxFree && cash.untaxed + card.untaxed > 0) throw new Error('Wie viel davon hat 7 % und wie viel 19 % Umsatzsteuer? Das steht auf deinem Kassenbericht.');
  const vouchers: TakingsVoucher[] = [], kept: { side: Side; cents: number }[] = [];
  let cashBefore: number | undefined;
  for (const [side, part, name] of [['cash', cash, 'Tageseinnahmen bar'], ['card', card, provider]] as const) {
    const cents = partCents(part), number = takingsNumber(date, side), items = takingsItems(part, profile.smallBusiness ? smallCategory : takingsCategory);
    const found = await voucherByNumber(api, number), extra: NonNullable<typeof found>[] = [];
    if (found && side === 'cash') for (let n = 1, next; (next = await voucherByNumber(api, correctionNumber(date, n))); n++) extra.push(next);
    const signed = (v: NonNullable<typeof found>) => Math.round(v.totalGrossAmount * 100) * (v.type === 'salescreditnote' ? -1 : 1), before = found && [found, ...extra].reduce((sum, v) => sum + signed(v), 0);
    if (cents === 0) {
      if (before !== undefined) kept.push({ side, cents: before });
      continue;
    }
    if (!name) throw new Error('Wer zahlt dir die Kartenzahlungen aus? Nenn mir bitte den Anbieter, so wie er auf deinem Kontoauszug steht.');
    if (!found || before === undefined) { vouchers.push({ side, number, name, cents, items }); continue; }
    const rows: { categoryId: string; taxPercent: number; cents: number }[] = [];
    for (const v of [found, ...extra]) for (const i of v.voucherItems ?? (await api.get<{ voucherItems: NonNullable<typeof v.voucherItems> }>(`/vouchers/${v.id}`)).voucherItems) rows.push({ categoryId: i.categoryId, taxPercent: i.taxRatePercent, cents: Math.round(i.amount * 100) * Math.sign(signed(v)) });
    if (side === 'card' && isOpen(found)) {
      const differs = split(rows) !== split(items);
      vouchers.push({ side, number, name, cents, items, id: found.id, ...(differs ? { was: { cents: before } } : {}) });
      continue;
    }
    if (side === 'card') {
      if (before !== cents) throw new Error(`Die Kartenzahlungen vom ${german(date)} stehen mit ${euro(before)} in Lexware und sind schon einer Auszahlung zugeordnet. Berichtige sie bitte in Lexware, mit dem Stift am Beleg ${number}.`);
      if (split(rows) !== split(items)) throw new Error(`Die Kartenzahlungen vom ${german(date)} sind mit ${rows.map((r) => `${euro(r.cents)} zu ${r.taxPercent} %`).join(' und ')} Umsatzsteuer gebucht und schon einer Auszahlung zugeordnet. Berichtige sie bitte in Lexware, mit dem Stift am Beleg ${number}.`);
      vouchers.push({ side, number, name, cents, items, id: found.id, paid: true });
      continue;
    }
    // Einen Beleg, der einmal bezahlt war, lässt Lexware nicht mehr ändern, auch nicht, wenn die Zahlung storniert ist. Beim Bargeld bleibt er deshalb immer, wie er ist.
    vouchers.push({ side, number, name, cents: signed(found), items: before === cents && extra.length === 0 ? items : [], id: found.id, ...(isOpen(found) ? {} : { paid: true as const }) });
    for (const [i, v] of extra.entries()) if (isOpen(v)) vouchers.push({ side, number: correctionNumber(date, i + 1), name, cents: signed(v), items: [], id: v.id, correction: true });
    const categories = await api.get<{ id: string; name: string }[]>('/posting-categories'), { more, less } = difference(rows.map(({ categoryId, ...r }) => ({ ...r, category: categories.find((c) => c.id === categoryId)?.name ?? '' })), items);
    for (const [part, sign] of [[more, 1], [less, -1]] as const) if (part.length > 0) vouchers.push({ side, number: correctionNumber(date, extra.length + vouchers.filter((v) => v.correction && !v.id).length + 1), name, cents: sign * part.reduce((sum, i) => sum + i.cents, 0), items: part, correction: true });
    if (more.length + less.length > 0) cashBefore = before;
  }
  if (vouchers.length === 0) throw new Error('Wie viel hast du eingenommen? Nenn mir bitte die Beträge vom Kassenbericht, bar und mit Karte getrennt.');
  if (vouchers.every((v) => v.id && !v.was && (v.side === 'card' || v.paid))) throw new Error(`Die Tageseinnahmen vom ${german(date)} sind schon gebucht.`);
  return { takings, vouchers, ...(kept.length > 0 ? { kept } : {}), ...(cashBefore === undefined ? {} : { cashBefore }) };
}

/** Lexware hat die Änderung abgelehnt, und der Beleg steht nachweislich da wie vorher. */
class Unchanged extends Error {}

/** Ändert Betrag und Aufteilung eines offenen Einnahmenbelegs. */
async function correct(api: Pick<PublicApi, 'get' | 'put'>, id: string, { cents, next }: { cents: number; next: Record<string, unknown> & { totalGrossAmount: number } }, settleMs: number): Promise<void> {
  type Stored = Record<string, unknown> & { totalGrossAmount: number };
  const { id: _, organizationId: __, createdDate: ___, updatedDate: ____, ...now } = await api.get<Stored>(`/vouchers/${id}`);
  if (Math.round(now.totalGrossAmount * 100) !== cents) throw new Unchanged('Der Beleg wurde in Lexware inzwischen geändert.');
  // `version` geht unverändert mit: So lehnt Lexware eine veraltete Änderung ab.
  try { await api.put(`/vouchers/${id}`, { ...now, ...next }); } catch (error) {
    if (!(error instanceof LexwareError && error.status === 500)) throw error;
    // Festgeschriebene Belege lehnt Lexware mit einem nackten 500 ab.
    await sleep(settleMs);
    if ((await api.get<Stored & { version?: number }>(`/vouchers/${id}`)).version !== now['version']) throw error;
    throw new Unchanged('Lexware nimmt die Änderung nicht an. So antwortet es bei festgeschriebenen Belegen und bei solchen, die schon einmal bezahlt waren. Berichtigen geht dann nur in Lexware selbst, mit dem Stift am Beleg.');
  }
  if (Math.round((await api.get<Stored>(`/vouchers/${id}`)).totalGrossAmount * 100) !== Math.round(next.totalGrossAmount * 100)) throw new Error('In Lexware steht noch der alte Betrag.');
}

/** Legt die Belege des Plans an, soweit sie fehlen, berichtigt die mit falschem Betrag und gibt sie mit ihrer Kennung zurück. Ins Kassenbuch kommt der bare erst danach. */
export async function createTakings(api: Pick<PublicApi, 'get' | 'post' | 'put'>, logbook: Logbook, { plan, today, trigger, settleMs = 3000 }: { plan: TakingsPlan; today: string; trigger: Trigger; settleMs?: number }): Promise<Assigned & { vouchers: TakingsVoucher[] }> {
  const { takings: { date, note, pooled, provider } } = plan, about = note ? `: ${note}` : '', remark = (v: TakingsVoucher) => `${v.correction ? 'Korrektur der ' : ''}${pooled ? `Einnahmen aus der Abrechnung von ${provider}` : `Tageseinnahmen ${v.side === 'card' ? 'mit Karte' : 'bar'}`}${about}`.slice(0, 255), fresh = await planTakings(api, plan.takings, today);
  if (!isDeepStrictEqual(fresh, plan)) throw new Error('Nicht gebucht: In Lexware hat sich inzwischen etwas geändert. Sag es mir bitte noch einmal.');
  if (plan.vouchers.every((v) => v.id && !v.was)) return { outcome: 'done', detail: '', vouchers: plan.vouchers };
  const earlier = logbook.takings().filter((e) => e.takings.date === date && (e.outcome ?? 'unclear') === 'unclear');
  if (earlier.some((e) => recent(e, Date.now()))) throw new Error('Nicht gebucht: Beim letzten Versuch blieb offen, ob es geklappt hat. Versuch es in zehn Minuten noch einmal.');
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const idOf = (name: string) => {
    const found = categories.find((c) => c.type === 'income' && c.name === name);
    if (!found) throw new Error(`Nicht gebucht: Die Kategorie „${name}“ gibt es in diesem Konto nicht.`);
    return found.id;
  };
  const missing = plan.vouchers.filter((v) => !v.id || v.was).map((v) => ({ ...v, body: v.items.map((i) => ({ amount: i.cents / 100, taxAmount: i.taxCents / 100, taxRatePercent: i.taxPercent, categoryId: idOf(i.category) })) }));

  const entry = logbook.intend({ takings: { date, vouchers: missing.map(({ number, cents, was }) => ({ number, cents, ...(was ? { wasCents: was.cents } : {}) })) }, subject: `${takingsName(plan.takings)}, ${euro(missing.reduce((sum, v) => sum + v.cents, 0))}${about}`, trigger, reason: 'Du hast die Beträge genannt und zugestimmt.' });
  const made = new Map<string, string>();
  let result: Assigned;
  try {
    for (const v of missing) {
      const { number, name, side, cents, items, body, id: old, was } = v;
      if (old && was) {
        await correct(api, old, { cents: was.cents, next: { totalGrossAmount: cents / 100, totalTaxAmount: items.reduce((sum, i) => sum + i.taxCents, 0) / 100, voucherItems: body, ...(note ? { remark: remark(v) } : {}) } }, settleMs);
        made.set(number, old);
        continue;
      }
      const { id } = await api.post<{ id: string }>('/vouchers', {
        type: cents < 0 ? 'salescreditnote' : 'salesinvoice', voucherStatus: 'open', voucherNumber: number, voucherDate: noon(date), dueDate: noon(side === 'card' ? shiftDay(date, cardDays) : date), totalGrossAmount: Math.abs(cents) / 100, totalTaxAmount: items.reduce((sum, i) => sum + i.taxCents, 0) / 100,
        taxType: 'gross', useCollectiveContact: true, contactName: name, remark: remark(v), voucherItems: body,
      });
      made.set(number, id);
      const { totalGrossAmount } = await api.get<{ totalGrossAmount: number }>(`/vouchers/${id}`);
      if (Math.round(totalGrossAmount * 100) !== Math.abs(cents)) throw new Error(`${number} lautet in Lexware auf einen anderen Betrag.`);
    }
    result = { outcome: 'done', detail: '' };
  } catch (error) {
    result = { outcome: made.size === 0 && (error instanceof Unchanged || certainlyNot(error)) ? 'failed' : 'unclear', detail: explain(error) };
  }
  result = await logbook.finish(entry, result);
  if (result.outcome === 'done') for (const { id } of earlier) logbook.conclude(id, 'done', 'Beim nächsten Versuch fertig gebucht.');
  return { ...result, vouchers: plan.vouchers.map(({ was: _was, ...v }) => (made.has(v.number) ? { ...v, id: made.get(v.number)! } : v)) };
}
