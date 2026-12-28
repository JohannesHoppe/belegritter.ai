import type { Page } from 'playwright-core';
import { dayOf, german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { NeverPressed, permitting } from '../core/neverPress.ts';
import { explain } from '../core/words.ts';
import { recent, type Logbook, type Trigger } from '../storage/logbook.ts';
import { itemLines, type LineItem } from './salesItems.ts';
import { certainlyNot, noon, type PublicApi } from './publicApi.ts';
import { lookAgain, openLexware, unknown, type Assigned } from './transactions.ts';

interface Invoice {
  voucherStatus: string; voucherNumber: string; voucherDate: string; version: number; language?: string; address: { contactId?: string; name?: string }; lineItems: (LineItem & { unitPrice?: { taxRatePercentage?: number } })[];
  taxConditions: { taxType: string } & Record<string, unknown>; paymentConditions?: object; shippingConditions?: object; introduction?: string; remark?: string; xRechnung?: object | null;
  totalPrice: { currency: string; totalGrossAmount: number; totalDiscountAbsolute?: number; totalDiscountPercentage?: number }; relatedVouchers?: { id: string; voucherNumber?: string; voucherType: string }[];
}
/** Eine Rechnung, wie der Nutzer sie vor dem Ja sieht. */
export interface InvoiceView { id: string; number: string; customer: string; date: string; grossCents: number; openCents: number; /** Was der Kunde gezahlt hat. */ receivedCents: number; /** Was ihm fertige Gutschriften schon erlassen. */ creditedCents: number; /** Ausgebucht, weil kein Geld mehr kommt. */ lostCents: number; status: string; version: number; lines: string[] }
type Api = Pick<PublicApi, 'get' | 'post'>;

const cents = (amount: number) => Math.round(amount * 100);
const isOpen = (status: string) => ['open', 'overdue'].includes(status);
const read = (api: Pick<PublicApi, 'get'>, id: string) => api.get<Invoice>(`/invoices/${id}`);

export async function viewInvoice(api: Pick<PublicApi, 'get'>, id: string): Promise<InvoiceView> {
  const { voucherNumber, address, voucherDate, totalPrice, voucherStatus, version, lineItems } = await read(api, id);
  if (totalPrice.currency !== 'EUR') throw new Error(`Die Rechnung ${voucherNumber} lautet nicht auf Euro. Berichtige sie bitte in Lexware.`);
  const { openAmount, paymentItems = [] } = ['draft', 'voided'].includes(voucherStatus) ? { openAmount: 0 } : await api.get<{ openAmount: number; paymentItems?: { paymentItemType: string; amount: number }[] }>(`/payments/${id}`);
  // Auch eine ganz gutgeschriebene oder ausgebuchte Rechnung führt Lexware als bezahlt.
  const sum = (fits: (type: string) => boolean) => cents(paymentItems.filter((i) => fits(i.paymentItemType)).reduce((all, i) => all + Math.abs(i.amount), 0)), credit = 'partPaymentCreditNote', lost = 'irrecoverableReceivable';
  return { id, number: voucherNumber, customer: address.name ?? '', date: dayOf(voucherDate), grossCents: cents(totalPrice.totalGrossAmount), openCents: isOpen(voucherStatus) ? cents(openAmount) : 0, receivedCents: sum((t) => ![credit, lost, 'cashDiscount', 'dunningCosts'].includes(t)), creditedCents: sum((t) => t === credit), lostCents: sum((t) => t === lost), status: voucherStatus, version, lines: itemLines(lineItems) };
}

const subjectOf = ({ customer, number, grossCents }: InvoiceView) => `${customer}, Rechnung ${number}, ${euro(grossCents)}`;
const changed = (): never => { throw new Error('Die Rechnung hat sich in Lexware inzwischen geändert. Frag mich bitte noch einmal.'); };
async function sameAsShown(api: Pick<PublicApi, 'get'>, shown: InvoiceView): Promise<Invoice> {
  const now = await read(api, shown.id);
  return now.version === shown.version && now.voucherStatus === shown.status ? now : changed();
}

const credited = (cents: number) => `Davon sind schon ${euro(cents)} gutgeschrieben. Lexware storniert die Rechnung erst, wenn du die Gutschrift löschst oder stornierst.`;
/** Warum sich eine Rechnung nicht stornieren lässt, oder nichts. */
export async function whyNotCancel(api: Pick<PublicApi, 'get'>, { id, status, openCents, grossCents, creditedCents, lostCents }: InvoiceView): Promise<string | undefined> {
  if (status === 'voided') return 'Sie ist schon storniert.';
  if (status === 'draft') return 'Sie ist noch ein Entwurf. Den kannst du in Lexware einfach ändern oder löschen.';
  if (lostCents > 0) return 'Sie ist schon ausgebucht.';
  if (creditedCents > 0) return credited(creditedCents);
  if (!isOpen(status) || openCents !== grossCents) return 'Es ist schon Geld darauf eingegangen. Lös zuerst die Zuordnung der Zahlung, oder lass mich den Betrag gutschreiben.';
  const credits = (await read(api, id)).relatedVouchers?.filter((v) => v.voucherType === 'creditnote') ?? [];
  return credits.length > 0 ? `Dazu gibt es schon eine Gutschrift${credits[0]!.voucherNumber ? `, ${credits.map((c) => c.voucherNumber).join(', ')}` : ''}. Lexware storniert die Rechnung erst, wenn du die Gutschrift löschst oder stornierst.` : undefined;
}

const frame = 'iframe[src*="reversal/"]';
const word = 'Stornieren';

/** Storniert eine offene Rechnung, so wie der Nutzer es von Hand täte. Das lässt sich nicht zurücknehmen, und Lexware schreibt die Buchungen dabei fest. */
export async function cancelInvoice(page: Page, api: Pick<PublicApi, 'get'>, logbook: Logbook, invoice: InvoiceView, reason: string, trigger: Trigger & { kind: 'user' }, waitMs = 60_000): Promise<Assigned> {
  await sameAsShown(api, invoice);
  const no = await whyNotCancel(api, invoice);
  if (no) throw new Error(`Nicht storniert: ${no}`);

  await page.goto('about:blank');
  await openLexware(page, `/permalink/invoices/view/${encodeURIComponent(invoice.id)}`);
  const more = page.locator('[tooltip="Weitere Aktionen"], [class*="grld-icon-more"], [class*="icon-dots"]').filter({ visible: true }).first();
  await more.waitFor({ timeout: 30_000 }).catch(() => unknown('Menü „Weitere Aktionen“ an der Rechnung'));
  await page.locator('h1').filter({ hasText: invoice.number }).first().waitFor({ timeout: 15_000 }).catch(() => unknown(`Überschrift mit der Nummer ${invoice.number}`));
  await more.click({ timeout: 10_000 });
  const entryInMenu = page.locator('.dropdown-menu').filter({ visible: true }).getByText(word, { exact: true });
  await entryInMenu.waitFor({ timeout: 10_000 }).catch(() => unknown(`Eintrag „${word}“ im Menü`));
  // Der Eintrag im Menü öffnet nur das Fenster, storniert wird erst dort.
  await permitting(word, () => entryInMenu.click({ timeout: 10_000 }));
  const dialog = page.frameLocator(frame), field = dialog.getByRole('combobox', { name: 'Stornierungsgrund' }), button = dialog.getByRole('button', { name: word, exact: true });
  await button.waitFor({ timeout: 30_000 }).catch(() => unknown('Fenster „Möchtest du den Beleg stornieren?“'));
  if (reason) {
    await field.fill(reason, { timeout: 10_000 });
    await field.press('Tab');
    if (await field.inputValue() !== reason) unknown('Stornierungsgrund');
  }

  const entry = logbook.intend({ cancelled: { id: invoice.id, number: invoice.number, note: reason }, subject: subjectOf(invoice), trigger, reason: 'Von dir bestätigt.' });
  let result: Assigned;
  try {
    await permitting(word, () => button.click({ timeout: 10_000 }));
    const refused = dialog.getByText(/m(uss|üssen) zuerst|kann nicht storniert werden/).first();
    // Entweder schließt sich das Fenster, oder Lexware nennt darin den Grund für die Ablehnung.
    await Promise.any([page.locator(frame).waitFor({ state: 'detached', timeout: waitMs }), refused.waitFor({ timeout: waitMs })]).catch(() => {});
    const voided = async () => (await read(api, invoice.id)).voucherStatus === 'voided';
    result = await refused.isVisible() && !await voided()
      ? { outcome: 'failed', detail: `Lexware lehnt es ab: ${(await refused.innerText()).replace(/\s+/g, ' ').trim()}` }
      : await lookAgain(waitMs, 'Lexware führt die Rechnung bisher nicht als storniert.', async () => ({ outcome: await voided() ? 'done' : 'failed', detail: '' }));
  } catch (error) { result = { outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) }; }
  return logbook.finish(entry, result);
}

