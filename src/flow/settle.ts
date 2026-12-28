import { seriesStands } from '../lexware/series.ts';
import type { Page } from 'playwright-core';
import { resolveOpen } from '../lexware/bookVoucher.ts';
import { isGone, type Deletable } from '../lexware/bin.ts';
import { sameName } from '../lexware/editContact.ts';
import { readTransfer } from '../lexware/prepareTransfer.ts';
import type { PublicApi } from '../lexware/publicApi.ts';
import { resolveReminders } from '../lexware/reminder.ts';
import { openDocument, salesPaths } from '../lexware/sendSales.ts';
import { readCash, resolveMovements } from '../lexware/transactions.ts';
import { recent, type AnyEntry, type Logbook, type Outcome, type SalesEntry } from '../storage/logbook.ts';
import { resolveUploads } from './inbox.ts';

export interface Settled { outcome: Outcome; detail: string; /** Der Beleg oder Kontakt, der dabei entstand. */ id?: string }
export interface SettleTools { api: Pick<PublicApi, 'get' | 'download'>; logbook: Logbook; inbox: string; page: () => Promise<Page> }

/** So weit dürfen die Uhren dieses Rechners und von Lexware auseinandergehen. */
const clockSkewMs = 60_000;
const listed: Record<Exclude<SalesEntry['salesKind'], 'series'>, string> = {
  invoice: 'invoice', quotation: 'quotation', orderConfirmation: 'orderconfirmation', deliveryNote: 'deliverynote', creditNote: 'creditnote', downPayment: 'downpaymentinvoice', closing: 'invoice',
};

/**
 * Sieht in Lexware nach, ob eine unterbrochene Änderung noch angekommen ist, und hält es im Logbuch fest. Liest nur und wiederholt nichts.
 * Lexware zeigt manches erst nach Minuten. So lange bleibt offen, was fehlt. Ohne Antwort lässt es sich so nicht klären, und der Nutzer muss selbst nachsehen.
 */
export async function settle(entry: AnyEntry, tools: SettleTools, now = Date.now()): Promise<Settled | undefined> {
  const { api, logbook, inbox, page } = tools, { id } = entry;
  if ('voucherId' in entry) await resolveOpen(api, logbook, now);
  else if ('place' in entry || 'transaction' in entry || 'released' in entry || 'hidden' in entry) await resolveMovements(await page(), logbook, now);
  else if ('invoiceId' in entry) await resolveReminders(api, logbook, now);
  else if ('sha256' in entry) await resolveUploads({ folder: inbox, api, logbook }, () => new Date(now));
  else {
    const found = await arrived(entry, tools);
    if (found === undefined) return undefined;
    const { there, ...made } = found, result: Settled = there ? { outcome: 'done', detail: 'Nachträglich geprüft.', ...made } : { outcome: recent(entry, now) ? 'unclear' : 'failed', detail: 'Nachträglich geprüft. In Lexware ist davon nichts zu sehen.' };
    if (result.outcome !== 'unclear') logbook.conclude(id, result.outcome, result.detail);
    return result;
  }
  const { outcome = 'unclear', detail = '' } = logbook.entry(id) ?? {};
  return { outcome, detail };
}

