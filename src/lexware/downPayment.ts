import { isDeepStrictEqual } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Page } from 'playwright-core';
import type { Entry } from '../core/books.ts';
import { euro } from '../core/decide.ts';
import type { DownPaymentWish } from '../core/downPayment.ts';
import { salesTotals, type SalesTax, type SalesTotals } from '../core/salesDraft.ts';
import { explain } from '../core/words.ts';
import { NeverPressed } from '../core/neverPress.ts';
import { recent, type Logbook, type Trigger } from '../storage/logbook.ts';
import { itemLines, type LineItem } from './salesItems.ts';
import type { PublicApi } from './publicApi.ts';
import { planSales } from './salesDraft.ts';
import { lookAgain, openLexware, parseAmount, unknown, type Assigned } from './transactions.ts';

type Api = Pick<PublicApi, 'get'>;
const paths = { quotation: 'quotations', orderconfirmation: 'order-confirmations' } as const;
/** Ein Angebot oder eine Auftragsbestätigung. Daran hängen die Abschläge und am Ende die Schlussrechnung. */
export interface Project { id: string; type: keyof typeof paths; number: string; customer: string; grossCents: number }
interface Related { id: string; voucherNumber?: string; voucherType: string }
interface Voucher {
  voucherStatus: string; voucherNumber: string; address: { contactId?: string; name: string }; lineItems: (LineItem & { unitPrice?: { taxRatePercentage?: number } })[]; taxConditions: { taxType: string };
  totalPrice: { currency: string; totalNetAmount: number; totalGrossAmount: number }; relatedVouchers?: Related[]; closingInvoice?: boolean; claimedGrossAmount?: number | null;
}
const cents = (amount: number) => Math.round(amount * 100);
const word = (type: Project['type']) => (type === 'quotation' ? 'Angebot' : 'Auftrag');
const read = (api: Api, { id, type }: Pick<Project, 'id' | 'type'>) => api.get<Voucher>(`/${paths[type]}/${encodeURIComponent(id)}`);
const isProject = (type: string): type is Project['type'] => type in paths;

/** Vorhaben, zu denen noch keine Rechnung geschrieben ist. */
export async function openProjects(api: Api, entries: Entry[]): Promise<Project[]> {
  const found: Project[] = [];
  for (const { id, type, status, number, name, grossCents } of entries) {
    if (!isProject(type) || !['open', 'overdue', 'accepted'].includes(status)) continue;
    const { relatedVouchers = [] } = await read(api, { id, type });
    // Ist aus dem Angebot schon ein Auftrag geworden, geht es dort weiter.
    if (!relatedVouchers.some((v) => v.voucherType === 'invoice' || (type === 'quotation' && v.voucherType === 'orderconfirmation'))) found.push({ id, type, number: number ?? '', customer: name, grossCents });
  }
  return found;
}

/** Vorhaben, zu denen es Abschläge gibt. */
export async function projectsWithDownPayments(api: Api, entries: Entry[]): Promise<Project[]> {
  const found = new Map<string, Project>();
  for (const { id } of entries.filter((e) => e.type === 'downpaymentinvoice' && e.status !== 'voided')) {
    for (const { id: source, voucherType: type } of (await api.get<Voucher>(`/down-payment-invoices/${encodeURIComponent(id)}`)).relatedVouchers ?? []) {
      if (!isProject(type) || found.has(source)) continue;
      const { voucherNumber: number, address, totalPrice, relatedVouchers = [] } = await read(api, { id: source, type });
      if (!relatedVouchers.some((v) => v.voucherType === 'invoice')) found.set(source, { id: source, type, number, customer: address.name, grossCents: cents(totalPrice.totalGrossAmount) });
    }
  }
  return [...found.values()];
}

