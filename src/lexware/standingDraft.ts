import { NeverPressed } from '../core/neverPress.ts';
import type { FrameLocator, Page } from 'playwright-core';
import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { plain } from '../core/rules.ts';
import type { StandingWish, TaxChoice } from '../core/standing.ts';
import { recent, type Logbook, type Trigger } from '../storage/logbook.ts';
import { lookAgain, openLexware, readGrid, staysEmpty, unknown, type Assigned } from './transactions.ts';
import { explain } from '../core/words.ts';

/** Ein Dauerbeleg, so wie Lexware ihn ausgefüllt zeigt. */
export interface StandingPlan extends StandingWish { /** Mit Nummer. */ account: string; tax: TaxChoice }

const listPath = '/vouchers#!/VoucherList/voucher-templates/list';
const refuse = (why: string): never => { throw new Error(`Nicht angelegt: ${why}`); };
const firstLine = (text: string) => text.split('\n')[0]!.trim();

async function open(page: Page, path: string): Promise<void> {
  // Zwischen zwei Adressen, die sich nur hinter dem „#“ unterscheiden, lüde der Browser nichts neu.
  await page.goto('about:blank');
  await openLexware(page, path);
}

/** Wie viele Dauerbelege schon genauso in der Liste stehen. */
async function countSame(page: Page, { supplier, label, interval, first }: StandingWish): Promise<{ same: number; similar: number }> {
  await open(page, listPath);
  const rows = page.locator('[role=row][data-id]');
  // Gibt es noch gar keinen, zeigt Lexware statt der Liste nur den Knopf. Beendete blendet es aus, sie dürfen neu angelegt werden.
  const button = page.getByRole('button', { name: 'Neuen Dauerbeleg anlegen' }), empty = page.getByText(/^(Keine Einträge|Keine Ergebnisse gefunden\.)$/);
  await rows.first().or(button).or(empty).first().waitFor({ timeout: 20_000 }).catch(() => unknown('Liste der Dauerbelege'));
  if (await rows.count() === 0 && await staysEmpty(rows)) return { similar: 0, same: 0 };
  const found = await readGrid(page, () => rows.evaluateAll((all) => all.map((row) => {
    const cell = (field: string) => row.querySelector(`[data-field="${field}"]`)?.textContent.trim() ?? '';
    return { id: row.getAttribute('data-id') ?? '', contact: cell('contact'), name: cell('name'), rhythm: cell('executionInterval'), day: cell('initialExecutionDate'), state: cell('templateStatus') };
  })));
  const similar = found.filter((row) => row.contact === supplier && row.name === label);
  return { similar: similar.length, same: similar.filter((row) => row.rhythm === interval && row.day === german(first) && row.state === 'Entwurf').length };
}

