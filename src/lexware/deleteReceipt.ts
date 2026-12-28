import type { Page } from 'playwright-core';
import { german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import type { ReceiptCard, ReceiptPair } from '../core/doubledReceipts.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import { deleteDocument } from './bin.ts';
import type { PublicApi } from './publicApi.ts';
import type { Assigned } from './transactions.ts';

type Api = Pick<PublicApi, 'get'>;
interface Voucher { voucherStatus: string; voucherNumber?: string; version: number; totalGrossAmount?: number; files?: string[] }
/** Ein doppelter Beleg, wie der Nutzer ihn vor dem Ja sieht. `number` ist die Nummer, die Lexware kennt. */
export interface DoubledReceipt extends ReceiptPair { number: string; version: number; /** Das andere Stück ist der bessere Nachweis. */ no?: string }

const read = (api: Api, { id }: ReceiptCard) => api.get<Voucher>(`/vouchers/${encodeURIComponent(id)}`);
export const receiptLine = ({ names, number, date, grossCents }: ReceiptCard) => [names[0], number && `Nr. ${number}`, date && german(date), euro(grossCents)].filter(Boolean).join(', ');

/** Sieht beide Stücke in Lexware nach. Ein Beleg ist ein Nachweis: Hängt nur am doppelten ein Belegbild, darf gerade der nicht weg. */
export async function viewDoubled(api: Api, pair: ReceiptPair): Promise<DoubledReceipt> {
  const drop = await read(api, pair.drop), keep = await read(api, pair.keep), images = (v: Voucher) => v.files?.length ?? 0;
  // Die Belegliste nennt einen offenen Beleg nach der Frist überfällig, der Beleg selbst nicht.
  const plainly = (status: string) => (status === 'overdue' ? 'open' : status);
  const no = plainly(drop.voucherStatus) !== plainly(pair.drop.status) ? 'Er hat sich in Lexware gerade geändert. Versuch es bitte gleich noch einmal.'
    : keep.voucherStatus === 'voided' ? 'Der andere Beleg ist storniert.'
    : images(keep) < images(drop) ? 'Am anderen Beleg hängt in Lexware weniger, vielleicht fehlt dort das Belegbild. Sieh dir bitte beide an.' : undefined;
  return { ...pair, number: drop.voucherNumber ?? '', version: drop.version, ...(no ? { no } : {}) };
}

/** Löscht das doppelte Stück endgültig, solange das andere noch da ist. */
export async function deleteReceipt(page: Page, api: Api, logbook: Logbook, shown: DoubledReceipt, trigger: Trigger & { kind: 'user' }, { waitMs = 60_000 } = {}): Promise<Assigned> {
  const { drop, keep, number, version } = shown;
  const unchanged = async () => {
    const now = await viewDoubled(api, shown);
    if (now.no || now.version !== version || now.number !== number) throw new Error(`Nicht gelöscht: ${now.no ?? 'Der Beleg hat sich in Lexware inzwischen geändert. Sag es mir bitte noch einmal.'}`);
  };
  return deleteDocument(page, api, logbook, { id: drop.id, kind: 'receipt', number }, unchanged, { deleted: { id: drop.id, kind: 'receipt', number, lines: [`Geblieben ist ${receiptLine(keep)}`] }, subject: receiptLine(drop), trigger, reason: 'Doppelt vorhanden, von dir bestätigt.' }, waitMs);
}
