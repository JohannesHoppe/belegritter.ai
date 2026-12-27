import { isDeepStrictEqual } from 'node:util';
import type { Page } from 'playwright-core';
import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { NeverPressed } from '../core/neverPress.ts';
import type { SeriesWish } from '../core/series.ts';
import type { Interval } from '../core/standing.ts';
import { explain } from '../core/words.ts';
import { recent, type Logbook, type Trigger } from '../storage/logbook.ts';
import { expectSum } from './downPayment.ts';
import { itemLines, type LineItem } from './salesItems.ts';
import type { PublicApi } from './publicApi.ts';
import { lookAgain, openLexware, unknown, type Assigned } from './transactions.ts';

type Api = Pick<PublicApi, 'get'>;
/** So nennen die Auswahl in der Oberfläche und die Public API denselben Rhythmus. */
const names: Record<Interval, { shown: string; code: string }> = {
  '7 Tage': { shown: 'wöchentlich', code: 'WEEKLY' }, '14 Tage': { shown: '2-wöchentlich', code: 'BIWEEKLY' }, monatlich: { shown: 'monatlich', code: 'MONTHLY' },
  'vierteljährlich': { shown: 'vierteljährlich', code: 'QUARTERLY' }, 'halbjährlich': { shown: 'halbjährlich', code: 'BIANNUALLY' }, 'jährlich': { shown: 'jährlich', code: 'ANNUALLY' },
};
export const rhythm = (interval: Interval): string => names[interval].shown.replace('2-wöchentlich', 'alle zwei Wochen');

export interface SeriesPlan extends SeriesWish { invoiceId: string; number: string; contactId: string; customer: string; grossCents: number; lines: string[]; /** Was als Leistungsdatum auf jeder Rechnung steht: der Tag, ein Zeitraum ab diesem Tag oder nichts. */ service?: 'day' | 'period' }
interface Invoice { voucherStatus: string; voucherNumber: string; address: { contactId?: string; name: string }; lineItems: LineItem[]; closingInvoice?: boolean; shippingConditions?: { shippingType?: string }; totalPrice: { currency: string; totalGrossAmount: number } }
interface Template { id: string; address: { contactId?: string; name?: string }; totalPrice: { totalGrossAmount: number }; recurringTemplateSettings: { finalize: boolean; executionInterval: string; nextExecutionDate?: string; endDate?: string | null; executionStatus: string } }
const cents = (amount: number) => Math.round(amount * 100);

async function templates(api: Api): Promise<Template[]> {
  const all: Template[] = [];
  for (let page = 0; ; page++) {
    const { content, last } = await api.get<{ content: Template[]; last: boolean }>(`/recurring-templates?size=100&page=${page}`);
    all.push(...content);
    if (last) return all;
  }
}

/** Sieht nach, ob aus der Rechnung eine Serie werden kann. Liest nur. */
export async function planSeries(api: Api, invoiceId: string, wish: SeriesWish): Promise<SeriesPlan> {
  const { voucherStatus, voucherNumber: number, address, lineItems, closingInvoice, shippingConditions, totalPrice } = await api.get<Invoice>(`/invoices/${encodeURIComponent(invoiceId)}`);
  const refuse = (why: string): never => { throw new Error(`Aus der Rechnung ${number} mache ich keine Serie: ${why}`); };
  if (voucherStatus === 'draft' || voucherStatus === 'voided') refuse(voucherStatus === 'draft' ? 'Sie ist noch ein Entwurf.' : 'Sie ist storniert.');
  if (totalPrice.currency !== 'EUR') refuse('Sie lautet nicht auf Euro.');
  if (closingInvoice) refuse('Sie ist eine Schlussrechnung.');
  const contactId = address.contactId ?? refuse('Der Kunde ist nicht als Kontakt gespeichert.'), grossCents = cents(totalPrice.totalGrossAmount);
  if ((await templates(api)).some((t) => t.recurringTemplateSettings.executionStatus === 'ACTIVE' && t.address.contactId === contactId && cents(t.totalPrice.totalGrossAmount) === grossCents)) refuse(`Für ${address.name} läuft schon eine Serie über ${euro(grossCents)}. Du findest sie in Lexware bei den Belegen unter „Serienvorlagen“.`);
  const type = shippingConditions?.shippingType ?? 'none';
  return { ...wish, invoiceId, number, contactId, customer: address.name, grossCents, lines: itemLines(lineItems), ...(type === 'none' ? {} : { service: type.endsWith('period') ? 'period' as const : 'day' as const }) };
}

/** `missing`: Lexware fehlen Angaben für eine E-Rechnung. Ob es auch ohne geht, entscheidet der Nutzer. */
export type Created = Assigned & { missing?: string[] };

