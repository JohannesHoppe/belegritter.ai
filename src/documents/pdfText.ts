import { fileURLToPath } from 'node:url';
import type { Image } from './ocr/image.ts';
import { runSandboxed } from './sandbox.ts';

const maxPdfBytes = 20 * 1024 * 1024;
export const pdfReadable = ['.', '../../node_modules/pdfjs-dist/', '../../package.json'].map((path) => fileURLToPath(new URL(path, import.meta.url)));

/** `attachments` sind die angehängten XML-Dateien, bei ZUGFeRD die Rechnungsdaten. */
export interface PdfText { pages: string[]; attachments: string[] }

/** Holt die Textebene eines PDFs in einem abgeschotteten Prozess, je Seite ein Text; bei Scans ist er leer. Seiten, auf denen gar nichts steht, fehlen. */
export async function readPdfText(pdf: Uint8Array, { timeoutMs = 20_000, signal }: { timeoutMs?: number; signal?: AbortSignal | undefined } = {}): Promise<PdfText> {
  if (pdf.byteLength > maxPdfBytes) throw new Error('Das PDF ist größer als 20 MB.');
  return runSandboxed(new URL('./pdfTextProcess.ts', import.meta.url), pdf, {
    readable: pdfReadable, timeoutMs, signal, tooLong: 'Das Lesen des PDFs dauerte zu lange oder ergab zu viel Text.', failed: 'Das PDF ließ sich nicht lesen.',
  });
}

/** Holt das eingescannte Bild jeder Seite, so gedreht, wie man sie liest. */
export async function readPdfImages(pdf: Uint8Array, { timeoutMs = 60_000, signal }: { timeoutMs?: number; signal?: AbortSignal | undefined } = {}): Promise<Image[]> {
  if (pdf.byteLength > maxPdfBytes) throw new Error('Das PDF ist größer als 20 MB.');
  const pages = await runSandboxed<{ width: number; height: number; rgb: string }[]>(new URL('./pdfImagesProcess.ts', import.meta.url), pdf, {
    readable: pdfReadable, timeoutMs, signal, maxOutputBytes: 400 * 1024 * 1024, tooLong: 'Das Lesen der Bilder dauerte zu lange oder ergab zu viele Daten.', failed: 'Die Bilder im PDF ließen sich nicht lesen.',
  });
  return pages.map(({ width, height, rgb }) => ({ width, height, rgb: new Uint8Array(Buffer.from(rgb, 'base64')) }));
}
