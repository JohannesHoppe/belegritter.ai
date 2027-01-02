import { isDeepStrictEqual } from 'node:util';
import type { Locator, Page } from 'playwright-core';
import { applyItems, type ItemsWish } from '../core/applyItems.ts';
import { positionsTotal, type Position } from '../core/changeItems.ts';
import { dayOf } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { brokenOff } from '../core/neverPress.ts';
import { itemCents, type Discount } from '../core/salesDraft.ts';
import { wishOf } from '../core/words.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import { itemAmount, positionsIn, totalLines, type FullSales } from './salesItems.ts';
import { expectSum } from './downPayment.ts';
import type { PublicApi } from './publicApi.ts';
import { salesPaths } from './sendSales.ts';
import { lookAgain, openAnew, unknown, type Assigned } from './transactions.ts';

type Api = Pick<PublicApi, 'get'>;
type Draft = FullSales & { version: number; expirationDate?: string };
/** Ein geänderter Entwurf, wie der Nutzer ihn vor dem Ja sieht. */
export interface DraftChange {
  id: string; kind: 'invoice' | 'quotation'; customer: string; version: number; /** Was der Nutzer gesagt hat. */ wish: string; /** Dasselbe in festen Feldern. */ fields: ItemsWish;
  /** Was anders wird. */ said: string[]; /** Die Positionen danach. */ lines: string[]; beforeCents: number; grossCents: number;
}
/** `items` ist so lang wie `before`, Gestrichenes ist `undefined`. */
interface Plan { change: DraftChange; draft: Draft; before: Position[]; items: (Position | undefined)[]; added: Position[]; old: Discount; discount: Discount }

const read = (api: Api, { id, kind }: Pick<DraftChange, 'id' | 'kind'>) => api.get<Draft>(`/${salesPaths[kind]}/${encodeURIComponent(id)}`);

type Order = Pick<DraftChange, 'id' | 'kind' | 'wish' | 'fields'>;

async function plan(api: Api, { id, kind, wish, fields }: Order): Promise<Plan> {
  const draft = await read(api, { id, kind }), refuse = (why: string): never => { throw new Error(`Diesen Entwurf ändere ich nicht: ${why} Mach es bitte in Lexware.`); };
  if (draft.voucherStatus !== 'draft') throw new Error('Das ist kein Entwurf mehr, sondern schon fertig. Ändern lässt er sich nicht mehr.');
  if (draft.totalPrice.currency !== 'EUR') refuse('Der Betrag lautet nicht auf Euro.');
  if (!['net', 'gross', 'vatfree'].includes(draft.taxConditions.taxType)) refuse('Dafür gelten eigene Steuerregeln.');
  if (draft.closingInvoice) refuse('Es ist eine Schlussrechnung.');
  if (draft.lineItems.some((i) => i.optional || i.alternative)) refuse('Darin stehen Positionen zur Wahl.');
  const { before, old, net, known } = positionsIn(draft);
  if (!known) refuse('Seine Summe kann ich nicht nachrechnen.');
  const changed = applyItems(before, fields);
  if ('why' in changed) throw new Error(changed.why);
  const { items, added, said, discount = old } = changed, after = [...items.filter((i) => i !== undefined), ...added], grossCents = positionsTotal(after, net, discount);
  if (grossCents <= 0) throw new Error('Danach bliebe nichts zu bezahlen.');
  const lines = [...after.map((i) => `${itemAmount({ type: 'custom', name: i.name, quantity: i.quantity, unitName: i.unit })}: ${euro(itemCents(i))}`), ...totalLines(after, draft.taxConditions.taxType, discount)];
  return { change: { id, kind, customer: draft.address.name ?? '', version: draft.version, wish, fields, said, lines, beforeCents: Math.round(draft.totalPrice.totalGrossAmount * 100), grossCents }, draft, before, items, added, old, discount };
}

/** `seen` ist die Fassung, auf die sich feste Felder beziehen. Ihre Positionsnummern gälten sonst für etwas anderes. */
export async function planDraftChange(api: Api, order: Order, seen?: number): Promise<DraftChange> {
  const { change } = await plan(api, order);
  if (seen !== undefined && change.version !== seen) throw new Error('Der Entwurf hat sich in Lexware inzwischen geändert. Sieh ihn dir noch einmal an.');
  return change;
}