/** Legt die Serienvorlage an. Lexware macht daraus an jedem Termin einen Entwurf. Abschließen und verschicken von allein stellt Belegritter immer ab. */
export async function createSeries(page: Page, api: Api, logbook: Logbook, plan: SeriesPlan, { today, trigger, withoutEInvoice = false, waitMs = 60_000, now = Date.now() }: { today: string; trigger: Trigger; withoutEInvoice?: boolean; waitMs?: number; now?: number }): Promise<Created> {
  const { invoiceId, contactId, customer, grossCents, interval, first, last } = plan;
  if (first <= today) throw new Error(`Der erste Termin am ${german(first)} liegt nicht mehr in der Zukunft. Sag es mir bitte noch einmal.`);
  if (logbook.unresolvedSales().some((e) => e.salesKind === 'series' && e.contactId === contactId && recent(e, now))) throw new Error('Genau das habe ich eben schon versucht, und es blieb offen, ob es geklappt hat. Sieh bitte zuerst in Lexware bei den Serienvorlagen nach.');
  if (!isDeepStrictEqual(await planSeries(api, invoiceId, { interval, first, ...(last ? { last } : {}) }), plan)) throw new Error('Seit meiner Frage hat sich in Lexware etwas geändert. Frag mich bitte noch einmal.');
  const before = new Set((await templates(api)).map((t) => t.id));

  await page.goto('about:blank');
  await openLexware(page, `/voucher/#/?precedingSalesVoucherId=${encodeURIComponent(invoiceId)}&voucherType=RecurringTemplate`);
  const save = page.getByRole('button', { name: /^vorlage speichern$/i });
  await save.waitFor({ timeout: 30_000 }).catch(() => unknown('Knopf „Vorlage speichern“'));
  await expectSum(page, 'Gesamtbetrag', grossCents, waitMs);
  const [start, end] = [0, 1].map((i) => page.getByPlaceholder('tt.mm.jjjj').nth(i));
  for (const [field, day] of [[start!, first], ...(last ? [[end!, last] as const] : [])] as const) {
    await field.fill(german(day), { timeout: 10_000 });
    await field.press('Tab');
  }
  const { shown, code } = names[interval], box = page.locator('lx-select-box').filter({ has: page.getByPlaceholder('Wiederholungsintervall wählen') });
  if ((await box.innerText()).trim() !== shown) {
    await box.locator('.lx-select-toggle-button').click({ timeout: 10_000 });
    // „jährlich“ steckt auch in „halbjährlich“, deshalb zählt nur das ganze Wort.
    await page.getByText(shown, { exact: true }).filter({ visible: true }).last().click({ timeout: 10_000 });
  }
  const asDraft = page.locator('input[name=autoFinalize][value=false]');
  await asDraft.check({ timeout: 10_000, force: true });
  // Alles noch einmal lesen, denn das Formular setzt manches neu, wenn sich ein anderes Feld ändert.
  if (await start!.inputValue() !== german(first)) unknown('Datum der ersten Ausführung');
  if (last && await end!.inputValue() !== german(last)) unknown('Ende der Serie');
  if ((await box.innerText()).trim() !== shown) unknown('Rechnungs-Intervall');
  if (!await asDraft.isChecked()) unknown('„Als Entwurf anlegen“');

  const entry = logbook.intend({ salesKind: 'series', contactId, grossCents, basedOn: invoiceId, subject: `${customer}, ${rhythm(interval)} ${euro(grossCents)}`, trigger, reason: `Ab ${german(first)}${last ? ` bis ${german(last)}` : ''}, nach der Rechnung ${plan.number}.` });
  let result: Created;
  try {
    await save.click({ timeout: 10_000 });
    const without = page.getByRole('button', { name: /^ohne e-rechnung speichern$/i }), left = page.waitForURL(/RecurringTemplate\/[0-9a-f-]{36}/, { timeout: 20_000 }).catch(() => {});
    await Promise.race([left, without.waitFor({ timeout: 20_000 }).catch(() => {})]);
    if (await without.isVisible() && !withoutEInvoice) {
      const points = /Noch \d+ Punkte? offen\s+(.*?)\s+Mehr erfahren/is.exec(await page.locator('body').innerText())?.[1]?.split('\n').map((l) => l.trim()).filter(Boolean) ?? [];
      result = { outcome: 'failed', detail: 'Lexware fehlen Angaben für die E-Rechnung.', missing: points };
    } else {
      if (await without.isVisible()) await without.click({ timeout: 10_000 });
      result = await lookAgain(waitMs, 'In Lexware ist die Vorlage bisher nicht zu sehen. Sieh bitte dort bei den Serienvorlagen nach, bevor du es noch einmal versuchst.', async () => {
        const made = (await templates(api)).find((t) => !before.has(t.id) && t.address.contactId === contactId);
        if (!made) return { outcome: 'failed', detail: '' };
        const { finalize, executionInterval, nextExecutionDate, endDate } = made.recurringTemplateSettings;
        if (finalize) return { outcome: 'unclear', detail: 'Achtung: Die Vorlage würde Rechnungen von allein verschicken. Stell das bitte gleich in Lexware bei den Serienvorlagen ab.' };
        return executionInterval === code && nextExecutionDate === first && (endDate ?? undefined) === last && cents(made.totalPrice.totalGrossAmount) === grossCents ? { outcome: 'done', detail: '' } : { outcome: 'unclear', detail: 'Die Vorlage sieht in Lexware anders aus als geplant. Sieh sie dir dort bitte an.' };
      });
    }
  } catch (error) { result = { outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) }; }
  return logbook.finish(entry, result);
}

