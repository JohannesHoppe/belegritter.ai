import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const maxPdfBytes = 20 * 1024 * 1024;
const childFile = fileURLToPath(new URL('./pdfTextProcess.ts', import.meta.url));
const readable = [
  fileURLToPath(new URL('.', import.meta.url)),
  fileURLToPath(new URL('../../node_modules/pdfjs-dist/', import.meta.url)),
  fileURLToPath(new URL('../../package.json', import.meta.url)),
];

export const sandboxArgs = ['--permission', ...readable.map((path) => `--allow-fs-read=${path}`), '--max-old-space-size=512'];

/**
 * Holt die Textebene eines PDFs, je Seite ein Text; bei Scans ist er leer.
 *
 * Belege kommen von Fremden und können präpariert sein. Deshalb liest sie ein eigener Prozess, der keine Umgebungsvariablen erhält, außer dem Programm selbst keine Dateien lesen, nichts schreiben und nichts starten darf und nach kurzer Zeit beendet wird. Netzzugriffe kann Node.js 24 nicht sperren.
 */
export function readPdfText(pdf: Uint8Array, { timeoutMs = 20_000 } = {}): Promise<string[]> {
  if (pdf.byteLength > maxPdfBytes) return Promise.reject(new Error('Das PDF ist größer als 20 MB.'));
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [...sandboxArgs, childFile],
      { env: {}, timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 10 * 1024 * 1024 },
      (error, stdout) => {
        // Die Fehlermeldung des Prozesses kann Beleginhalt enthalten und bleibt deshalb draußen.
        if (error) reject(new Error(error.killed ? 'Das Lesen des PDFs dauerte zu lange oder ergab zu viel Text.' : 'Das PDF ließ sich nicht lesen.'));
        else resolve(JSON.parse(stdout) as string[]);
      },
    );
    // Bricht der Prozess vorher ab, meldet das schon der Rückruf oben.
    child.stdin!.on('error', () => {});
    child.stdin!.end(pdf);
  });
}
