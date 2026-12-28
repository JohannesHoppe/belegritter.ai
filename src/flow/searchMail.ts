import { fitsPayment, mailQueries, SourceGone, type BankPayment } from '../core/mailSearch.ts';
import { readText } from '../core/readText.ts';
import { explain } from '../core/words.ts';
import { isStop } from '../lexware/publicApi.ts';
import type { Attachment, Mailbox } from '../mail/gmail.ts';
import { checkFile, maxFileBytes, putIntoInbox } from './inbox.ts';

export interface Wanted extends BankPayment { id: string }
export type Hunted =
  | { id: string; did: 'found'; file: string }
  /** Mehrere kommen infrage, oder der Name passt nicht. Dann holt der Nutzer den Beleg selbst. */
  | { id: string; did: 'unsure'; names: string[]; unread?: string[] }
  /** `unread`: Anhänge, die sich nicht öffnen ließen, etwa wegen eines Passworts. Einer davon kann der Beleg sein. */
  | { id: string; did: 'nothing'; unread?: string[] }
  | { id: string; did: 'failed'; why: string };

const mailsPerQuery = 10;
const mostNamed = 3;
/** Aus Logos und Unterschriften in Mails wird nie ein Beleg. */
const invoiceFile = /\.(pdf|xml)$/i;

/**
 * Sucht zu Abbuchungen ohne Beleg die Rechnung im Postfach oder in einem Kundenportal und legt sie in den Belegordner. Von dort geht sie denselben Weg wie jede andere Datei.
 * Gelesen wird jeder Anhang auf diesem Rechner. In den Ordner kommt nur, was eindeutig zur Abbuchung passt.
 */
export async function searchMail({ mailbox, folder, read, ownName, queries = mailQueries, ownSender = false }: { mailbox: Mailbox; /** Wonach er zu einer Abbuchung sucht, das Genaueste zuerst. */ queries?: (line: BankPayment) => string[]; /** Alles hier kommt vom Empfänger der Abbuchung. Dann genügen Betrag und Tag, der Name auf der Rechnung darf ein anderer sein. */ ownSender?: boolean; folder: string; read: (file: Uint8Array) => Promise<string>; ownName?: string }, wanted: Wanted[], { report = () => {}, mayContinue = () => {} }: { report?: (h: Hunted) => void; mayContinue?: () => void } = {}): Promise<Hunted[]> {
  const results: Hunted[] = [];
  // Dieselbe Mail taucht bei mehreren Abbuchungen auf. Holen und Lesen dauert, deshalb nur einmal.
  const opened = new Map<string, Promise<Attachment[]>>(), texts = new Map<Attachment, string | undefined>();
  const taken = new Set<Attachment>();
  const open = (id: string) => {
    const known = opened.get(id) ?? mailbox.open(id).then((m) => m.attachments.filter((a) => invoiceFile.test(a.name) && a.bytes <= maxFileBytes));
    opened.set(id, known);
    known.catch(() => { opened.delete(id); });
    return known;
  };
  const load = async (file: Attachment) => {
    if (!texts.has(file)) {
      const content = await file.read();
      // Ein Anhang, der sich nicht lesen lässt, ist kein Beleg und hält die Suche nicht auf.
      texts.set(file, 'why' in checkFile(file.name, content) ? undefined : await read(content).catch((error: unknown) => { if (isStop(error)) throw error; return undefined; }));
    }
    return texts.get(file);
  };

  const hunt = async (line: Wanted): Promise<Hunted> => {
    const seen = new Set<string>(), unread = new Set<string>();
    let unsure: string[] = [];
    for (const query of queries(line)) {
      const fits: { file: Attachment; sure: boolean; key: string }[] = [];
      for (const id of await mailbox.find(query, mailsPerQuery)) {
        if (seen.has(id)) continue;
        seen.add(id);
        for (const file of await open(id)) {
          mayContinue();
          const text = taken.has(file) ? undefined : await load(file);
          if (!text && !taken.has(file)) unread.add(file.name);
          const values = text ? readText(text, ownName) : undefined, fit = values && fitsPayment(line, values);
          if (values && fit) fits.push({ file, sure: ownSender || fit === 'sure', key: values.number ?? file.name });
        }
      }
      // Dieselbe Rechnung kommt oft zweimal, etwa als Erinnerung oder als PDF und als XML.
      const sure = [...Map.groupBy(fits.filter((f) => f.sure), (f) => f.key).values()];
      if (sure.length === 1) {
        const best = sure[0]!.find((f) => /\.pdf$/i.test(f.file.name)) ?? sure[0]![0]!;
        const content = await best.file.read();
        mayContinue();
        const name = await putIntoInbox(folder, best.file.name, content);
        for (const f of sure[0]!) taken.add(f.file);
        return { id: line.id, did: 'found', file: name };
      }
      unsure = [...unsure, ...fits.map((f) => f.file.name)];
      if (sure.length > 1) break;
    }
    const closed = unread.size > 0 ? { unread: [...unread].slice(0, mostNamed) } : {};
    return unsure.length > 0 ? { id: line.id, did: 'unsure', names: [...new Set(unsure)], ...closed } : { id: line.id, did: 'nothing', ...closed };
  };

  for (const line of wanted) {
    mayContinue();
    let result: Hunted;
    try { result = await hunt(line); } catch (error) {
      mayContinue();
      if (error instanceof SourceGone) throw error;
      result = { id: line.id, did: 'failed', why: explain(error) };
    }
    results.push(result);
    report(result);
  }
  return results;
}