/** Was im Entwurf stehen wird, so wie es der Nutzer vor dem Ja sieht. */
export interface DownPaymentPlan { project?: Project; contact: { id: string; name: string; number: string }; tax: SalesTax; totals: SalesTotals; /** Frühere Abschläge zum selben Vorhaben. */ earlierCents: number }
export interface ClosingPlan { project: Project; contactId: string; lines: string[]; deducted: { number: string; grossCents: number }[]; claimCents: number }

/** Abschläge, die an einem Vorhaben hängen. Stornierte zählen nicht. */
async function downPayments(api: Api, related: Related[] = []): Promise<{ number: string; status: string; grossCents: number }[]> {
  const found = [];
  for (const { id } of related.filter((v) => v.voucherType === 'downpaymentinvoice')) {
    const { voucherNumber: number, voucherStatus: status, totalPrice } = await api.get<Voucher>(`/down-payment-invoices/${encodeURIComponent(id)}`);
    if (status !== 'voided') found.push({ number, status, grossCents: cents(totalPrice.totalGrossAmount) });
  }
  return found;
}

async function readProject(api: Api, project: Project, what: string): Promise<Voucher> {
  const refuse = (why: string): never => { throw new Error(`Zum ${word(project.type)} ${project.number} schreibe ich ${what}: ${why}`); };
  const voucher = await read(api, project), { relatedVouchers = [], voucherStatus, totalPrice, lineItems } = voucher;
  const invoice = relatedVouchers.find((v) => v.voucherType === 'invoice');
  if (invoice) refuse(`In Lexware gibt es dazu schon ${invoice.voucherNumber ? `die Rechnung ${invoice.voucherNumber}` : 'eine Rechnung'}.`);
  if (!['open', 'overdue', 'accepted'].includes(voucherStatus)) refuse('Es ist noch ein Entwurf oder wurde abgelehnt.');
  if (totalPrice.currency !== 'EUR') refuse('Es lautet nicht auf Euro.');
  if (lineItems.some((i) => i.optional || i.alternative)) refuse('Es enthält Positionen zur Wahl. Leg die bitte zuerst in Lexware fest.');
  return voucher;
}

/** Das Formular rechnet in der Preisart des Betriebs oder des Angebots. Nennt der Nutzer die andere, wird umgerechnet. */
const entered = (amount: number, prices: DownPaymentWish['prices'], { type, percent }: SalesTax): number =>
  !prices || prices === type || type === 'vatfree' ? amount : Math.round(type === 'net' ? amount / (1 + percent / 100) : amount * (1 + percent / 100));

