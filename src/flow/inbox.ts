import { explain } from '../core/words.ts';
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { access, copyFile, lstat, mkdir, open, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { splitInvoices } from '../core/eInvoice.ts';
import { xmlText } from '../documents/xmlText.ts';
import { certainlyNot, type PublicApi } from '../lexware/publicApi.ts';
import { readCreatedSince } from '../lexware/readBooks.ts';
import { dayOf } from '../core/day.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';

/** Hier landet, was in Lexware angekommen ist. Gelöscht wird nie etwas. */
export const doneFolder = 'erledigt';
/** Daran erkennt der Belegritter seinen eigenen Ordner wieder. Einen Unterordner „erledigt“ hat auch mancher Nutzer. */
const marker = '.belegritter';
const mark = async (folder: string): Promise<void> => (await open(join(folder, marker), 'a')).close();
/** Mehr nimmt Lexware nicht an. */
export const maxFileBytes = 5_000_000;
/** So lange kann die Belegliste von Lexware einem neuen Beleg hinterherhinken, mit Reserve. */
const settleMs = 120_000;
/** So weit darf die Uhr dieses Rechners nachgehen oder vorgehen. */
export const clockSkewMs = 3_600_000;

/** So lange nach dem letzten Schreiben kann eine Datei ohne ihr Ende noch unterwegs sein, etwa vom Scanner. Später gilt sie, wie sie ist. */
const growingMs = 120_000;

/** `ends` steht am Schluss jeder fertigen Datei, manchmal gefolgt von etwas Leerraum. */
const kinds: { ending: RegExp; type: string; starts: number[]; ends: number[] }[] = [
  { ending: /\.pdf$/i, type: 'application/pdf', starts: [0x25, 0x50, 0x44, 0x46], ends: [...Buffer.from('%%EOF')] },
  { ending: /\.jpe?g$/i, type: 'image/jpeg', starts: [0xff, 0xd8, 0xff], ends: [0xff, 0xd9] },
  { ending: /\.png$/i, type: 'image/png', starts: [0x89, 0x50, 0x4e, 0x47], ends: [...Buffer.from('IEND')] },
];

export type Brought = { name: string; did: 'uploaded'; voucherId: string } | { name: string; did: 'known'; /** Der Tag, an dem die Datei schon hochgeladen wurde. */ since: string } | { name: string; did: 'refused' | 'unclear'; why: string };

const hash = (content: Uint8Array) => createHash('sha256').update(content).digest('hex');

/** Warum eine Datei nicht zu Lexware kann, oder ihr Typ. */
export function checkFile(name: string, content: Uint8Array): { type: string } | { why: string } {
  const kind = kinds.find((k) => k.ending.test(name));
  if (!kind && !/\.xml$/i.test(name)) return { why: 'Lexware nimmt nur PDF, JPG, PNG und E-Rechnungen als XML an. Speichere den Beleg bitte in einem dieser Formate.' };
  if (content.length > maxFileBytes) return { why: 'Die Datei ist größer als 5 MB. Mehr nimmt Lexware nicht an.' };
  if (!kind) return splitInvoices(xmlText(content)).invoices.length === 1 ? { type: 'application/xml' } : { why: 'Diese XML-Datei ist keine E-Rechnung, die der Belegritter kennt.' };
  if (!kind.starts.every((byte, i) => content[i] === byte)) return { why: 'Die Datei ist beschädigt oder etwas anderes, als ihre Endung sagt.' };
  return { type: kind.type };
}

/** Ob ein anderes Programm die Datei vermutlich noch schreibt. */
function isGrowing(name: string, content: Uint8Array, changedMs: number): boolean {
  const kind = kinds.find((k) => k.ending.test(name));
  if (!kind || Date.now() - changedMs > growingMs) return false;
  return Buffer.from(content.subarray(-4096)).lastIndexOf(Buffer.from(kind.ends)) < 0;
}

/** Der Belegordner in dem, was der Nutzer ausgesucht hat. Liegt dort schon anderes, bekommt er einen eigenen darin, denn alles im Belegordner geht zu Lexware. */
export async function folderIn(chosen: string): Promise<string> {
  const names = await readdir(chosen), inside = names.filter((name) => !/^[.~]|^(desktop\.ini|thumbs\.db)$/i.test(name));
  const folder = inside.length === 0 || names.includes(marker) ? chosen : join(chosen, 'Belegritter');
  await mkdir(folder, { recursive: true });
  await access(folder, constants.W_OK).catch(() => { throw new Error('In diesen Ordner darf ich nichts schreiben. Nimm bitte einen anderen.'); });
  await mark(folder);
  return folder;
}

/** Die Dateien im Ordner, die noch auf den Weg zu Lexware warten. Unsichtbare und Verweise zählen nicht. */
export async function waitingFiles(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return []; throw error; });
  return entries.filter((e) => e.isFile() && !/^[.~]|^(desktop\.ini|thumbs\.db)$/i.test(e.name)).map((e) => e.name).sort();
}

