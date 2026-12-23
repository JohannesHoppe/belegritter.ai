import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export interface SandboxOptions { readable: string[]; args?: string[]; timeoutMs: number; maxOutputBytes?: number; tooLong: string; failed: string }

export const sandboxArgs = (readable: string[]) => ['--permission', ...readable.map((path) => `--allow-fs-read=${path}`), '--max-old-space-size=512'];

/**
 * Lässt ein eigenes Skript fremde Dateien auswerten und liefert dessen JSON.
 *
 * Belege kommen von Fremden und können präpariert sein. Der Prozess erhält keine Umgebungsvariablen, darf nur die genannten Pfade lesen, nichts schreiben und nichts starten und wird nach kurzer Zeit beendet. Netzzugriffe kann Node.js 24 nicht sperren.
 */
export function runSandboxed<T>(script: URL, input: Uint8Array, { readable, args = [], timeoutMs, maxOutputBytes = 10 * 1024 * 1024, tooLong, failed }: SandboxOptions): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [...sandboxArgs(readable), fileURLToPath(script), ...args],
      { env: {}, timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: maxOutputBytes },
      (error, stdout) => {
        // Die Fehlermeldung des Prozesses kann Beleginhalt enthalten und bleibt deshalb draußen.
        if (error) reject(new Error(error.killed ? tooLong : failed));
        else resolve(JSON.parse(stdout) as T);
      },
    );
    // Bricht der Prozess vorher ab, meldet das schon der Rückruf oben.
    child.stdin!.on('error', () => {});
    child.stdin!.end(input);
  });
}