/** Ein Entwurf mit seinen Positionen, so wie er jetzt in Lexware steht. */
export interface DraftItems { id: string; kind: DraftChange['kind']; version: number; customer: string; net: boolean; /** Der Entwurf weist keine Umsatzsteuer aus. */ vatfree?: true; grossCents: number; items: Position[]; discount: Discount; /** Wann geleistet wurde, `JJJJ-MM-TT`. */ service?: { from: string; to?: string }; /** Der Text über und unter den Positionen. */ introduction?: string; remark?: string; /** Einzelheiten je Position, in derselben Reihenfolge. */ descriptions?: (string | undefined)[]; /** Zeilen ohne Preis. */ texts?: string[]; /** Bis wann zu zahlen ist, in Lexwares Worten. */ terms?: string }
export async function readDraftItems(api: Api, order: Pick<DraftChange, 'id' | 'kind'>): Promise<DraftItems> {
  const draft = await read(api, order), { before, old, net, priced } = positionsIn(draft), descriptions = priced.map((i) => i.description?.trim() || undefined), texts = draft.lineItems.filter((i) => i.type === 'text').map((i) => [i.name, i.description].filter(Boolean).join(': ')), terms = (draft.paymentConditions as { paymentTermLabel?: string } | undefined)?.paymentTermLabel, { introduction, remark, shippingConditions: { shippingDate: from, shippingEndDate: to } = {} } = draft;
  return { ...order, version: draft.version, customer: draft.address.name ?? '', net, ...(draft.taxConditions.taxType === 'vatfree' ? { vatfree: true as const } : {}), grossCents: Math.round(draft.totalPrice.totalGrossAmount * 100), items: before, discount: old, ...(from && order.kind === 'invoice' ? { service: { from: dayOf(from), ...(to ? { to: dayOf(to) } : {}) } } : {}), ...(introduction ? { introduction } : {}), ...(remark ? { remark } : {}), ...(descriptions.some(Boolean) ? { descriptions } : {}), ...(texts.length > 0 ? { texts } : {}), ...(terms ? { terms } : {}) };
}

const german = (value: number, digits = 2) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: 4, useGrouping: false }).format(value);
const numeric = (text: string) => Number(text.replaceAll('.', '').replace(',', '.'));
const quantities = 'input[name=quantity]', prices = 'input[name=netPrice], input[name=grossPrice]', reduction = 'input[name=totalReductionInput]';
const save = 'Zwischenspeichern';

/** Ob das Feld die Zahl annimmt. Lexware schreibt sie nach dem Verlassen des Felds um, etwa mit Tausenderpunkt. */
async function shows(field: Locator, value: number): Promise<boolean> {
  return field.evaluate((el, wanted) => new Promise<boolean>((resolve) => {
    const since = performance.now(), look = () => {
      const there = Number((el as HTMLInputElement).value.replaceAll('.', '').replace(',', '.')) === wanted;
      if (there || performance.now() - since > 2000) resolve(there); else setTimeout(look, 50);
    };
    look();
  }), value, { timeout: 10_000 });
}

/** Trägt eine Zahl ein und liest sie zurück. Lexware rundet beim Verlassen des Feldes. */
async function put(field: Locator, value: number, what: string): Promise<void> {
  // Baut Lexware die Zeile gerade neu auf, geht die erste Eingabe verloren. Ob sie steht, zeigt sich erst kurz danach.
  for (let attempt = 0; attempt < 2; attempt++) {
    await field.fill(german(value), { timeout: 10_000 }).catch(() => unknown(`Feld ${what}`));
    await field.press('Tab');
    if (await shows(field, value)) return;
  }
  throw new Error(`Lexware übernimmt bei ${what} den Wert ${german(value, 0)} nicht.`);
}

