import { fileURLToPath } from 'node:url';
import { runSandboxed } from './sandbox.ts';

const maxPdfBytes = 20 * 1024 * 1024;
export const pdfReadable = ['.', '../../node_modules/pdfjs-dist/', '../../package.json'].map((path) => fileURLToPath(new URL(path, import.meta.url)));

/** Holt die Textebene eines PDFs in einem abgeschotteten Prozess, je Seite ein Text; bei Scans ist er leer. */
export async function readPdfText(pdf: Uint8Array, { timeoutMs = 20_000 } = {}): Promise<string[]> {
  if (pdf.byteLength > maxPdfBytes) throw new Error('Das PDF ist größer als 20 MB.');
  return runSandboxed(new URL('./pdfTextProcess.ts', import.meta.url), pdf, {
    readable: pdfReadable, timeoutMs, tooLong: 'Das Lesen des PDFs dauerte zu lange oder ergab zu viel Text.', failed: 'Das PDF ließ sich nicht lesen.',
  });
}