/** Füllt die Maske aus und speichert nichts. Zurück kommt, was danach darin steht. */
async function fill(page: Page, wish: StandingWish & { account?: string }): Promise<{ form: FrameLocator; plan: StandingPlan }> {
  await open(page, `${listPath}/new`);
  const form = page.frameLocator('iframe[src*="voucher-template"]');
  await form.getByText('Kein Bilddokument verwenden').click({ timeout: 20_000 }).catch(() => unknown('Maske für Dauerbelege'));

  const supplier = form.getByLabel('Lieferant', { exact: true });
  await supplier.fill(wish.supplier, { timeout: 10_000 });
  // Zuoberst bietet Lexware an, den Namen als neuen Lieferanten zu speichern.
  const known = form.getByRole('option').filter({ hasNotText: 'Als Lieferant speichern' });
  await known.first().waitFor({ timeout: 8000 }).catch(() => refuse(`„${wish.supplier}“ steht nicht in deinen Kontakten. Leg den Lieferanten bitte erst in Lexware an.`));
  const names = (await known.allInnerTexts()).map(firstLine);
  const exact = names.filter((n) => plain(n) === plain(wish.supplier)), near = exact.length > 0 ? exact : names.filter((n) => plain(n).includes(plain(wish.supplier)));
  if (near.length === 0) refuse(`„${wish.supplier}“ steht nicht in deinen Kontakten. Leg den Lieferanten bitte erst in Lexware an.`);
  if (near.length > 1) refuse(`Zu „${wish.supplier}“ gibt es mehrere Kontakte: ${near.slice(0, 5).join(', ')}. Sag es mir bitte noch einmal mit dem ganzen Namen.`);
  await known.nth(names.indexOf(near[0]!)).click({ timeout: 5000 });
  if (await supplier.inputValue() !== near[0]) unknown('Lieferant');

  const select = (label: string) => form.locator('div[role=combobox]').filter({ visible: true }).and(form.locator(`xpath=//*[label[starts-with(normalize-space(.), "${label}")]]//div[@role="combobox"]`));
  if ((await select('Belegtyp').innerText({ timeout: 5000 })).trim() !== 'Ausgabe') unknown('Belegtyp');
  // So sagt es Belegritter dem Nutzer: Nach dem Aktivieren bucht Lexware die Belege selbst.
  if ((await select('Status Einzelbeleg').innerText({ timeout: 5000 })).trim() !== 'offen') unknown('Status Einzelbeleg');
  await form.getByLabel('Vertragsnummer').fill(`${wish.label} ${wish.first.slice(0, 4)}`);
  const day = form.getByRole('group', { name: 'Erste Ausführung' });
  await day.getByRole('spinbutton').first().click({ timeout: 5000 });
  await page.keyboard.type(german(wish.first).replaceAll('.', ''));
  if (await day.locator('input').inputValue() !== german(wish.first)) unknown('Erste Ausführung');
  if ((await select('Zahlintervall').innerText()).trim() !== wish.interval) {
    await select('Zahlintervall').click({ timeout: 5000 });
    await form.getByRole('option', { name: wish.interval, exact: true }).click({ timeout: 5000 });
  }
  await form.getByLabel('Bezeichnung', { exact: true }).fill(wish.label);

  const account = await chooseAccount(form, wish.account ?? wish.label);
  const tax = select('Steuer');
  if (wish.tax && (await tax.innerText()).trim() !== wish.tax) {
    await tax.click({ timeout: 5000 });
    await form.getByRole('option', { name: wish.tax, exact: true }).click({ timeout: 5000 });
  }
  const amount = form.getByLabel(/^Gesamtbetrag/), plainAmount = euro(wish.cents).replace(/\s?€$/, '');
  await amount.fill(plainAmount.replaceAll('.', ''));
  await page.keyboard.press('Tab');
  if ((await amount.inputValue()).replaceAll('.', '') !== plainAmount.replaceAll('.', '')) unknown('Betrag');
  if ((await select('Zahlintervall').innerText()).trim() !== wish.interval) unknown('Zahlintervall');
  const shownTax = (await tax.innerText()).trim();
  if (!['19%', '7%', 'Keine'].includes(shownTax) || (wish.tax && shownTax !== wish.tax)) unknown('Steuer');
  return { form, plan: { ...wish, supplier: near[0]!, account, tax: shownTax as TaxChoice } };
}

/** Lexware sucht auch in Stichwörtern: „Büromiete“ führt zu „Miete (unbewegliche Wirtschaftsgüter)“. */
async function chooseAccount(form: FrameLocator, wanted: string): Promise<string> {
  const field = form.getByLabel(/^(Konto|Kategorie)$/);
  await field.fill(wanted.replace(/ \(\d+\)$/, ''));
  const options = form.getByRole('option').filter({ hasText: /\(\d+\)/ });
  await options.first().waitFor({ timeout: 8000 }).catch(() => refuse(`Zu „${wanted}“ finde ich keine Kategorie. Sag es mir bitte mit einem anderen Wort.`));
  const found = (await options.allInnerTexts()).map((text) => ({ name: firstLine(text), words: text.split('\n').slice(1).join(', ').split(',').map(plain) }));
  const exact = found.filter(({ name, words }) => name === wanted || words.includes(plain(wanted)));
  const [only, ...more] = exact.length > 0 ? exact : found;
  if (!only || more.length > 0) refuse(`Zu „${wanted}“ passen mehrere Kategorien: ${[only!, ...more].slice(0, 6).map((f) => f.name).join(', ')}. Sag es mir bitte noch einmal mit einem genaueren Wort.`);
  await options.nth(found.indexOf(only!)).click({ timeout: 5000 });
  if (await field.inputValue() !== only!.name) unknown('Kategorie');
  return only!.name;
}