/** Rechnet den Abschlag aus. Liest nur. */
export async function planDownPayment(api: Api, { cents: amount, percent, prices }: DownPaymentWish, { project, customer }: { project?: Project; customer?: string }, today: string): Promise<DownPaymentPlan> {
  const numberOf = async (id: string) => String((await api.get<{ roles?: { customer?: { number?: number } } }>(`/contacts/${encodeURIComponent(id)}`)).roles?.customer?.number ?? unknown('Kundennummer'));
  const item = (unitCents: number) => [{ name: 'Pauschaler Abschlag', quantity: 1, unit: '', unitCents }];
  if (!project) {
    if (amount === undefined || !customer) throw new Error('Ohne Angebot brauche ich den Kunden und einen Betrag in Euro.');
    const plan = (unitCents: number) => planSales(api, { kind: 'invoice', customer, items: item(unitCents) }, today);
    const first = await plan(amount), inForm = entered(amount, prices, first.tax), { contact, tax, totals } = inForm === amount ? first : await plan(inForm);
    return { contact: { ...contact, number: await numberOf(contact.id) }, tax, totals, earlierCents: 0 };
  }
  const no = 'keinen Abschlag', { address, lineItems, taxConditions: { taxType: type }, totalPrice, relatedVouchers } = await readProject(api, project, no);
  const refuse = (why: string): never => { throw new Error(`Zum ${word(project.type)} ${project.number} schreibe ich ${no}: ${why}`); };
  if (type !== 'net' && type !== 'gross' && type !== 'vatfree') return refuse('Dafür gelten eigene Steuerregeln. Schreib ihn bitte in Lexware.');
  if (!address.contactId) return refuse('Der Kunde ist nicht als Kontakt gespeichert. Dann zieht Lexware den Abschlag später nicht ab.');
  const rates = [...new Set(lineItems.flatMap((i) => i.unitPrice?.taxRatePercentage ?? []))], [rate = 0] = rates;
  // Eine Abschlagsrechnung trägt in Lexware genau einen Steuersatz.
  if (rates.length > 1) return refuse('Darin stehen mehrere Steuersätze, und ein Abschlag kann nur einen haben. Schreib ihn bitte in Lexware.');
  if (type !== 'vatfree' && rate !== 0 && rate !== 7 && rate !== 19) return refuse(`Mit ${rate} % Umsatzsteuer kenne ich mich nicht aus.`);
  const tax: SalesTax = { type, percent: type === 'vatfree' ? 0 : rate as SalesTax['percent'] };
  const whole = cents(type === 'net' ? totalPrice.totalNetAmount : totalPrice.totalGrossAmount);
  const wanted = amount ?? Math.round(whole * (percent ?? 0) / 100);
  const totals = salesTotals(item(entered(wanted, amount === undefined ? undefined : prices, tax)), tax), earlierCents = (await downPayments(api, relatedVouchers)).reduce((s, d) => s + d.grossCents, 0);
  if (totals.grossCents <= 0) return refuse('Der Betrag fehlt.');
  if (earlierCents + totals.grossCents > cents(totalPrice.totalGrossAmount)) return refuse(`${euro(totals.grossCents)} brutto${earlierCents > 0 ? ` und die bisherigen Abschläge über ${euro(earlierCents)}` : ''} sind mehr als die ${euro(cents(totalPrice.totalGrossAmount))}, die dort stehen.`);
  return { project, contact: { id: address.contactId, name: address.name, number: await numberOf(address.contactId) }, tax, totals, earlierCents };
}

/** Rechnet vor, was nach allen Abschlägen übrig bleibt. Liest nur. */
export async function planClosing(api: Api, project: Project): Promise<ClosingPlan> {
  const no = 'keine Schlussrechnung', { address, lineItems, totalPrice, relatedVouchers } = await readProject(api, project, no);
  const refuse = (why: string): never => { throw new Error(`Zum ${word(project.type)} ${project.number} schreibe ich ${no}: ${why}`); };
  const all = await downPayments(api, relatedVouchers), unpaid = all.filter((d) => d.status !== 'paid');
  if (all.length === 0) refuse('Dazu gibt es keinen Abschlag. Schreib einfach eine Rechnung daraus.');
  // Lexware zieht nur ab, was ganz bezahlt ist.
  if (unpaid.length > 0) refuse(`${unpaid.map((d) => `Die Abschlagsrechnung ${d.number} über ${euro(d.grossCents)} ${d.status === 'draft' ? 'ist noch ein Entwurf' : 'ist noch nicht ganz bezahlt'}.`).join(' ')} Lexware zieht nur bezahlte Abschläge ab.`);
  const grossCents = cents(totalPrice.totalGrossAmount), claimCents = grossCents - all.reduce((s, d) => s + d.grossCents, 0);
  if (claimCents < 0) refuse('Die Abschläge sind zusammen höher als die Rechnung.');
  return { project: { ...project, grossCents }, contactId: address.contactId ?? '', lines: itemLines(lineItems), deducted: all.map(({ number, grossCents: each }) => ({ number, grossCents: each })), claimCents };
}