async function arrived(entry: AnyEntry, { api, page, logbook }: SettleTools): Promise<{ there: boolean; id?: string } | undefined> {
  if ('cashCancelled' in entry) return { there: !(await readCash(await page())).some((r) => r.id === entry.cashCancelled.id) };
  if ('deleted' in entry) return { there: await isGone(api, { id: entry.deleted.id, kind: entry.deleted.kind as Deletable }) };
  if ('finished' in entry) return { there: await statusOf(api, entry.finished.kind, entry.finished.id) !== 'draft' };
  if ('draftChange' in entry) {
    const { id, kind, version, grossCents } = entry.draftChange, now = await api.get<{ version: number; totalPrice: { totalGrossAmount: number } }>(`/${salesPaths[kind]}/${encodeURIComponent(id)}`);
    if (now.version === version) return { there: false };
    // Gespeichert wurde etwas. Mit einer anderen Summe war es nicht diese Änderung.
    return Math.round(now.totalPrice.totalGrossAmount * 100) === grossCents ? { there: true } : undefined;
  }
  if ('seriesChange' in entry) return { there: await seriesStands(api, entry.seriesChange) };
  if ('marked' in entry) return { there: await statusOf(api, 'quotation', entry.marked.id) === entry.marked.as };
  if ('cancelled' in entry) return { there: await statusOf(api, 'invoice', entry.cancelled.id) === 'voided' };
  if ('archiving' in entry) {
    const { archived } = await api.get<{ archived: boolean }>(`/contacts/${encodeURIComponent(entry.archiving.id)}`);
    return { there: archived === (entry.back !== true) };
  }
  if ('contactEdit' in entry) {
    const { id, name, version } = entry.contactEdit;
    if (id === undefined) { const made = await sameName(api, name); return { there: made !== undefined, ...(made ? { id: made.id } : {}) }; }
    return version === undefined ? undefined : { there: (await api.get<{ version: number }>(`/contacts/${encodeURIComponent(id)}`)).version > version, id };
  }
  if ('salesKind' in entry) return madeSince(api, logbook, entry);
  if ('preparedFor' in entry) return { there: (await readTransfer(await page(), entry.preparedFor, entry.transfer)).outcome === 'done' };
  if ('mail' in entry) {
    const { id, kind, before } = entry.mail;
    return kind === 'complaint' || before === undefined ? undefined : { there: (await openDocument(await page(), { id, kind })).length > before };
  }
  return undefined;
}

const statusOf = async (api: SettleTools['api'], kind: string, id: string): Promise<string> => (await api.get<{ voucherStatus: string }>(`/${salesPaths[kind as keyof typeof salesPaths]}/${encodeURIComponent(id)}`)).voucherStatus;

/**
 * Lexware gibt neuen Belegen keine Kennung mit, die Belegritter vorher wüsste. Kunde, Summe und Zeitpunkt sagen es trotzdem, solange es nur einen solchen gibt.
 * Was zu anderen, gelungenen Einträgen im Logbuch gehört, zählt nicht mit. Steht danach noch einer mit anderer Summe da, bleibt es offen.
 */
async function madeSince(api: SettleTools['api'], logbook: Logbook, { id: own, salesKind, contactId, grossCents, at }: SalesEntry): Promise<{ there: boolean; id?: string } | undefined> {
  if (salesKind === 'series' || contactId === '') return undefined;
  const { content } = await api.get<{ content: { id: string; contactId?: string; totalAmount?: number; createdDate: string }[] }>(`/voucherlist?voucherType=${listed[salesKind]}&voucherStatus=any&size=100&sort=createdDate,DESC`);
  const since = Date.parse(at) - clockSkewMs, sameSum = (cents: number) => salesKind === 'deliveryNote' || cents === grossCents;
  const made = content.filter((v) => v.contactId === contactId && Date.parse(v.createdDate) >= since), all = made.filter((v) => sameSum(Math.round((v.totalAmount ?? 0) * 100)));
  const others = logbook.list().filter((e): e is SalesEntry => 'salesKind' in e && e.id !== own && e.outcome === 'done' && listed[e.salesKind as keyof typeof listed] === listed[salesKind] && e.contactId === contactId && Date.parse(e.at) >= since);
  // Die neuesten stehen vorn. Was davor entstand, gehört zu den anderen Einträgen.
  const fits = all.slice(0, Math.max(0, all.length - others.filter((e) => sameSum(e.grossCents)).length));
  if (fits.length === 0 && made.length > others.length) return undefined;
  return fits.length > 1 ? undefined : { there: fits.length === 1, ...(fits[0] ? { id: fits[0].id } : {}) };
}
