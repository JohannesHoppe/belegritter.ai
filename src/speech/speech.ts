import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dropDamaged, loadModels } from '../documents/ocr/loadModels.ts';
import { sandboxEnv } from '../documents/sandbox.ts';
import { hasSpeech, speechBytes, speechModels } from './models.ts';

/** So lange bleibt das Modell nach dem letzten Satz im Speicher. Es braucht rund 1,6 GB. */
const idleMs = 3 * 60_000;
const failed = 'Das habe ich nicht verstanden. Versuch es bitte noch einmal.';

/** Macht aus Gesprochenem Text, nur auf diesem Rechner. Behalten wird weder der Ton noch der Text. */
export class Speech {
  readonly #directory: string;
  #loading: { work: Promise<void>; bytes: number } | undefined;
  #process: ChildProcess | undefined;
  #idle: NodeJS.Timeout | undefined;
  #closed = false;
  readonly #waiting = new Map<number, { resolve: (text: string) => void; reject: (error: Error) => void }>();
  #last = 0;

  constructor(directory: string) { this.#directory = directory; }

  get state(): { state: 'missing' | 'loading' | 'ready'; percent?: number } {
    if (this.#loading) return { state: 'loading', percent: Math.min(99, Math.floor((100 * this.#loading.bytes) / speechBytes)) };
    return { state: hasSpeech(this.#directory) ? 'ready' : 'missing' };
  }

  /** Lädt das Modell. Ein zweiter Klick wartet auf dasselbe Laden. */
  load(): Promise<void> {
    if (this.#loading) return this.#loading.work;
    const loading = { bytes: 0, work: Promise.resolve() };
    this.#loading = loading;
    loading.work = loadModels(this.#directory, {
      files: Object.values(speechModels), what: 'Spracherkennung', mayContinue: () => { if (this.#closed) throw new Error('Der Belegritter wurde beendet.'); },
      received: (bytes) => { loading.bytes += bytes; },
    }).finally(() => { this.#loading = undefined; });
    return loading.work;
  }

  /** Lädt das Modell in den Speicher, während der Nutzer noch spricht. */
  warm(): void {
    if (this.#closed || this.state.state !== 'ready') return;
    this.#start();
    this.#rest();
  }

  async listen(sound: Int16Array): Promise<string> {
    if (this.state.state !== 'ready') throw new Error('Die Spracherkennung ist noch nicht geladen.');
    if (this.#closed) throw new Error(failed);
    const child = this.#start(), id = ++this.#last;
    clearTimeout(this.#idle);
    try {
      return await new Promise<string>((resolve, reject) => {
        this.#waiting.set(id, { resolve, reject });
        child.send({ id, sound }, (error) => { if (error) reject(new Error(failed)); });
      });
    } finally {
      this.#waiting.delete(id);
      if (this.#waiting.size === 0) this.#rest();
    }
  }

  close(): void {
    this.#closed = true;
    clearTimeout(this.#idle);
    this.#process?.kill();
  }

  #start(): ChildProcess {
    if (this.#process) return this.#process;
    const child = fork(fileURLToPath(new URL('./speechProcess.ts', import.meta.url)), [this.#directory], { env: sandboxEnv, execArgv: [], serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    this.#process = child;
    child.on('message', (message) => {
      const { id, text, notStarted } = message as { id: number; text?: string; notStarted?: true }, waiting = this.#waiting.get(id);
      if (notStarted) void this.#repair(child).then((problem) => waiting?.reject(problem)); else if (text === undefined) waiting?.reject(new Error(failed)); else waiting?.resolve(text);
    });
    const gone = () => {
      if (this.#process !== child) return;
      this.#process = undefined;
      for (const { reject } of this.#waiting.values()) reject(new Error(failed));
    };
    child.once('error', gone);
    child.once('exit', gone);
    return child;
  }

  /** Ohne diesen Schritt endete jede weitere Aufnahme genauso. */
  async #repair(child: ChildProcess): Promise<Error> {
    if (this.#process === child) this.#process = undefined;
    child.kill();
    const damaged = await dropDamaged(this.#directory, Object.values(speechModels)).catch(() => false);
    return new Error(damaged ? 'Die Spracherkennung auf deinem Rechner ist beschädigt. Klick bitte noch einmal auf das Mikrofon, dann lade ich sie neu.' : 'Die Spracherkennung ließ sich nicht starten. Schließ bitte andere Programme und versuch es noch einmal.');
  }

  #rest(): void {
    clearTimeout(this.#idle);
    this.#idle = setTimeout(() => { this.#process?.kill(); this.#process = undefined; }, idleMs);
    this.#idle.unref();
  }
}