/** Legt eine Datei in den Ordner, ohne je eine vorhandene zu überschreiben. */
export async function putIntoInbox(folder: string, name: string, content: Uint8Array): Promise<string> {
  // Erst unsichtbar schreiben, damit nie eine halbe Datei hochgeladen wird.
  const part = join(folder, `.${randomUUID()}`);
  await mkdir(folder, { recursive: true });
  await writeFile(part, content, { flag: 'wx' });
  return moveInto(part, folder, safeName(name));
}

/** Der reine Dateiname, ohne Zeichen, mit denen ein Betriebssystem nicht zurechtkommt. */
export function safeName(name: string): string {
  const clean = basename(name.replaceAll('\\', '/')).normalize('NFC').replace(/[\p{Cc}<>:"|?*]/gu, '_').replace(/^[.~]+/, '').trim();
  const ending = extname(clean);
  return `${clean.slice(0, clean.length - ending.length).slice(0, 120) || 'Beleg'}${ending}`;
}

async function moveInto(from: string, folder: string, name: string): Promise<string> {
  const ending = extname(name);
  for (let n = 1; ; n++) {
    const free = n === 1 ? name : `${name.slice(0, name.length - ending.length)} (${n})${ending}`;
    try {
      // Kopieren und dann entfernen, denn Umbenennen überschriebe eine gleichnamige Datei.
      await copyFile(from, join(folder, free), constants.COPYFILE_EXCL);
      // Unter Windows lässt sich nicht löschen, was ein Programm offen hat. Dann soll auch keine zweite Datei entstehen.
      await unlink(from).catch(async (error: unknown) => { await unlink(join(folder, free)); throw error; });
      return free;
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  }
}

/**
 * Bringt die Belege aus dem Ordner zu Lexware, jeden genau einmal: Das Logbuch kennt den Fingerabdruck jeder Datei, die schon dort ist.
 * Was angekommen ist, wandert nach „erledigt“. Alles andere bleibt liegen, mit einem Grund.
 */
export async function bringIn({ folder, api, logbook, trigger = { kind: 'user', device: 'desktop' } }: { folder: string; api: Pick<PublicApi, 'upload'>; logbook: Logbook; trigger?: Trigger }, { report = () => {}, mayContinue = () => {} }: { report?: (b: Brought) => void; mayContinue?: () => void } = {}): Promise<Brought[]> {
  const results: Brought[] = [];
  const tell = (b: Brought) => { results.push(b); report(b); };
  const done = join(folder, doneFolder);
  for (const name of await waitingFiles(folder)) {
    mayContinue();
    const path = join(folder, name);
    // Eine riesige Datei gar nicht erst einlesen.
    const stats = await lstat(path);
    if (stats.size > maxFileBytes) { tell({ name, did: 'refused', why: 'Die Datei ist größer als 5 MB. Mehr nimmt Lexware nicht an.' }); continue; }
    const content = new Uint8Array(await readFile(path));
    if (isGrowing(name, content, stats.mtimeMs)) { tell({ name, did: 'refused', why: 'Die Datei ist noch nicht vollständig. Vermutlich wird sie gerade erst geschrieben. Ich nehme sie beim nächsten Mal mit.' }); continue; }
    const checked = checkFile(name, content);
    if ('why' in checked) { tell({ name, did: 'refused', why: checked.why }); continue; }
    const sha256 = hash(content);
    await mkdir(done, { recursive: true });
    await access(done, constants.W_OK);
    await mark(folder);
    /** Räumt genau die gelesene Datei weg. Hat sie inzwischen jemand geändert, ist es ein neuer Beleg. */
    const putAway = async (): Promise<boolean> => {
      const now = await lstat(path);
      if (now.size !== stats.size || now.mtimeMs !== stats.mtimeMs) return true;
      return moveInto(path, done, name).then(() => true, (error: unknown) => { if (['EBUSY', 'EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) return false; throw error; });
    };
    const before = logbook.uploads().filter((u) => u.sha256 === sha256).at(-1);
    if (before?.outcome === 'done') {
      tell(await putAway() ? { name, did: 'known', since: dayOf(new Date(before.at)) } : { name, did: 'refused', why: 'Dieser Beleg ist schon in Lexware, aber die Datei ist noch in einem anderen Programm offen. Schließ sie dort bitte, dann räume ich sie weg.' });
      continue;
    }
    if (before && before.outcome !== 'failed') { tell({ name, did: 'unclear', why: 'Beim letzten Hochladen brach die Verbindung ab. Sieh bitte in Lexware nach: Ist der Beleg dort, nimm die Datei aus dem Ordner. Fehlt er, lade ihn dort von Hand hoch.' }); continue; }
    const id = logbook.intend({ file: name, sha256, subject: name, trigger, reason: 'Der Beleg lag in deinem Ordner.' });
    let voucherId: string;
    try {
      ({ voucherId } = await api.upload(content, name, checked.type));
      logbook.conclude(id, 'done');
    } catch (error) {
      const why = explain(error);
      // Eine Absage ist eindeutig. Bricht die Verbindung ab, kann der Beleg trotzdem angekommen sein.
      const refused = certainlyNot(error);
      const { outcome } = await logbook.finish(id, { outcome: refused ? 'failed' : 'unclear', detail: why });
      if (outcome === 'done') {
        await putAway();
        tell({ name, did: 'known', since: dayOf() });
      } else tell({ name, did: outcome === 'failed' ? 'refused' : 'unclear', why });
      continue;
    }
    await putAway();
    tell({ name, did: 'uploaded', voucherId });
  }
  return results;
}

/** PDF bleibt in Lexware unverändert und ist an seinem Inhalt wiederzuerkennen. Bilder kodiert Lexware neu, vielleicht auch in einem anderen Format, und für XML ist nicht gesichert, dass es unverändert bleibt. */
function trace(content: Uint8Array): { kind: string; key?: string } {
  const kind = kinds.find((k) => k.starts.every((byte, i) => content[i] === byte))?.type ?? 'unbekannt';
  return kind.startsWith('image/') ? { kind: 'image' } : { kind, key: hash(content) };
}

/**
 * Klärt nach einem Abbruch, ob ein Beleg angekommen ist, der noch im Ordner liegt. Liest in Lexware nur.
 * Kam zur selben Zeit ein Bild an, das es sein könnte, bleibt es offen: Ein falsches Ja verlöre den Beleg, ein falsches Nein brächte ihn doppelt in die Bücher.
 */
export async function resolveUploads({ folder, api, logbook }: { folder: string; api: Pick<PublicApi, 'get' | 'download'>; logbook: Logbook }, now: () => Date = () => new Date()): Promise<void> {
  const unresolved = logbook.unresolvedUploads();
  if (unresolved.length === 0) return;
  const open: { id: number; at: number; kind: string; key?: string }[] = [];
  for (const name of await waitingFiles(folder)) {
    const path = join(folder, name);
    if ((await lstat(path)).size > maxFileBytes) continue;
    const content = new Uint8Array(await readFile(path));
    const entry = unresolved.find((u) => u.sha256 === hash(content));
    if (entry && !open.some((o) => o.id === entry.id)) open.push({ id: entry.id, at: Date.parse(entry.at), ...trace(content) });
  }
  if (open.length === 0) return;
  const gap = (at: Date) => Math.min(...open.map((o) => Math.abs(at.getTime() - o.at)));
  // Was zur selben Zeit entstand, ist es fast immer. So lädt Belegritter meist nur eine Datei herunter.
  const candidates = (await readCreatedSince(api, new Date(Math.min(...open.map((o) => o.at)) - clockSkewMs))).filter((c) => gap(c.at) <= clockSkewMs).sort((a, b) => gap(a.at) - gap(b.at));
  const missing = new Map(open.map((o) => [o.id, o]));
  const seen = new Set<string>();
  for (const { id } of candidates) {
    // Ist ein mögliches Bild gefunden, bringt weiteres Suchen nichts mehr.
    if ([...missing.values()].every((o) => o.key === undefined && seen.has(o.kind))) break;
    const { files } = await api.get<{ files: string[] }>(`/vouchers/${id}`);
    for (const file of files) {
      const there = trace(await api.download(file));
      seen.add(there.kind);
      for (const o of missing.values()) if (o.key !== undefined && o.key === there.key) {
        logbook.conclude(o.id, 'done', 'Nachträglich geprüft. Der Beleg ist in Lexware.');
        missing.delete(o.id);
      }
    }
  }
  for (const o of missing.values()) {
    if (now().getTime() - o.at <= settleMs || (o.kind !== 'application/pdf' && seen.has(o.kind))) continue;
    logbook.conclude(o.id, 'failed', 'Nachträglich geprüft. Der Beleg ist nicht in Lexware angekommen.');
  }
}