const save = /^zwischenspeichern$/i;
/** Wartet, bis das Formular neben dem Wort genau diesen Betrag zeigt. Rechnet Lexware anders, wird nichts gespeichert. */
export async function expectSum(page: Page, label: string, expected: number, waitMs = 30_000): Promise<void> {
  let shown: string | undefined;
  for (const since = Date.now(); Date.now() - since < waitMs; await sleep(300)) {
    shown = new RegExp(`${label}\\s+(-?\\s?[\\d.]+,\\d{2}\\s€)`).exec(await page.locator('body').innerText())?.[1];
    if (shown !== undefined && parseAmount(shown.replace(/^-\s/, '-')) === expected) return;
  }
  throw new Error(shown === undefined ? `Im Formular von Lexware finde ich „${label}“ nicht. Gespeichert ist nichts.` : `Lexware kommt auf ${shown} statt auf ${euro(expected)}. Gespeichert ist nichts.`);
}
/** Das Formular fragt beim Verlassen nicht nach, was nicht gespeichert ist, ist weg. */
async function openForm(page: Page, type: 'DownPaymentInvoice' | 'Invoice', project?: Project): Promise<void> {
  await page.goto('about:blank');
  await openLexware(page, `/voucher/#/?${project ? `precedingSalesVoucherId=${encodeURIComponent(project.id)}&` : ''}voucherType=${type}`);
  await page.getByRole('button', { name: save }).waitFor({ timeout: 30_000 }).catch(() => unknown('Knopf „Zwischenspeichern“'));
}
async function chosenCustomer(page: Page, number: string): Promise<boolean> {
  const field = page.locator('input[name=customerNo]');
  for (const since = Date.now(); Date.now() - since < 15_000; await sleep(200)) if (await field.inputValue().catch(() => '') === number) return true;
  return false;
}

interface Order { trigger: Trigger; today: string; waitMs?: number; now?: number }
type SalesKind = 'downPayment' | 'closing';
/** Erst ins Logbuch, dann speichern, dann über die Public API nachlesen. Gibt es dieselbe Absicht schon ungeklärt, geht kein zweiter Versuch hinaus. */
async function store(page: Page, logbook: Logbook, { salesKind, contactId, name, grossCents, project }: { salesKind: SalesKind; contactId: string; name: string; grossCents: number; project?: Project | undefined }, { trigger, waitMs = 60_000 }: Order, look: () => Promise<Assigned>): Promise<Assigned> {
  const entry = logbook.intend({ salesKind, contactId, grossCents, ...(project ? { quoteId: project.id } : {}), subject: `${name}, ${euro(grossCents)}`, trigger, reason: project ? `Zum ${word(project.type)} ${project.number}.` : 'Von dir bestätigt.' });
  let result: Assigned;
  try {
    await page.getByRole('button', { name: save }).click({ timeout: 10_000 });
    result = await lookAgain(waitMs, 'In Lexware ist der Entwurf bisher nicht zu sehen. Sieh bitte dort nach, bevor du es noch einmal versuchst.', look);
  } catch (error) { result = { outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) }; }
  return logbook.finish(entry, result);
}
function mustBeSettled(logbook: Logbook, salesKind: SalesKind, contactId: string, now = Date.now()): void {
  if (logbook.unresolvedSales().some((e) => e.salesKind === salesKind && e.contactId === contactId && recent(e, now))) throw new Error('Genau das habe ich eben schon versucht, und es blieb offen, ob es geklappt hat. Sieh bitte zuerst in Lexware bei den Entwürfen nach.');
}
const changed = 'Seit meiner Frage hat sich in Lexware etwas geändert. Frag mich bitte noch einmal.';

