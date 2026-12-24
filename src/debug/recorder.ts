/** Werkzeug für die Entwicklung, kein Teil der Anwendung: docs/mitschnitt.md. */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Recorded { nr: number; at: string; kind: string; [key: string]: unknown }

/**
 * Schreibt der Reihe nach auf, was Belegritter sieht, entscheidet und tut: je Zeile ein Ereignis in `ereignisse.jsonl`, Bilder, Texte und Belege als Dateien daneben.
 * Geschrieben wird sofort, damit auch nach einem Absturz dasteht, was davor geschah.
 */
export class Recorder {
  readonly folder: string;
  readonly #troubles = new Set<(why: string) => void>();
  #nr = 0;
  #broken = false;

  constructor(directory: string, now = new Date()) {
    this.folder = join(directory, now.toISOString().slice(0, 19).replaceAll(':', '-'));
    mkdirSync(this.folder, { recursive: true, mode: 0o700 });
  }

  add(kind: string, data: Record<string, unknown> = {}): number {
    const nr = ++this.#nr;
    const event: Recorded = { nr, at: new Date().toISOString(), kind, ...data };
    this.#write(() => { appendFileSync(join(this.folder, 'ereignisse.jsonl'), `${this.#json(event, nr)}\n`, { mode: 0o600 }); });
    return nr;
  }

  /** Legt eine Datei neben die Ereignisse und nennt ihren Namen. */
  file(name: string, content: string | Uint8Array): string {
    this.#write(() => { writeFileSync(join(this.folder, name), content, { mode: 0o600 }); });
    return name;
  }

  /** Geht das Schreiben nicht, etwa weil die Platte voll ist, arbeitet Belegritter trotzdem weiter. */
  #write(work: () => void): void {
    try { work(); } catch (error) {
      if (!this.#broken) console.error(`Der Mitschnitt hat Lücken: ${(error as Error).message}`);
      this.#broken = true;
    }
  }

  /** Etwas ging schief. Wer mehr dazu festhalten kann, etwa die Seite im Fenster, tut es jetzt. */
  trouble(why: string): void { for (const listener of this.#troubles) listener(why); }
  onTrouble(listener: (why: string) => void): void { this.#troubles.add(listener); }

  #json(event: Recorded, nr: number): string {
    let files = 0;
    const plain = (_key: string, value: unknown): unknown => {
      if (value instanceof Error) return { ...value, name: value.name, message: value.message, stack: value.stack };
      if (value instanceof Uint8Array) return { file: this.file(`${number(nr)}-${++files}${ending(value)}`, value), bytes: value.length };
      if (value instanceof Map) return Object.fromEntries(value);
      if (value instanceof Set) return [...value];
      if (typeof value === 'function') return '[Funktion]';
      return value;
    };
    // Buffer wandelt sich vor `plain` selbst in eine Liste von Zahlen um.
    const bytes = (value: unknown): unknown => (Buffer.isBuffer(value) ? new Uint8Array(value) : Array.isArray(value) ? value.map(bytes) : value);
    for (const key of Object.keys(event)) event[key] = bytes(event[key]);
    try { return JSON.stringify(event, plain); }
    catch (error) { return JSON.stringify({ nr, at: event.at, kind: event.kind, problem: `Nicht aufzuschreiben: ${(error as Error).message}` }); }
  }
}

export const number = (nr: number) => String(nr).padStart(5, '0');

function ending(bytes: Uint8Array): string {
  const start = Buffer.from(bytes.slice(0, 5)).toString('latin1');
  return start === '%PDF-' ? '.pdf' : start.startsWith('\x89PNG') ? '.png' : start.startsWith('\xff\xd8') ? '.jpg' : start.startsWith('<?xml') ? '.xml' : '.bin';
}

/** Dasselbe Ding, aber jeder Aufruf von außen steht im Mitschnitt: womit, was herauskam, wie lange es dauerte. */
export function recorded<T extends object>(target: T, name: string, recorder: Recorder): T {
  const last = new Map<string, { nr: number; result: string }>();
  return new Proxy(target, {
    get(_, key) {
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== 'function' || typeof key === 'symbol') return value;
      return (...args: unknown[]): unknown => {
        const began = Date.now();
        const call = { what: `${name}.${key}`, args };
        const finish = (result: unknown, more: { begin?: number; ms?: number } = {}) => {
          // Die Oberfläche fragt oft dasselbe. Eine gleiche Antwort steht nur einmal da.
          const same = result === undefined || result instanceof Uint8Array ? undefined : { key: `${key} ${text(args)}`, result: text(result) };
          const before = same && last.get(same.key);
          if (before && before.result === same.result) {
            // Eigene Speicher fragt Belegritter in einer Sekunde hundertfach. Von außen zählt auch die Wiederholung.
            if ('begin' in more) recorder.add('call', { ...call, ...more, sameAs: before.nr });
            return;
          }
          const nr = recorder.add('call', { ...call, ...more, result });
          if (same) last.set(same.key, { nr, result: same.result });
          if (key === 'conclude' && args[1] !== 'done') recorder.trouble(`Logbuch: ${String(args[1])}`);
        };
        const fail = (error: unknown): never => {
          recorder.add('call', { ...call, ms: Date.now() - began, error });
          recorder.trouble(`${name}.${key}`);
          throw error;
        };
        let result: unknown;
        try { result = value.apply(target, args); } catch (error) { return fail(error); }
        if (!(result instanceof Promise)) { finish(result); return result; }
        const nr = recorder.add('begin', call);
        return result.then((found: unknown) => { finish(found, { begin: nr, ms: Date.now() - began }); return found; }, fail);
      };
    },
  });
}

const text = (value: unknown): string => { try { return JSON.stringify(value) ?? ''; } catch { return ''; } };