/** Füllt die Maske probeweise aus und verlässt sie, ohne zu speichern. So sieht der Nutzer vor dem Ja, was Lexware daraus macht. */
export async function planStanding(page: Page, wish: StandingWish): Promise<StandingPlan> {
  const { plan } = await fill(page, wish);
  if ((await countSame(page, plan)).similar > 0) refuse(`Einen Dauerbeleg „${plan.label}“ für ${plan.supplier} gibt es schon. Sieh ihn dir bitte in Lexware an.`);
  return plan;
}

/** Legt den Dauerbeleg als Entwurf an. Aktiviert wird er nie, denn erst danach bucht Lexware von selbst. */
export async function draftStanding(page: Page, logbook: Logbook, plan: StandingPlan, trigger: Trigger, today: string, waitMs = 60_000): Promise<Assigned> {
  // Zwischen Vorschlag und Ja können Tage liegen. Einen vergangenen Termin buchte Lexware beim Aktivieren nach.
  if (plan.first <= today) refuse(`Der erste Termin am ${german(plan.first)} liegt nicht mehr in der Zukunft. Sag es mir bitte noch einmal.`);
  if ((await countSame(page, plan)).similar > 0) refuse(`Einen Dauerbeleg „${plan.label}“ für ${plan.supplier} gibt es schon.`);
  // Die Liste hinkt manchmal nach. Solange der erste Versuch ungeklärt ist, geht kein zweiter hinaus.
  if (logbook.unresolvedStanding().some((e) => e.standing.supplier === plan.supplier && e.standing.label === plan.label && recent(e, Date.now()))) refuse('Genau das habe ich eben schon versucht, und es blieb offen, ob es geklappt hat. Sieh bitte in Lexware bei den Dauerbelegen nach.');
  const { form, plan: { supplier, account, tax } } = await fill(page, plan);
  if (supplier !== plan.supplier || account !== plan.account || tax !== plan.tax) refuse('Lexware füllt die Maske inzwischen anders aus als vor deinem Ja.');
  const entry = logbook.intend({ standing: plan, subject: `${plan.supplier}, ${plan.label}, ${euro(plan.cents)}`, trigger, reason: `Kommt ${plan.interval === 'monatlich' || plan.interval.endsWith('jährlich') ? plan.interval : `alle ${plan.interval}`}, zuerst am ${german(plan.first)}.` });
  let result: Assigned;
  try {
    await form.getByRole('button', { name: /^entwurf speichern$/i }).click({ timeout: 10_000 });
    const closed = page.locator('iframe[src*="voucher-template"]').waitFor({ state: 'detached', timeout: 30_000 });
    // Ohne Erfolg bleibt die Maske offen. Ob doch etwas ankam, zeigt die Liste.
    await Promise.race([closed, form.getByText('Dauerbeleg konnte nicht gespeichert werden').or(page.getByText('Dauerbeleg konnte nicht gespeichert werden')).first().waitFor({ timeout: 30_000 })]);
    result = await lookAgain(waitMs, 'Der Entwurf ist bisher nicht zu sehen.', async () => ((await countSame(page, plan)).same === 1 ? { outcome: 'done', detail: '' } : { outcome: 'unclear', detail: 'Der Entwurf steht nicht so in der Liste wie erwartet.' }));
  } catch (error) { result = { outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) }; }
  logbook.conclude(entry, result.outcome, result.detail);
  return result;
}