const rowOf = (page: Page, i: number) => page.locator(quantities).nth(i).locator('xpath=ancestor::*[.//input[@name="netPrice" or @name="grossPrice"] and .//*[@data-elementid="remove-line-item"]][1]');
/** Was im Formular steht, zum Vergleich mit dem, was die Public API nennt. Zeilen nur mit Text haben keine Menge. */
async function readForm(page: Page): Promise<{ rows: string[]; discount: string }> {
  const rows: string[] = [];
  for (let i = 0, n = await page.locator(quantities).count(); i < n; i++) {
    const row = rowOf(page, i), of = async (selector: string) => numeric(await row.locator(selector).inputValue({ timeout: 10_000 }).catch(() => unknown(`Position ${i + 1}`)));
    rows.push(rowText({ name: await row.locator('input[name=name]').inputValue(), quantity: await of('input[name=quantity]'), unitCents: Math.round(await of(prices) * 100), discountPercent: await of('input[name=discountPercentage]') }));
  }
  const field = page.locator(reduction);
  if (await field.count() === 0) return { rows, discount: '0' };
  const value = numeric(await field.inputValue());
  return { rows, discount: value === 0 ? '0' : `${value} ${await reductionKind(page).innerText()}`.trim() };
}
const rowText = ({ name, quantity, unitCents, discountPercent = 0 }: Pick<Position, 'name' | 'quantity' | 'unitCents' | 'discountPercent'>) => [name, quantity, unitCents, discountPercent].join(' | ');
const discountText = ({ percent, cents }: Discount) => (percent ? `${percent} Prozent` : cents ? `${cents / 100} Betrag` : '0');
const reductionKind = (page: Page) => page.locator(reduction).locator('xpath=ancestor::*[.//*[@role="combobox"]][1]').locator('[role=combobox]').first();

const unitOf = (row: Locator) => row.locator('input[role=combobox]:not([name=name])').first();

async function addPosition(page: Page, { name, quantity, unit, unitCents, taxPercent }: Position): Promise<void> {
  const at = await page.locator(quantities).count();
  await page.getByTestId('add-article-button').click({ timeout: 10_000 }).catch(() => unknown('Knopf für eine neue Position'));
  const row = rowOf(page, at);
  await row.waitFor({ timeout: 10_000 }).catch(() => unknown('neue Position'));
  const title = row.locator('input[name=name]');
  // Lexware setzt den Cursor von selbst in die neue Zeile, aber erst nach etwa 0,3 Sekunden (01.01.2027). Wer vorher tippt, verliert ihn mitten in der Einheit, und dort stünde dann „Stück“.
  await title.evaluate((field) => new Promise<void>((resolve) => { const since = performance.now(), look = () => { if (document.activeElement === field || performance.now() - since > 3000) resolve(); else setTimeout(look, 20); }; look(); }), undefined, { timeout: 10_000 });
  await title.fill(name, { timeout: 10_000 });
  await title.press('Tab');
  const units = unitOf(row), option = page.getByRole('option', { name: unit, exact: true }).first();
  await units.click({ timeout: 10_000 }).catch(() => unknown('Feld für die Einheit'));
  await units.fill(unit);
  // Lexware baut die Liste beim Tippen neu auf. Trifft der Klick ins Leere, übernimmt das Feld den getippten Text.
  await option.click({ timeout: 3000 }).catch(() => units.press('Tab'));
  if (await units.inputValue() !== unit) throw new Error(`Die Einheit „${unit}“ kennt Lexware bei dir nicht. Nimm bitte eine andere, etwa Stunde, Tag, Stück oder pauschal.`);
  await put(row.locator('input[name=quantity]'), quantity, `„${name}“, Menge`);
  await put(row.locator(prices), unitCents / 100, `„${name}“, Preis`);
  const tax = row.locator('[id=mui-component-select-taxRateId]'), rate = `USt ${german(taxPercent, 0)} %`, chosen = async () => (await tax.innerText({ timeout: 10_000 }).catch(() => unknown('Steuersatz'))).replace(/\s+/g, ' ').trim();
  if (await chosen() !== rate) {
    await tax.click({ timeout: 10_000 });
    // Lexware blendet diese Liste für Vorleseprogramme aus. Nach der Rolle gesucht, bliebe sie unsichtbar.
    const option = page.locator('#menu-taxRateId [role=option]').filter({ hasText: new RegExp(`^\\s*${rate.replaceAll(' ', '\\s')}\\s*$`) });
    await option.click({ timeout: 10_000 }).catch(() => unknown(`Steuersatz „${rate}“`));
    // Beim Ausblenden steht der Eintrag kurz doppelt da.
    await option.first().waitFor({ state: 'detached', timeout: 10_000 }).catch(() => unknown(`Steuersatz „${rate}“`));
    if (await chosen() !== rate) unknown(`Steuersatz „${rate}“`);
  }
}