/** Legt die Abschlagsrechnung als Entwurf an. Das kann nur die Oberfläche, die Public API liest Abschläge nur. */
export async function createDownPayment(page: Page, api: Api, logbook: Logbook, plan: DownPaymentPlan, order: Order): Promise<Assigned> {
  const { project, contact, tax, totals } = plan;
  mustBeSettled(logbook, 'downPayment', contact.id, order.now);
  if (project && !isDeepStrictEqual(await planDownPayment(api, { cents: tax.type === 'net' ? totals.netCents : totals.grossCents, free: false }, { project }, order.today), plan)) throw new Error(changed);
  const list = async (): Promise<string[]> => project
    ? ((await read(api, project)).relatedVouchers ?? []).filter((v) => v.voucherType === 'downpaymentinvoice').map((v) => v.id)
    : (await api.get<{ content: { id: string; contactId?: string }[] }>('/voucherlist?voucherType=downpaymentinvoice&voucherStatus=any&size=100&sort=createdDate,DESC')).content.filter((v) => v.contactId === contact.id).map((v) => v.id);
  const before = new Set(await list());
  await openForm(page, 'DownPaymentInvoice', project);
  if (!project) {
    const name = page.locator('input[name="address.name"]');
    await name.click({ timeout: 10_000 });
    await name.pressSequentially(contact.name, { delay: 40 });
    // Hinter dem Namen steht die Kundennummer. Sie unterscheidet Kunden, die gleich heißen.
    const option = page.getByRole('option').filter({ hasText: new RegExp(`- ${contact.number}\\s*$`) });
    await option.waitFor({ timeout: 15_000 }).catch(() => unknown(`Kunde ${contact.number} in der Auswahl`));
    await option.click({ timeout: 10_000 });
  }
  if (!await chosenCustomer(page, contact.number)) unknown(`Kundennummer ${contact.number}`);
  const price = page.locator('input[name=netPrice], input[name=grossPrice]');
  await price.fill(euro(tax.type === 'net' ? totals.netCents : totals.grossCents).replace(/\s?€$/, '').replaceAll('.', ''), { timeout: 10_000 }).catch(() => unknown('Feld für den Betrag'));
  await price.press('Tab');
  await expectSum(page, 'Gesamtbetrag', totals.grossCents, order.waitMs);
  return store(page, logbook, { salesKind: 'downPayment', contactId: contact.id, name: contact.name, grossCents: totals.grossCents, project }, order, async () => {
    const id = (await list()).find((v) => !before.has(v));
    if (!id) return { outcome: 'failed', detail: '' };
    const { voucherStatus, totalPrice } = await api.get<Voucher>(`/down-payment-invoices/${id}`);
    return voucherStatus === 'draft' && cents(totalPrice.totalGrossAmount) === totals.grossCents ? { outcome: 'done', detail: '' } : { outcome: 'unclear', detail: 'Der Entwurf sieht in Lexware anders aus als geplant. Sieh ihn dir dort bitte an.' };
  });
}

/** Legt die Schlussrechnung als Entwurf an. Die bezahlten Abschläge zieht Lexware selbst ab, Belegritter rechnet vorher nach. */
export async function createClosing(page: Page, api: Api, logbook: Logbook, plan: ClosingPlan, order: Order): Promise<Assigned> {
  const { project, contactId, claimCents } = plan;
  mustBeSettled(logbook, 'closing', contactId, order.now);
  if (!isDeepStrictEqual(await planClosing(api, project), plan)) throw new Error(changed);
  await openForm(page, 'Invoice', project);
  await expectSum(page, 'Gesamtbetrag', project.grossCents, order.waitMs);
  await expectSum(page, 'Forderungsbetrag', claimCents, order.waitMs);
  return store(page, logbook, { salesKind: 'closing', contactId, name: project.customer, grossCents: project.grossCents, project }, order, async () => {
    const invoice = (await read(api, project)).relatedVouchers?.find((v) => v.voucherType === 'invoice');
    if (!invoice) return { outcome: 'failed', detail: '' };
    const { voucherStatus, closingInvoice, claimedGrossAmount } = await api.get<Voucher>(`/invoices/${invoice.id}`);
    return voucherStatus === 'draft' && closingInvoice && cents(claimedGrossAmount ?? 0) === claimCents ? { outcome: 'done', detail: '' } : { outcome: 'unclear', detail: 'Die Rechnung sieht in Lexware anders aus als geplant. Sieh sie dir dort bitte an.' };
  });
}
