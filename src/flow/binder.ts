import { randomUUID } from 'node:crypto';
import { lstat, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Entry } from '../core/books.ts';
import { categoryWords } from '../core/catalog.ts';
import { german } from '../core/day.ts';
import { containsName, plain } from '../core/rules.ts';
import { isXml } from '../documents/xmlText.ts';
import { LexwareError, type PublicApi } from '../lexware/publicApi.ts';
import { readEntries } from '../lexware/readBooks.ts';
import { safeName } from './inbox.ts';

/** Welche Ausgaben in die Mappe sollen. Monate als JJJJ-MM, beide eingeschlossen. */
export interface BinderWish { from: string; to: string; category?: string | undefined; supplier?: string | undefined }
export interface Binder { folder: string; count: number; grossCents: number; /** Belege, zu denen in Lexware mindestens eine Datei fehlt. */ withoutFile: string[]; /** Noch nicht gebuchte Belege des Zeitraums. Sie haben keine Kategorie und fehlen in der Mappe. */ unchecked: number }

export const binderFolder = 'mappen';

interface Voucher { taxType: string; totalTaxAmount?: number; files: string[]; voucherItems: { amount: number; taxAmount: number; categoryId: string }[] }
interface Line { entry: Entry; sign: number; categories: string[]; matchingCents: number; taxCents: number; files: string[] }

const cents = (euros: number) => Math.round(euros * 100);
const number = (value: number) => (value / 100).toFixed(2).replace('.', ',');

