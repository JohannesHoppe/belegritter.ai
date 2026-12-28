import type { Page } from 'playwright-core';
import { isDeepStrictEqual } from 'node:util';
import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { depositCategory, depositNumber, describeTrip, tripCategory, tripCents, tripNumber, tripPaper, type Trip } from '../core/trip.ts';
import { explain } from '../core/words.ts';
import { textPdf } from '../documents/textPdf.ts';
import { recent, type Logbook, type Trigger } from '../storage/logbook.ts';
import { certainlyNot, noon, type PublicApi } from './publicApi.ts';
import { openPrivatePayment } from './payPrivately.ts';
import { lookAgain, type Assigned } from './transactions.ts';

type Reader = Pick<PublicApi, 'get'>;
type Api = Pick<PublicApi, 'get' | 'post' | 'attach'>;
interface Found { id: string; voucherStatus: string; remark?: string; files?: string[]; totalGrossAmount: number; type?: string; voucherItems?: { amount: number; taxRatePercent: number; categoryId: string }[] }
/** Wie die Fahrt in Lexware stehen wird. `begun`: Ein früherer Versuch blieb auf halbem Weg stehen, es fehlt nur der Rest. */
export interface TripPlan { trip: Trip; number: string; begun: boolean; /** Andere Fahrten am selben Tag. */ others: string[] }

/** Der Beleg mit dieser Nummer. Stornierte zählen nicht. */
export const voucherByNumber = async (api: Reader, number: string): Promise<Found | undefined> =>
  (await api.get<{ content: Found[] }>(`/vouchers?voucherNumber=${encodeURIComponent(number)}`)).content.find((v) => v.voucherStatus !== 'voided');
const complete = (v?: Found) => v?.voucherStatus === 'paid' && (v.files?.length ?? 0) > 0;

/** Gibt der Fahrt eine freie Nummer oder findet sie wieder. Liest nur. */
export async function planTrip(api: Reader, trip: Trip, today: string): Promise<TripPlan> {
  if (trip.date > today) throw new Error('Die Fahrt liegt in der Zukunft. Sag es mir bitte, wenn du gefahren bist.');
  const others: string[] = [];
  for (let n = 1; ; n++) {
    const number = tripNumber(trip.date, n), found = await voucherByNumber(api, number);
    if (!found) return { trip, number, begun: false, others };
    if (found.remark !== describeTrip(trip)) { others.push(found.remark ?? number); continue; }
    if (complete(found) && (!trip.deposit || complete(await voucherByNumber(api, depositNumber(number))))) throw new Error(`Diese Fahrt ist schon gebucht, unter der Nummer ${number}.`);
    return { trip, number, begun: true, others };
  }
}

/** Dieselbe Fahrt kann schon angelegt, aber noch nicht bezahlt sein. Deshalb steht sie als Ganzes im Logbuch und nicht jede Zahlung für sich. */
async function paid(page: Page, api: Reader, voucher: { id: string; number: string; cents: number; date: string }, waitMs: number): Promise<void> {
  await (await openPrivatePayment(page, voucher))();
  const { outcome, detail } = await lookAgain(waitMs, `Lexware führt ${voucher.number} bisher nicht als bezahlt.`, async () => ({ outcome: (await api.get<{ openAmount: number }>(`/payments/${voucher.id}`)).openAmount === 0 ? 'done' : 'failed', detail: '' }));
  if (outcome !== 'done') throw new Error(detail);
}

/**
 * Bucht eine Fahrt mit dem privaten Auto: eine Ausgabe, bei der Einnahmenüberschussrechnung dazu eine Privateinlage, beide mit dem Eigenbeleg und privat bezahlt.
 * Jeder Schritt sieht erst nach, ob er schon getan ist. Deshalb darf der Nutzer nach einer Panne denselben Plan noch einmal bestätigen.
 */