/** Eine Serie, die es in Lexware gibt. Ohne `next` ist sie angehalten. */
export interface RunningSeries { id: string; customer: string; grossCents: number; rhythm: string; next?: string; last?: string; /** Die Rechnungen gehen von allein hinaus. So etwas stellt nur der Nutzer selbst ein. */ sends: boolean }

export async function readSeries(api: Api): Promise<RunningSeries[]> {
  return (await templates(api)).map(({ id, address, totalPrice, recurringTemplateSettings: { executionInterval, nextExecutionDate: next, endDate: last, finalize: sends } }) => {
    const interval = (Object.keys(names) as Interval[]).find((i) => names[i].code === executionInterval);
    return { id, customer: address.name ?? '', grossCents: cents(totalPrice.totalGrossAmount), rhythm: interval ? rhythm(interval) : 'regelmäßig', sends, ...(next ? { next } : {}), ...(last ? { last } : {}) };
  });
}

/** Hält eine Serie an oder setzt sie ab `next` fort. Angehalten ist sie in Lexware, wenn die Vorlage keinen nächsten Termin hat. */
export async function changeSeries(page: Page, api: Api, logbook: Logbook, shown: RunningSeries, next: string | undefined, { today, trigger, waitMs = 60_000 }: { today: string; trigger: Trigger; waitMs?: number }): Promise<Assigned> {
  const refuse = (why: string): never => { throw new Error(`Nicht geändert: ${why}`); }, { id, customer, grossCents, last } = shown;
  if (next && next <= today) refuse(`Der ${german(next)} liegt nicht in der Zukunft.`);
  if (next && last && last < next) refuse(`Die Serie endet am ${german(last)}. Soll sie länger laufen, ändere das Ende bitte in Lexware bei den Serienvorlagen.`);
  if (!isDeepStrictEqual((await readSeries(api)).find((s) => s.id === id), shown)) refuse('Seit meiner Frage hat sich an der Serie in Lexware etwas geändert.');
  await page.goto('about:blank');
  await openLexware(page, `/permalink/recurring-templates/edit/${encodeURIComponent(id)}`);
  const save = page.getByRole('button', { name: /^vorlage speichern$/i }), day = page.getByPlaceholder('tt.mm.jjjj').first(), before = shown.next ? german(shown.next) : '';
  await save.waitFor({ timeout: 30_000 }).catch(() => unknown('Knopf „Vorlage speichern“'));
  await expectSum(page, 'Gesamtbetrag', grossCents, waitMs);
  if (await day.inputValue() !== before) unknown('nächster Termin der Serie');
  await day.fill(next ? german(next) : '', { timeout: 10_000 });
  await day.press('Tab');
  if (await day.inputValue() !== (next ? german(next) : '')) unknown('neuer Termin der Serie');
  if (await page.locator('input[name=autoFinalize][value=true]').isChecked() !== shown.sends) unknown('ob die Rechnungen von allein hinausgehen');

  const entry = logbook.intend({ seriesChange: { id, ...(next ? { next } : {}) }, subject: `Serie ${customer}, ${shown.rhythm} ${euro(grossCents)}`, trigger, reason: 'Von dir bestätigt.' });
  let result: Assigned;
  try {
    await save.click({ timeout: 10_000 });
    const without = page.getByRole('button', { name: /^ohne e-rechnung speichern$/i });
    await Promise.race([page.waitForURL(/RecurringTemplate\/[0-9a-f-]{36}/, { timeout: 20_000 }).catch(() => {}), without.waitFor({ timeout: 20_000 }).catch(() => {})]);
    // Die Angaben fehlen der Vorlage schon vorher, an ihren Rechnungen ändert sich damit nichts.
    if (await without.isVisible()) await without.click({ timeout: 10_000 });
    result = await lookAgain(waitMs, 'In Lexware steht bisher noch der alte Termin.', async () => ({ outcome: await seriesStands(api, { id, ...(next ? { next } : {}) }) ? 'done' : 'failed', detail: '' }));
  } catch (error) { result = { outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) }; }
  return logbook.finish(entry, result);
}

/** Ob die Serie so steht: mit genau diesem nächsten Termin oder, ohne `next`, angehalten. */
export async function seriesStands(api: Api, { id, next }: { id: string; next?: string }): Promise<boolean> {
  return (await readSeries(api)).some((s) => s.id === id && s.next === next);
}