/** Was entsteht: die Rechnung noch einmal als Entwurf, oder eine Gutschrift dazu, ganz oder über einen Teilbetrag. */
export type Follow = { kind: 'copy' } | { kind: 'credit'; grossCents: number };
const names = { copy: 'Rechnung', credit: 'Rechnungskorrektur' } as const;
const paths = { copy: '/invoices', credit: '/credit-notes' } as const;

/** Warum sich dieser Betrag nicht gutschreiben lässt, oder nichts. */
export async function whyNotCredit(api: Pick<PublicApi, 'get'>, { id, status, openCents, grossCents: whole, creditedCents, lostCents }: InvoiceView, grossCents: number): Promise<string | undefined> {
  if (status === 'voided') return 'Die Rechnung ist storniert und damit schon ganz gutgeschrieben.';
  if (status === 'draft') return 'Sie ist noch ein Entwurf. Den kannst du in Lexware einfach ändern.';
  if (grossCents > whole) return `Die Rechnung lautet nur über ${euro(whole)}.`;
  if (lostCents > 0) return 'Sie ist ausgebucht, du bekommst dafür also nichts mehr. Gutzuschreiben ist da nichts.';
  if (grossCents > whole - creditedCents) return whole > creditedCents ? `Davon sind schon ${euro(creditedCents)} gutgeschrieben. Möglich sind noch ${euro(whole - creditedCents)}.` : 'Sie ist schon ganz gutgeschrieben.';
  if (isOpen(status) && grossCents > openCents) return `Offen sind nur noch ${euro(openCents)}.`;
  if (grossCents === whole) return undefined;
  const { lineItems, taxConditions } = await read(api, id), [rate, ...others] = taxRates(lineItems);
  if (rate === undefined || others.length > 0) return 'Auf der Rechnung stehen mehrere Steuersätze. Welcher Teil davon gutzuschreiben ist, musst du bitte in Lexware auswählen.';
  if (taxConditions.taxType === 'gross') return undefined;
  // Lexware rechnet hier vom Nettobetrag aus, und manche Bruttobeträge kommen dabei nie heraus.
  const net = Math.round(grossCents / (1 + rate / 100)), reached = [net - 1, net, net + 1].map((n) => n + Math.round((n * rate) / 100));
  if (reached.includes(grossCents)) return undefined;
  const below = reached.filter((c) => c > 0 && c < grossCents).at(-1), above = reached.find((c) => c > grossCents);
  return `Die Rechnung hat Nettopreise, und genau ${euro(grossCents)} brutto kommen dabei nicht heraus. Möglich sind ${[below, above].filter((c) => c !== undefined).map(euro).join(' oder ')}.`;
}
const taxRates = (items: Invoice['lineItems']) => [...new Set(items.flatMap((i) => i.unitPrice?.taxRatePercentage ?? []))];