async function setReduction(page: Page, discount: Discount): Promise<void> {
  const field = page.locator(reduction), kind = discount.percent ? 'Prozent' : 'Betrag', value = discount.percent ?? (discount.cents ?? 0) / 100, there = await field.count() > 0;
  if (value === 0) {
    // Eine Null speichert Lexware nicht, der alte Rabatt bliebe stehen.
    if (there) await page.getByTestId('remove-total-discount-line-item').locator('button').click({ timeout: 10_000 }).catch(() => unknown('Knopf zum Entfernen des Gesamtrabatts'));
    return field.waitFor({ state: 'detached', timeout: 10_000 }).catch(() => unknown('Der Gesamtrabatt ist noch da'));
  }
  if (!there) {
    await page.getByTestId('total_discount-button').click({ timeout: 10_000 }).catch(() => unknown('Knopf „Gesamtrabatt“'));
    await field.waitFor({ timeout: 10_000 }).catch(() => unknown('Feld „Gesamtrabatt“'));
  }
  const select = reductionKind(page), shown = async () => (await select.innerText()).trim();
  if (await shown() !== kind) {
    // Solange das Feld leer ist, übernimmt Lexware die Wahl nicht. Die Eins passt zu beiden Arten.
    await put(field, 1, 'Gesamtrabatt');
    const option = page.getByRole('option', { name: kind, exact: true });
    await select.click({ timeout: 10_000 });
    await option.click({ timeout: 10_000 }).catch(() => unknown(`Auswahl „${kind}“`));
    await option.first().waitFor({ state: 'detached', timeout: 10_000 }).catch(() => unknown(`Auswahl „${kind}“`));
    if (await shown() !== kind) unknown(`Auswahl „${kind}“`);
  }
  await put(field, value, 'Gesamtrabatt');
}

/**
 * Ändert Positionen, Preise und Rabatt eines Entwurfs. Die Public API kann vorhandene Belege nicht ändern, deshalb geht es über das Formular.
 * Vor dem Speichern liest er das ganze Formular zurück. Weicht etwas ab, speichert er nicht, und der Entwurf bleibt, wie er war.
 */
