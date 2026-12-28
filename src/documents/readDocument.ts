import { splitInvoices } from '../core/eInvoice.ts';
import { jpegToPdf } from './jpegToPdf.ts';
import { joinLines, straighten } from './lines.ts';
import { readImage } from './ocr/ocr.ts';
import { readPdfImages, readPdfText } from './pdfText.ts';
import { pngToPdf } from './pngToPdf.ts';
import { isXml, xmlText } from './xmlText.ts';

/** Liest den Text eines Belegs, gleich ob PDF mit Text, Scan, Foto oder E-Rechnung. Die Daten einer E-Rechnung stehen unverändert als XML hinter dem gedruckten Text. Alles geschieht auf diesem Rechner. */
export async function readDocument(file: Uint8Array, modelDirectory: string, signal?: AbortSignal): Promise<string> {
  if (isXml(file)) return xmlText(file);
  const pdf = toPdf(file);
  const { pages: texts, attachments } = pdf === file ? await readPdfText(pdf, { signal }) : { pages: [''], attachments: [] };
  if (texts.every((t) => t.trim() !== '')) return [...texts, ...attachments].join('\n');
  // Fehlt der Text auch nur auf einer Seite, zählt für alle das Bild: So geht keine Seite verloren.
  const pages: string[] = [];
  try {
    for (const image of await readPdfImages(pdf, { signal })) pages.push(joinLines(straighten(await readImage(image, modelDirectory, { signal }))));
  } catch (error) {
    signal?.throwIfAborted();
    // Eine E-Rechnung ist auch ohne lesbares Bild vollständig, denn ihre Daten hängen am PDF.
    if (!attachments.some((a) => splitInvoices(a).invoices.length > 0)) throw error;
    return attachments.join('\n');
  }
  return [...pages, ...attachments].join('\n');
}

/** Fotos werden zu einem PDF, ohne dass sich am Bild etwas ändert. */
export function toPdf(file: Uint8Array): Uint8Array {
  const starts = (...bytes: number[]) => bytes.every((b, i) => file[i] === b);
  if (starts(0x25, 0x50, 0x44, 0x46)) return file;
  if (starts(0xff, 0xd8, 0xff)) return jpegToPdf(file);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return pngToPdf(file);
  if (Buffer.from(file.subarray(4, 12)).toString('latin1') === 'ftypheic') throw new Error('Dieses Foto hat das iPhone-Format HEIC. Bitte als JPEG speichern.');
  throw new Error('Der Belegritter liest PDF, JPEG, PNG und E-Rechnungen als XML, dieses Format nicht.');
}