/** Legt den Folgebeleg als Entwurf an. An den Kunden geht damit noch nichts. */
export async function draftFollowUp(api: Api, logbook: Logbook, invoice: InvoiceView, follow: Follow, today: string, trigger: Trigger & { kind: 'user' }, now = Date.now()): Promise<Assigned> {
  const { kind } = follow, grossCents = follow.kind === 'credit' ? follow.grossCents : invoice.grossCents;
  const source = await sameAsShown(api, invoice);
  const no = follow.kind === 'credit' ? await whyNotCredit(api, invoice, grossCents) : source.voucherStatus === 'voided' ? undefined : 'Die Rechnung ist nicht storniert.';
  if (no) throw new Error(`Nicht angelegt: ${no}`);
  const salesKind = kind === 'copy' ? 'invoice' : 'creditNote';
  if (logbook.unresolvedSales().some((e) => e.basedOn === invoice.id && e.salesKind === salesKind && recent(e, now))) throw new Error('Genau das habe ich eben schon versucht, und es blieb offen, ob es geklappt hat. Sieh bitte zuerst in Lexware bei den Entwürfen nach.');

  const { address, language, taxConditions, lineItems, paymentConditions, shippingConditions, introduction, remark, xRechnung, totalPrice: { totalDiscountAbsolute, totalDiscountPercentage } } = source;
  const whole = grossCents === invoice.grossCents, from = `${invoice.number} vom ${german(invoice.date)}`;
  const amount = taxConditions.taxType === 'gross' ? { grossAmount: grossCents / 100 } : { netAmount: Math.round(grossCents / (1 + (taxRates(lineItems)[0] ?? 0) / 100)) / 100 };
  // Zu einer offenen Rechnung verknüpft Lexware die Gutschrift und zieht sie vom offenen Betrag ab. Ist die Rechnung bezahlt, nimmt es sie nur ohne Verknüpfung an.
  const linked = kind === 'credit' && isOpen(source.voucherStatus);
  const entry = logbook.intend({ salesKind, contactId: address.contactId ?? '', grossCents, basedOn: invoice.id, subject: `${invoice.customer}, ${kind === 'copy' ? 'neu für' : 'zu'} ${invoice.number}, ${euro(grossCents)}`, trigger, reason: 'Von dir bestätigt.' });
  const conclude = (outcome: Assigned['outcome'], detail = ''): Promise<Assigned> => logbook.finish(entry, { outcome, detail });
  let id: string;
  try {
    ({ id } = await api.post<{ id: string }>(`${paths[kind]}${linked ? `?precedingSalesVoucherId=${invoice.id}` : ''}`, {
      voucherDate: noon(today), title: names[kind], ...(language ? { language } : {}), address, taxConditions, ...(xRechnung ? { xRechnung } : {}),
      introduction: kind === 'copy' ? [`Diese Rechnung ersetzt die stornierte Rechnung ${from}.`, introduction?.replace(/^Diese Rechnung ersetzt die stornierte Rechnung [^\n]*\n?/, '')].filter(Boolean).join('\n') : `Zur Rechnung ${from}.`,
      lineItems: whole ? lineItems : [{ type: 'custom', name: `Teilgutschrift zur Rechnung ${invoice.number}`, quantity: 1, unitName: 'pauschal', unitPrice: { currency: 'EUR', ...amount, taxRatePercentage: taxRates(lineItems)[0] } }],
      totalPrice: { currency: 'EUR', ...(!whole ? {} : totalDiscountPercentage ? { totalDiscountPercentage } : totalDiscountAbsolute ? { totalDiscountAbsolute } : {}) },
      ...(kind === 'copy' ? { ...(paymentConditions ? { paymentConditions } : {}), shippingConditions: shippingConditions ?? { shippingType: 'none' }, ...(remark ? { remark } : {}) } : {}),
    }));
  } catch (error) {
    return certainlyNot(error) ? conclude('failed', explain(error)) : conclude('unclear', `${explain(error)} Sieh bitte in Lexware bei den Entwürfen nach, bevor du es noch einmal versuchst.`);
  }
  try {
    const made = await api.get<Invoice>(`${paths[kind]}/${id}`), got = cents(made.totalPrice.totalGrossAmount);
    const problems = [made.voucherStatus === 'draft' ? '' : 'Er ist kein Entwurf.', got === grossCents ? '' : `In Lexware stehen ${euro(got)} statt ${euro(grossCents)}.`].filter(Boolean);
    return problems.length === 0 ? conclude('done') : conclude('unclear', `${problems.join(' ')} Sieh ihn dir dort bitte an.`);
  } catch (error) {
    return conclude('unclear', `Angelegt, aber das Nachsehen ist gescheitert: ${explain(error)}`);
  }
}
