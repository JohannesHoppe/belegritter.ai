import { splitInvoices } from '../core/eInvoice.ts';
import { jpegToPdf } from './jpegToPdf.ts';
import { joinLines, straighten } from './lines.ts';
import { readImage } from './ocr/ocr.ts';
import { readPdfImage, readPdfText } from './pdfText.ts';
import { pngToPdf } from './pngToPdf.ts';
import { isXml, xmlText } from './xmlText.ts';

/** Mehr Seiten zu erkennen dauert länger, als jemand wartet. */
const maxScans = 20;

/** Liest den Text eines Belegs, gleich ob PDF mit Text, Scan, Foto oder E-Rechnung. Die Daten einer E-Rechnung stehen unverändert als XML hinter dem gedruckten Text. Alles geschieht auf diesem Rechner. */
export async function readDocument(file: Uint8Array, modelDirectory: string, signal?: AbortSignal): Promise<string> {
  if (isXml(file)) return xmlText(file);
  const pdf = toPdf(file);
  const { pages, scans, attachments } = pdf === file ? await readPdfText(pdf, { signal }) : { pages: [''], scans: [{ at: 0, page: 1 }], attachments: [] };
  if (scans.length > maxScans) throw new Error(`Das PDF hat mehr als ${maxScans} eingescannte Seiten.`);
  try {
    // Steht auf einem Scan schon eine Zeile Text, bleibt sie dabei.
    for (const { at, page } of scans) pages[at] = [pages[at], joinLines(straighten(await readImage(await readPdfImage(pdf, page, { signal }), modelDirectory, { signal })))].filter(Boolean).join('\n');
  } catch (error) {
    signal?.throwIfAborted();
    // Eine E-Rechnung ist auch ohne lesbares Bild vollständig, denn ihre Daten hängen am PDF. Sonst wäre ein halb gelesener Beleg schlimmer als keiner.
    if (!attachments.some((a) => splitInvoices(a).invoices.length > 0)) throw error;
    return [...pages.filter((p) => p !== ''), ...attachments].join('\n');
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
