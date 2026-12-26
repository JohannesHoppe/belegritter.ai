import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { lines, type Paper } from '../src/practice/paper.ts';
import { electrician } from '../src/practice/story.ts';
import { textPdf } from '../src/documents/textPdf.ts';

const samples = join(import.meta.dirname, 'fremd', 'e-rechnung', 'zugferd-corpus');
/** Was in den Musterrechnungen steht: zwei Steuersätze, zusammen 529,87 € brutto. */
const positions = [{ text: 'Trennblätter A4', netCents: 19800, taxPercent: 19 }, { text: 'Joghurt Banane', netCents: 27500, taxPercent: 7 }];

export type EInvoiceKind = 'XRechnung UBL' | 'XRechnung CII' | 'ZUGFeRD';
export interface EInvoice { supplier: string; number: string; date: string }

/** Eine Musterrechnung mit eigenem Lieferanten, Nummer und Datum, gerichtet an den erfundenen Betrieb. */
export async function createEInvoice(kind: EInvoiceKind, { supplier, number, date }: EInvoice): Promise<{ name: string; content: Uint8Array<ArrayBuffer> }> {
  const sample = await readFile(join(samples, kind === 'XRechnung UBL' ? 'XRECHNUNG_Einfach.ubl.xml' : 'XRECHNUNG_Einfach.cii.xml'), 'utf8');
  const xml = sample.replaceAll('471102', number).replaceAll('Lieferant GmbH', supplier).replaceAll('Kunden AG Mitte', electrician.company).replaceAll('2024-11-15', date).replaceAll('20241115', date.replaceAll('-', ''));
  if (kind !== 'ZUGFeRD') return { name: `${number}.xml`, content: new Uint8Array(Buffer.from(xml)) };
  const iban = /IBANID>([^<]+)/.exec(xml)?.[1] ?? '';
  const paper: Paper = { supplier, address: 'Lieferantenstraße 20, 80333 München', iban, number, date, positions };
  return { name: `${number}.pdf`, content: attach(textPdf(lines(paper, electrician)), 'factur-x.xml', Buffer.from(xml)) };
}

/** Hängt eine Datei an ein PDF, wie es ZUGFeRD tut. Das Vorhandene bleibt stehen, die Ergänzung kommt nach den Regeln des Formats dahinter. */
export function attach(pdf: Uint8Array, name: string, content: Uint8Array): Uint8Array<ArrayBuffer> {
  const before = Buffer.from(pdf).toString('latin1');
  const previous = /startxref\n(\d+)/.exec(before)![1]!;
  const size = Number(/\/Size (\d+)/.exec(before)![1]);
  const catalog = `<< /Type /Catalog /Pages 2 0 R /AF [${size + 1} 0 R] /Names << /EmbeddedFiles << /Names [(${name}) ${size + 1} 0 R] >> >> >>`;
  const objects: [number, string][] = [
    [1, catalog], [size, `<< /Type /EmbeddedFile /Subtype /text#2Fxml /Length ${content.length} >>\nstream\n${Buffer.from(content).toString('latin1')}\nendstream`],
    [size + 1, `<< /Type /Filespec /AFRelationship /Alternative /F (${name}) /UF (${name}) /EF << /F ${size} 0 R /UF ${size} 0 R >> >>`],
  ];
  let file = before;
  const table = objects.map(([id, body]) => { const at = file.length; file += `${id} 0 obj\n${body}\nendobj\n`; return `${id} 1\n${String(at).padStart(10, '0')} 00000 n \n`; });
  const start = file.length;
  file += `xref\n${table.join('')}trailer\n<< /Size ${size + 2} /Root 1 0 R /Prev ${previous} >>\nstartxref\n${start}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(file, 'latin1'));
}