export async function changeDraft(page: Page, api: Api, logbook: Logbook, shown: DraftChange, trigger: Trigger & { kind: 'user' }, { waitMs = 60_000, fillMs = 20_000 } = {}): Promise<Assigned> {
  const { change, draft, before, items, added, old, discount } = await plan(api, shown);
  if (!isDeepStrictEqual(change, shown)) throw new Error('Nicht geändert: Der Entwurf sieht in Lexware inzwischen anders aus. Sag es mir bitte noch einmal, dann zeige ich dir den neuen Stand.');

  await openAnew(page, `/permalink/${salesPaths[shown.kind]}/edit/${encodeURIComponent(shown.id)}`);
  const button = page.getByTestId('update-voucher-button');
  await button.waitFor({ timeout: 40_000 }).catch(() => unknown(`Knopf „${save}“`));
  // Die Felder füllt Lexware erst nach und nach. Erst wenn sie zeigen, was die Public API nennt, ist das Formular fertig geladen.
  const expected = { rows: before.map(rowText), discount: discountText(old) };
  let form = await readForm(page);
  for (const since = Date.now(); !isDeepStrictEqual(form, expected) && Date.now() - since < fillMs; form = await readForm(page)) await page.waitForTimeout(300);
  if (!isDeepStrictEqual(form, expected)) unknown('Positionen des Entwurfs');

  for (const [i, now] of items.entries()) {
    const was = before[i]!, row = rowOf(page, i);
    if (!now) continue;
    if (now.quantity !== was.quantity) await put(row.locator('input[name=quantity]'), now.quantity, `„${now.name}“, Menge`);
    if (now.unitCents !== was.unitCents) await put(row.locator(prices), now.unitCents / 100, `„${now.name}“, Preis`);
    if ((now.discountPercent ?? 0) !== (was.discountPercent ?? 0)) await put(row.locator('input[name=discountPercentage]'), now.discountPercent ?? 0, `„${now.name}“, Rabatt`);
  }
  // Von hinten, damit die übrigen ihre Stelle behalten.
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i]) continue;
    const left = await page.locator(quantities).count();
    await rowOf(page, i).locator('[data-elementid=remove-line-item]').click({ timeout: 10_000 }).catch(() => unknown(`Knopf zum Entfernen von „${before[i]!.name}“`));
    await page.waitForFunction(([selector, n]) => document.querySelectorAll(selector).length === n, [quantities, left - 1] as const, { timeout: 10_000 }).catch(() => unknown(`„${before[i]!.name}“ ist noch da`));
  }
  for (const position of added) await addPosition(page, position);
  if (discountText(discount) !== discountText(old)) await setReduction(page, discount);
  const after = [...items.filter((i) => i !== undefined), ...added], wanted = { rows: after.map(rowText), discount: discountText(discount) }, filled = await readForm(page);
  for (const [i, { name, unit }] of added.entries()) if (await unitOf(rowOf(page, after.length - added.length + i)).inputValue() !== unit) throw new Error(`Nicht geändert: Lexware übernimmt bei „${name}“ die Einheit „${unit}“ nicht. Gespeichert habe ich nichts, der Entwurf ist, wie er war.`);
  if (!isDeepStrictEqual(filled, wanted)) throw new Error('Nicht geändert: Im Formular von Lexware steht etwas anderes als geplant. Gespeichert habe ich nichts, der Entwurf ist, wie er war.');
  // Lexware übernimmt Eingaben verzögert. Wer vorher speichert, speichert den vorigen Wert, obwohl im Feld schon der neue steht.
  await expectSum(page, 'Gesamtbetrag', shown.grossCents, fillMs);

  const { id, kind, version, grossCents, beforeCents, customer, said } = shown;
  const entry = logbook.intend({ draftChange: { id, kind, version, grossCents, beforeCents, changes: said }, subject: `${customer}, ${kind === 'invoice' ? 'Rechnung' : 'Angebot'}, ${euro(grossCents)}`, trigger, reason: wishOf(shown.wish) });
  let result: Assigned;
  try {
    await button.click({ timeout: 10_000 });
    result = await lookAgain(waitMs, 'Lexware hat die Änderung bisher nicht gespeichert.', async () => {
      const now = await read(api, shown);
      if (now.version === version) return { outcome: 'failed', detail: '' };
      const { before: stands, old: reduced } = positionsIn(now), cents = Math.round(now.totalPrice.totalGrossAmount * 100);
      const problems = [now.voucherStatus === 'draft' ? '' : 'Er ist kein Entwurf mehr.', cents === grossCents ? '' : `In Lexware stehen ${euro(cents)} statt ${euro(grossCents)}.`,
        isDeepStrictEqual(stands.map(full), after.map(full)) && discountText(reduced) === discountText(discount) ? '' : 'Die Positionen stehen dort anders als geplant.',
        isDeepStrictEqual(rest(now), rest(draft)) ? '' : 'Dort hat sich noch etwas anderes geändert.'].filter(Boolean);
      return problems.length === 0 ? { outcome: 'done', detail: '' } : { outcome: 'unclear', detail: `Gespeichert, aber: ${problems.join(' ')} Sieh dir den Entwurf bitte in Lexware an.` };
    });
  } catch (error) { result = brokenOff(error); }
  return logbook.finish(entry, result);
}

const full = (p: Position) => `${rowText(p)} | ${p.unit} | ${p.taxPercent}`;
/** Was sich beim Ändern der Positionen nicht mitändern darf. */
const rest = ({ voucherDate, title, address, introduction, remark, paymentConditions, expirationDate, shippingConditions: { shippingDate, shippingEndDate } = {}, taxConditions: { taxType } }: Draft) => ({ voucherDate, title, address, introduction, remark, paymentConditions, taxType, days: [expirationDate, shippingDate, shippingEndDate].map((day) => day && dayOf(day)) });
