import { answered, appears } from './loading.ts';
import { setTimeout as sleep } from 'node:timers/promises';
import type { FrameLocator, Locator, Page } from 'playwright-core';
import { dayOf, german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { NeverPressed } from '../core/neverPress.ts';
import type { Transfer } from '../core/transfer.ts';
import { explain } from '../core/words.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import type { PublicApi } from './publicApi.ts';
import { openLexware, unknown, type Assigned } from './transactions.ts';

/** Eine Überweisung zu einem Beleg, so wie der Nutzer sie gesehen hat oder seine Regel sie verlangt. */
export interface TransferOrder { voucherId: string; supplier: string; number?: string; transfer: Transfer }

/** Der Kasten am Beleg, sobald es dazu eine Überweisung gibt, vorbereitet oder schon übermittelt. */
const existing = (form: FrameLocator) => form.getByRole('region', { name: 'Überweisungen' });
/** Steht hier, sobald Lexware eine passende Abbuchung gefunden hat. Den Knopf für die Überweisung blendet es dann aus, auch noch nach dem Öffnen des Belegs. */
const suggested = (form: FrameLocator) => form.getByText('Zuordnungsvorschlag', { exact: true });
/** Dieser eine Beleg bekommt keine Überweisung. Mit den anderen geht es weiter. */
class NotPrepared extends Error {}
const refuse = (why: string): never => { throw new NotPrepared(`Nicht vorbereitet: ${why}`); };
const compact = (text: string) => text.replace(/\s/g, '');

/** Je Beleg höchstens eine Überweisung, auch wenn offen blieb, ob die erste ankam: Zwei vorbereitete sähen für den Nutzer beide richtig aus. */
export function preparedBefore(logbook: Logbook): Map<string, string> {
  return new Map(logbook.transfers().filter((e) => e.outcome !== 'failed').map((e) => [e.preparedFor, e.outcome === 'done'
    ? `Die Überweisung habe ich am ${german(dayOf(e.at))} schon vorbereitet.`
    : `Am ${german(dayOf(e.at))} wollte ich die Überweisung vorbereiten und weiß nicht, ob es geklappt hat. Sieh bitte in Lexware am Beleg nach.`]));
}

/** Öffnet den Beleg. Die Maske liegt in einem eigenen Rahmen. */
async function openVoucher(page: Page, voucherId: string): Promise<FrameLocator> {
  // Zwischen zwei Belegen ändert sich nur der Teil hinter dem „#“, dann lüde der Browser nichts neu.
  await page.goto('about:blank');
  // Auch die Seite um die Maske herum fragt danach. Es zählt nur die Auskunft, aus der die Maske zeichnet.
  const transfers = answered(page, (url, r) => url.pathname.endsWith(`/bankTransfers/voucher/${voucherId}`) && r.frame() !== page.mainFrame());
  await openLexware(page, `/permalink/vouchers/edit/${encodeURIComponent(voucherId)}`);
  const form = page.frameLocator('iframe[src*="voucher-editor"]');
  await form.getByTestId('pay').or(existing(form)).or(suggested(form)).first().waitFor({ timeout: 30_000 }).catch(() => unknown('Knopf „Überweisung vorbereiten“ am Beleg'));
  // Eine vorhandene Überweisung kann noch nach dem Knopf erscheinen. Zu früh gelesen, entstünde eine zweite.
  await transfers.catch(() => unknown('Auskunft über vorhandene Überweisungen'));
  return form;
}

/** Lexware füllt die Felder selbst vor, auch noch nach dem Öffnen. Was schon stimmt, bleibt unberührt, alles andere tippt er ein und liest es zurück. */
async function enter(field: Locator, value: string, same: (shown: string) => boolean, what: string): Promise<void> {
  for (let i = 0; i < 5; i++) {
    if (same(await field.inputValue({ timeout: 10_000 }))) return;
    await field.fill('', { timeout: 10_000 });
    await field.fill(value, { timeout: 10_000 });
    await field.press('Tab');
    await sleep(400);
  }
  unknown(what);
}

/**
 * Bereitet die Überweisung zu einem Beleg vor, so wie der Nutzer es von Hand täte: am Beleg, als Vorlage gespeichert.
 * An die Bank geht nichts. „Jetzt übermitteln“ steht in derselben Maske und wird nie gedrückt.
 */
export async function prepareTransfer(page: Page, api: Pick<PublicApi, 'get'>, logbook: Logbook, { voucherId, supplier, number, transfer }: TransferOrder, trigger: Trigger, reason: string): Promise<Assigned> {
  const before = preparedBefore(logbook).get(voucherId);
  if (before) refuse(before);
  const { voucherStatus } = await api.get<{ voucherStatus: string }>(`/vouchers/${voucherId}`);
  if (!['open', 'overdue'].includes(voucherStatus)) refuse('Der Beleg ist in Lexware nicht mehr offen.');

  const form = await openVoucher(page, voucherId);
  if (await appears(existing(form), 500)) refuse('Zu diesem Beleg gibt es in Lexware schon eine Überweisung.');
  const notPaidYet = async () => { if (await suggested(form).count() > 0) refuse('Lexware hat zu diesem Beleg schon eine passende Abbuchung gefunden. Er ist wahrscheinlich bezahlt.'); };
  await notPaidYet();
  await form.getByTestId('pay').click({ timeout: 10_000 }).catch(async (error: unknown) => { await notPaidYet(); throw error; });
  const save = form.getByRole('button', { name: /^überweisung speichern$/i });
  await save.waitFor({ timeout: 15_000 }).catch(() => unknown('Maske „Überweisung vorbereiten“'));

  const amount = euro(transfer.cents).replace(/\s?€$/, '').replaceAll('.', '');
  const fields = [
    { what: 'Empfänger', field: form.getByRole('combobox', { name: 'Name oder Kontoinhaber' }), value: transfer.recipient, same: (v: string) => v === transfer.recipient },
    { what: 'IBAN', field: form.getByRole('combobox', { name: 'IBAN', exact: true }), value: transfer.iban, same: (v: string) => compact(v) === transfer.iban },
    { what: 'Verwendungszweck', field: form.getByRole('textbox', { name: 'Verwendungszweck' }), value: transfer.purpose, same: (v: string) => v === transfer.purpose },
    { what: 'Betrag', field: form.getByRole('textbox', { name: 'Betrag in EUR' }), value: amount, same: (v: string) => v.replaceAll('.', '') === amount },
  ];
  const wrong = async () => { for (const f of fields) if (!f.same(await f.field.inputValue())) return f; return undefined; };
  const iban = fields[1]!;
  for (let i = 0; ; i++) {
    // Beim ersten Mal immer neu eintippen, auch wenn sie schon stimmt: Nur dann schlägt Lexware sie nach.
    if (i === 0) await iban.field.fill('', { timeout: 10_000 });
    const checked = iban.same(await iban.field.inputValue()) ? undefined : answered(page, (url) => url.pathname.endsWith('/bankInfos') && compact(url.searchParams.get('searchTerm') ?? '') === transfer.iban);
    for (const f of fields) await enter(f.field, f.value, f.same, f.what);
    // Die Warnung kommt erst, wenn Lexware die IBAN nachgeschlagen hat.
    await checked?.catch(() => unknown('Auskunft zur IBAN'));
    if (await appears(form.getByText(/Lexware Gefahrenabwehr/))) refuse(`Lexware warnt vor der IBAN von ${supplier}. Frag bitte unter einer bekannten Telefonnummer nach, bevor du überweist.`);
    await notPaidYet();
    const changed = await wrong();
    if (!changed) break;
    if (i === 2) unknown(changed.what);
  }

  const entry = logbook.intend({ preparedFor: voucherId, transfer, subject: `${supplier}${number ? `, Nr. ${number}` : ''}, ${euro(transfer.cents)}`, trigger, reason });
  let result: Assigned;
  try {
    await save.click({ timeout: 10_000 });
    // Je nach Einstellung zeigt Lexware danach eine Erklärung mit „Fertig“ oder schließt die Maske.
    const saved = form.getByRole('button', { name: 'Fertig' }).or(existing(form)).first(), failed = form.getByText('Die Überweisungsvorlage konnte nicht gespeichert werden').first();
    await saved.or(failed).first().waitFor({ timeout: 30_000 });
    result = await failed.isVisible() ? { outcome: 'failed', detail: 'Lexware konnte die Überweisung nicht speichern.' } : await readTransfer(page, voucherId, transfer);
  } catch (error) { result = { outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) }; }
  return logbook.finish(entry, result);
}