/** Namen auf Belegen kommen von Fremden. Was eine Tabelle als Formel ausführen könnte, bekommt ein Hochkomma davor. */
const cell = (text: string) => `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;

function ending(file: Uint8Array): string {
  const starts = (...bytes: number[]) => bytes.every((b, i) => file[i] === b);
  return starts(0x25, 0x50, 0x44, 0x46) ? '.pdf' : starts(0xff, 0xd8, 0xff) ? '.jpg' : starts(0x89, 0x50, 0x4e, 0x47) ? '.png' : isXml(file) ? '.xml' : '.bin';
}

/**
 * Sammelt gebuchte Ausgaben samt Dateien in einem neuen Ordner, dazu eine Übersicht als Tabelle. In Lexware wird nur gelesen.
 * Der Ordner erscheint erst, wenn er vollständig ist: Eine halbe Mappe sähe aus wie eine ganze.
 */
export async function collectBinder(api: Pick<PublicApi, 'get' | 'download'>, root: string, wish: BinderWish, mayContinue: () => void = () => {}): Promise<Binder> {
  const names = new Map((await api.get<{ id: string; name: string }[]>('/posting-categories')).map((c) => [c.id, c.name]));
  const named = (text: string) => new Set([...names].filter(([, name]) => plain(name).includes(plain(text))).map(([id]) => id));
  let wanted = wish.category ? named(wish.category) : undefined;
  // „Tankbelege“ sagt jeder, in Lexware heißt die Kategorie „Kraftstoff/Ladestrom“.
  const meant = wanted?.size === 0 ? categoryWords.find(([pattern]) => pattern.test(wish.category!))?.[1] : undefined;
  if (meant) wanted = named(meant);
  if (wanted && wanted.size === 0) throw new Error(`Eine Kategorie „${wish.category}“ gibt es in Lexware nicht. Schreib sie bitte so, wie sie dort heißt.`);

  const inPeriod = (await readEntries(api)).filter((e) => ['purchaseinvoice', 'purchasecreditnote'].includes(e.type) && e.date && e.date.slice(0, 7) >= wish.from && e.date.slice(0, 7) <= wish.to
    && (!wish.supplier || containsName(e.name, wish.supplier)));
  const lines: Line[] = [];
  for (const entry of inPeriod.filter((e) => !['unchecked', 'draft', 'voided', 'blank'].includes(e.status)).sort((a, b) => a.date!.localeCompare(b.date!))) {
    mayContinue();
    const { taxType, totalTaxAmount, voucherItems, files } = await api.get<Voucher>(`/vouchers/${entry.id}`);
    const matching = voucherItems.filter((i) => !wanted || wanted.has(i.categoryId));
    if (matching.length === 0) continue;
    const sign = entry.type === 'purchasecreditnote' ? -1 : 1;
    lines.push({
      entry, sign, files, categories: [...new Set(voucherItems.map((i) => names.get(i.categoryId) ?? 'Unbekannt'))], taxCents: sign * cents(totalTaxAmount ?? 0),
      matchingCents: sign * matching.reduce((sum, i) => sum + cents(i.amount) + (taxType === 'net' ? cents(i.taxAmount) : 0), 0),
    });
  }
  const unchecked = inPeriod.filter((e) => e.status === 'unchecked').length;
  if (lines.length === 0) throw new Error(`Dazu finde ich keine gebuchten Belege.${unchecked > 0 ? ` ${unchecked} aus dieser Zeit ${unchecked === 1 ? 'ist' : 'sind'} noch nicht gebucht.` : ''}`);

  const part = join(root, `.${randomUUID()}`);
  await mkdir(part, { recursive: true });
  try {
    const withoutFile: string[] = [];
    const rows = [['Nr.', 'Datum', 'Lieferant', 'Belegnummer', 'Betrag brutto', 'davon Umsatzsteuer', 'Betrag in der gesuchten Kategorie', 'Kategorien', 'Dateien'].map(cell).join(';')];
    for (const [i, { entry, sign, categories, matchingCents, taxCents, files }] of lines.entries()) {
      const no = String(i + 1).padStart(3, '0');
      const stored: string[] = [];
      for (const [n, id] of files.entries()) {
        mayContinue();
        try {
          const content = await api.download(id);
          const name = safeName(`${[no, entry.date, entry.name, entry.number].filter(Boolean).join(' ').replaceAll(/[/\\]/g, '-').slice(0, 100)}${files.length > 1 ? ` ${n + 1}` : ''}${ending(content)}`);
          await writeFile(join(part, name), content, { flag: 'wx' });
          stored.push(name);
        } catch (error) { if (!(error instanceof LexwareError && error.status === 404)) throw error; }
      }
      if (stored.length === 0 || stored.length < files.length) withoutFile.push([entry.name || 'Ohne Namen', entry.number, german(entry.date!)].filter(Boolean).join(', '));
      rows.push([no, german(entry.date!), entry.name, entry.number ?? '', number(sign * entry.grossCents), number(taxCents), number(matchingCents), categories.join(', '), stored.join(', ') || 'keine Datei'].map((v, col) => (col >= 4 && col <= 6 ? v : cell(v))).join(';'));
    }
    // Mit dieser Kennung am Anfang zeigt Excel die Umlaute richtig an.
    await writeFile(join(part, 'Übersicht.csv'), `\ufeff${rows.join('\r\n')}\r\n`);
    const title = safeName(['Belege', wish.from === wish.to ? wish.from : `${wish.from} bis ${wish.to}`, wish.category, wish.supplier].filter(Boolean).join(' ').replaceAll(/[/\\]/g, '-'));
    const folder = await place(part, join(root, title));
    return { folder, count: lines.length, grossCents: lines.reduce((sum, l) => sum + l.matchingCents, 0), withoutFile, unchecked };
  } catch (error) {
    await rm(part, { recursive: true, force: true });
    throw error;
  }
}

/** Eine frühere Mappe gleichen Namens bleibt unberührt. */
async function place(part: string, wanted: string): Promise<string> {
  for (let n = 1; ; n++) {
    const target = n === 1 ? wanted : `${wanted} (${n})`;
    if (await lstat(target).then(() => true, (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return false; throw error; })) continue;
    await rename(part, target);
    return target;
  }
}
