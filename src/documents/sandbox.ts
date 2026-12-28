import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export interface SandboxOptions { readable: string[]; args?: string[]; timeoutMs: number; maxOutputBytes?: number; tooLong: string; failed: string; /** Bricht das Auswerten ab. */ signal?: AbortSignal | undefined }

export const sandboxArgs = (readable: string[]) => ['--permission', ...readable.map((path) => `--allow-fs-read=${path}`), '--max-old-space-size=512'];

/** In der Desktop-Anwendung ist das laufende Programm Electron. Erst dieser Schalter lässt es wie Node.js arbeiten. */
export const sandboxEnv: Record<string, string> = process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {};

/**
 * Lässt ein eigenes Skript fremde Dateien auswerten und liefert dessen JSON.
 *
 * Belege kommen von Fremden und können präpariert sein. Der Prozess erhält nichts aus der Umgebung, darf nur die genannten Pfade lesen, nichts schreiben und nichts starten und wird nach kurzer Zeit beendet. Netzzugriffe kann Node.js 24 nicht sperren.
 */
export function runSandboxed<T>(script: URL, input: Uint8Array, { readable, args = [], timeoutMs, maxOutputBytes = 10 * 1024 * 1024, tooLong, failed, signal }: SandboxOptions): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [...sandboxArgs(readable), fileURLToPath(script), ...args],
      { env: sandboxEnv, timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: maxOutputBytes, ...(signal ? { signal } : {}) },
      (error, stdout) => {
        if (error && signal?.aborted) return reject(signal.reason as Error);
        // Die Fehlermeldung des Prozesses kann Beleginhalt enthalten und bleibt deshalb draußen.
        if (error) return reject(new Error(error.killed || error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? tooLong : failed));
        try { resolve(JSON.parse(stdout) as T); } catch { reject(new Error(failed)); }
      },
    );
    // Bricht der Prozess vorher ab, meldet das schon der Rückruf oben.
    child.stdin!.on('error', () => {});
    child.stdin!.end(input);
  });
}