/** Was am Beleg steht, zählt, nicht die Erfolgsmeldung. Die IBAN zeigt Lexware dort nicht, sie ist direkt vor dem Speichern geprüft. */
export async function readTransfer(page: Page, voucherId: string, { purpose, cents }: Transfer): Promise<Assigned> {
  const box = existing(await openVoucher(page, voucherId));
  if (!await appears(box, 10_000)) return { outcome: 'unclear', detail: 'Am Beleg ist die Überweisung bisher nicht zu sehen.' };
  await box.getByText(/€/).first().waitFor({ timeout: 10_000 }).catch(() => {});
  const shown = compact(await box.innerText());
  return shown.includes(compact(purpose)) && shown.includes(compact(euro(cents))) && /vorbereitet/.test(shown)
    ? { outcome: 'done', detail: '' } : { outcome: 'unclear', detail: 'Am Beleg steht eine andere Überweisung als bestätigt.' };
}

export interface TransferJob { order: TransferOrder; trigger: Trigger; reason: string }

/** Eine Überweisung nach der anderen. Was sich bei einem Beleg nicht vorbereiten lässt, hält die übrigen nicht auf, ein unklarer Ausgang schon. */
export async function prepareEach(page: Page, api: Pick<PublicApi, 'get'>, logbook: Logbook, jobs: TransferJob[], mayContinue: () => void, tell: (order: TransferOrder, result: Assigned) => void): Promise<void> {
  for (const { order, trigger, reason } of jobs) {
    mayContinue();
    const result = await prepareTransfer(page, api, logbook, order, trigger, reason).catch((error: unknown): Assigned => {
      if (error instanceof NotPrepared) return { outcome: 'failed', detail: error.message };
      throw error;
    });
    tell(order, result);
    if (result.outcome === 'unclear') return;
  }
}
