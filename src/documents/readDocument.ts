import { jpegToPdf } from './jpegToPdf.ts';
import { joinLines, straighten } from './lines.ts';
import { readImage } from './ocr/ocr.ts';
import { readPdfImages, readPdfText } from './pdfText.ts';
import { pngToPdf } from './pngToPdf.ts';

/** Liest den Text eines Belegs, gleich ob PDF mit Text, Scan oder Foto. Alles geschieht auf diesem Rechner. */
export async function readDocument(file: Uint8Array, modelDirectory: string): Promise<string> {
  const pdf = toPdf(file);
  const texts = pdf === file ? await readPdfText(pdf) : [''];
  if (texts.every((t) => t.trim() !== '')) return texts.join('\n');
  // Fehlt der Text auch nur auf einer Seite, zählt für alle das Bild: So geht keine Seite verloren.
  const pages: string[] = [];
  for (const image of await readPdfImages(pdf)) pages.push(joinLines(straighten(await readImage(image, modelDirectory))));
  return pages.join('\n');
}

function toPdf(file: Uint8Array): Uint8Array {
  const starts = (...bytes: number[]) => bytes.every((b, i) => file[i] === b);
  if (starts(0x25, 0x50, 0x44, 0x46)) return file;
  if (starts(0xff, 0xd8, 0xff)) return jpegToPdf(file);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return pngToPdf(file);
  if (Buffer.from(file.subarray(4, 12)).toString('latin1') === 'ftypheic') throw new Error('Dieses Foto hat das iPhone-Format HEIC. Bitte als JPEG speichern.');
  throw new Error('Belegritter liest PDF, JPEG und PNG, dieses Format nicht.');
}
