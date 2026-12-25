import type { PDFDocumentLoadingTask } from 'pdfjs-dist';

/** Öffnet ein PDF zum Zeichnen. Wer es öffnet, gibt es mit `destroy()` wieder frei. */
export async function openPdf(file: Blob): Promise<PDFDocumentLoadingTask> {
  const [pdfjs, data] = await Promise.all([import('pdfjs-dist'), file.arrayBuffer()]);
  pdfjs.GlobalWorkerOptions.workerSrc = 'pdf/pdf.worker.min.mjs';
  const base = new URL('pdf/', document.baseURI).href;
  return pdfjs.getDocument({
    data,
    cMapUrl: `${base}cmaps/`,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    // Fertige Programmteile lässt die Sicherheitsregel der Oberfläche nicht zu. Es gibt sie auch als Skript.
    useWasm: false,
    enableXfa: false,
  });
}