export async function bookTrip(page: Page, api: Api, logbook: Logbook, { plan, company, today, trigger, mayContinue = () => {} }: { plan: TripPlan; company: string; today: string; trigger: Trigger; mayContinue?: () => void }, waitMs = 60_000): Promise<Assigned> {
  const { trip, number } = plan, cents = tripCents(trip);
  if (!isDeepStrictEqual(await planTrip(api, trip, today), plan)) throw new Error('Nicht gebucht: In Lexware hat sich inzwischen etwas geändert. Sag es mir bitte noch einmal.');
  const earlier = logbook.trips().filter((e) => e.trip.number === number && (e.outcome ?? 'unclear') === 'unclear');
  if (!plan.begun && earlier.some((e) => recent(e, Date.now()))) throw new Error('Nicht gebucht: Beim letzten Versuch blieb offen, ob es geklappt hat. Versuch es in zehn Minuten noch einmal.');
  // Hängt der Eigenbeleg schon daran, kann beim letzten Versuch auch die private Zahlung hinausgegangen sein. Lexware zeigt sie manchmal erst nach Minuten.
  if (earlier.some((e) => recent(e, Date.now()))) for (const n of [number, ...(trip.deposit ? [depositNumber(number)] : [])]) {
    const found = await voucherByNumber(api, n);
    if (found?.files?.length && found.voucherStatus !== 'paid') throw new Error('Nicht gebucht: Beim letzten Versuch blieb offen, ob die private Zahlung ankam. Versuch es in zehn Minuten noch einmal.');
  }
  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const vouchers = [{ number, type: 'purchaseinvoice', side: 'outgo', category: tripCategory }, ...(trip.deposit ? [{ number: depositNumber(number), type: 'salesinvoice', side: 'income', category: depositCategory }] : [])].map((v) => {
    const found = categories.find((c) => c.type === v.side && c.name === v.category);
    if (!found) throw new Error(`Nicht gebucht: Die Kategorie „${v.category}“ gibt es in diesem Konto nicht.`);
    return { ...v, categoryId: found.id };
  });

  const entry = logbook.intend({ trip: { ...trip, number }, subject: `${german(trip.date)}, ${trip.km} km, ${euro(cents)}`, trigger, reason: `Von dir bestätigt. ${describeTrip(trip)}` });
  let written = plan.begun, result: Assigned;
  try {
    for (const { number, type, categoryId } of vouchers) {
      mayContinue();
      let found = await voucherByNumber(api, number);
      if (!found) {
        const { id } = await api.post<{ id: string }>('/vouchers', {
          type, voucherStatus: 'open', voucherNumber: number, voucherDate: noon(trip.date), dueDate: noon(trip.date), totalGrossAmount: cents / 100, totalTaxAmount: 0, taxType: 'gross', useCollectiveContact: true, contactName: company, remark: describeTrip(trip),
          voucherItems: [{ amount: cents / 100, taxAmount: 0, taxRatePercent: 0, categoryId }],
        });
        written = true;
        found = { id, voucherStatus: 'open', totalGrossAmount: cents / 100 };
      }
      if (Math.round(found.totalGrossAmount * 100) !== cents) throw new Error(`${number} lautet in Lexware auf einen anderen Betrag.`);
      // Beide Belege tragen denselben Eigenbeleg mit der Nummer der Ausgabe.
      if (!found.files?.length) await api.attach(found.id, textPdf(tripPaper(trip, plan.number, company, today)), `Eigenbeleg ${plan.number}.pdf`, 'application/pdf');
      if (found.voucherStatus !== 'paid') await paid(page, api, { id: found.id, number, cents, date: trip.date }, waitMs);
    }
    result = { outcome: 'done', detail: '' };
  } catch (error) {
    // Lehnt Lexware schon den ersten Beleg ab, ist nichts geschehen. Sonst steht ein Teil davon in den Büchern.
    const nothing = !written && certainlyNot(error);
    result = { outcome: nothing ? 'failed' : 'unclear', detail: explain(error) };
  }
  result = await logbook.finish(entry, result);
  if (result.outcome === 'done') for (const { id } of earlier) logbook.conclude(id, 'done', 'Beim nächsten Versuch fertig gebucht.');
  return result;
}
