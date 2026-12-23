import { jpegToPdf } from './jpegToPdf.ts';
import { joinLines, straighten } from './lines.ts';
import { readImage } from './ocr/ocr.ts';
import { readPdfImages, readPdfText } from './pdfText.ts';

/** Liest den Text eines Belegs, gleich ob PDF mit Text, Scan oder Foto. Alles geschieht auf diesem Rechner. */
export async function readDocument(file: Uint8Array, modelDirectory: string): Promise<string> {
  const starts = (...bytes: number[]) => bytes.every((b, i) => file[i] === b);
  const photo = starts(0xff, 0xd8, 0xff);
  if (!photo && !starts(0x25, 0x50, 0x44, 0x46)) throw new Error('Belegritter liest PDFs und JPEG-Fotos, dieses Format noch nicht.');
  const pdf = photo ? jpegToPdf(file) : file;
  const texts = photo ? [''] : await readPdfText(pdf);
  if (texts.every((t) => t.trim() !== '')) return texts.join('\n');
  // Fehlt der Text auch nur auf einer Seite, zählt für alle das Bild: So geht keine Seite verloren.
  const pages: string[] = [];
  for (const image of await readPdfImages(pdf)) pages.push(joinLines(straighten(await readImage(image, modelDirectory))));
  return pages.join('\n');
}
