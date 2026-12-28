import { fileURLToPath } from 'node:url';
import type { Image } from './ocr/image.ts';
import { runSandboxed } from './sandbox.ts';

const maxPdfBytes = 20 * 1024 * 1024;
export const pdfReadable = ['.', '../../node_modules/pdfjs-dist/', '../../package.json'].map((path) => fileURLToPath(new URL(path, import.meta.url)));

/** `attachments` sind die angehängten XML-Dateien, bei ZUGFeRD die Rechnungsdaten. `scans` nennt die Seiten, die als Bild zu lesen sind: `at` ist ihre Stelle in `pages`, `page` ihre Nummer im PDF. */
export interface PdfText { pages: string[]; scans: { at: number; page: number }[]; attachments: string[] }

/** Holt die Textebene eines PDFs in einem abgeschotteten Prozess, je Seite ein Text; bei Scans ist er leer oder eine bloße Fußzeile des Scanners. Seiten, auf denen gar nichts steht, fehlen. */
export async function readPdfText(pdf: Uint8Array, { timeoutMs = 20_000, signal }: { timeoutMs?: number; signal?: AbortSignal | undefined } = {}): Promise<PdfText> {
  if (pdf.byteLength > maxPdfBytes) throw new Error('Das PDF ist größer als 20 MB.');
  return runSandboxed(new URL('./pdfTextProcess.ts', import.meta.url), pdf, {
    readable: pdfReadable, timeoutMs, signal, tooLong: 'Das Lesen des PDFs dauerte zu lange oder ergab zu viel Text.', failed: 'Das PDF ließ sich nicht lesen.',
  });
}

/** Holt das eingescannte Bild einer Seite, so gedreht, wie man sie liest. Jede Seite kommt einzeln, denn alle zusammen sprengen den Arbeitsspeicher. */
export async function readPdfImage(pdf: Uint8Array, page = 1, { timeoutMs = 60_000, signal }: { timeoutMs?: number; signal?: AbortSignal | undefined } = {}): Promise<Image> {
  if (pdf.byteLength > maxPdfBytes) throw new Error('Das PDF ist größer als 20 MB.');
  const { width, height, rgb } = await runSandboxed<{ width: number; height: number; rgb: string }>(new URL('./pdfImageProcess.ts', import.meta.url), pdf, {
    readable: pdfReadable, args: [String(page)], timeoutMs, signal, maxOutputBytes: 400 * 1024 * 1024, tooLong: 'Das Lesen der Bilder dauerte zu lange oder ergab zu viele Daten.', failed: 'Die Bilder im PDF ließen sich nicht lesen.',
  });
  return { width, height, rgb: new Uint8Array(Buffer.from(rgb, 'base64')) };
}
