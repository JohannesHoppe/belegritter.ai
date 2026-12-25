import { explain } from '../core/words.ts';
import { LexwareError, type PublicApi } from '../lexware/publicApi.ts';
import type { Activity, LiveEvent, Step, Task } from './protocol.ts';

/** Etwas läuft schon. Zwei Dinge zur selben Zeit könnten sich in Lexware in die Quere kommen. */
export class Busy extends Error { constructor() { super('Gerade läuft schon etwas. Warte, bis es fertig ist, oder halte es an.'); } }
/** Der Nutzer hat Stopp gesagt. */
export class Stopped extends Error { constructor() { super('Angehalten.'); } }

const keptSteps = 200;

/** Was gerade geschieht, für alle offenen Fenster der Oberfläche. Hier hält der Nutzer die Arbeit auch an. */
export class Live {
  readonly #listeners = new Set<(event: LiveEvent) => void>();
  readonly #now: () => Date;
  readonly #recording: boolean;
  #steps: Step[] = [];
  #nextId = 1;
  #lastNote: Step | undefined;
  #problems: string[] = [];
  #busy = false;
  #stopping = false;
  #running: { job: Task; startedAt: string } | undefined;
  #frame: LiveEvent | undefined;

  constructor(now: () => Date = () => new Date(), { recording = false } = {}) { this.#now = now; this.#recording = recording; }

  get activity(): Activity {
    return { ...(this.#running ? { running: { ...this.#running, stopping: this.#stopping } } : {}), steps: this.#steps, browserOpen: this.#frame !== undefined, ...(this.#recording ? { recording: true } : {}) };
  }

  /** Wer dazukommt, sieht sofort den jetzigen Stand. */
  subscribe(listener: (event: LiveEvent) => void): () => void {
    listener({ type: 'activity', activity: this.activity });
    if (this.#frame) listener(this.#frame);
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  }

  /** Mit dem Stand ändern sich auch die Vorschläge im Gespräch. */
  send(event: LiveEvent): void {
    const told: LiveEvent = event.type === 'changed' && event.what.includes('overview') && !event.what.includes('chat') ? { ...event, what: [...event.what, 'chat'] } : event;
    for (const listener of this.#listeners) listener(told);
  }
  #changed(): void { this.send({ type: 'activity', activity: this.activity }); }

  show(jpeg: string, width: number, height: number): void {
    const first = this.#frame === undefined;
    this.#frame = { type: 'frame', jpeg, width, height };
    if (first) this.#changed();
    this.send(this.#frame);
  }

  windowClosed(): void {
    this.#frame = undefined;
    this.#changed();
  }

  /** Immer nur eines zur selben Zeit. */
  async exclusive<T>(job: Task | undefined, work: () => Promise<T>): Promise<T> {
    if (this.#busy) throw new Busy();
    this.#busy = true;
    this.#stopping = false;
    this.#problems = [];
    this.#running = job ? { job, startedAt: this.#now().toISOString() } : undefined;
    this.#changed();
    try {
      return await work();
    } finally {
      this.#busy = false;
      this.#running = undefined;
      this.#changed();
    }
  }

  stop(): void {
    if (!this.#busy) return;
    this.#stopping = true;
    this.#changed();
  }

  get busy(): boolean { return this.#busy; }
  get stopping(): boolean { return this.#stopping; }
  /** Vor jedem Schritt, der etwas Neues anfängt. Ein angefangener Schritt läuft zu Ende, damit nichts halb gebucht bleibt. */
  mayContinue(): void { if (this.#stopping) throw new Stopped(); }

  async step<T>(channel: Step['channel'], text: string, work: () => Promise<T>): Promise<T> {
    const step: Step = { id: this.#nextId++, at: this.#now().toISOString(), channel, text, state: 'running' };
    this.#steps = [...this.#steps, step].slice(-keptSteps);
    this.#changed();
    const finish = (state: Step['state']) => {
      this.#steps = this.#steps.map((s) => s.id === step.id ? { ...s, state } : s);
      this.#changed();
    };
    try {
      const result = await work();
      finish('done');
      return result;
    } catch (error) {
      // Ein Stopp ist kein Problem. Sonst zählt der Grund und nicht der Name des Schritts.
      if (!(error instanceof Stopped)) this.#problems.push(explain(error));
      finish(error instanceof Stopped ? 'done' : 'failed');
      throw error;
    }
  }

  /** Die jüngste Mitteilung. Am Ende einer Aufgabe steht darin, wie sie ausging. */
  get lastNote(): Step | undefined { return this.#lastNote; }

  /** Alles, was seit Beginn der Aufgabe nicht ging, auch wenn der Schritt nicht mehr zu sehen ist. */
  get problems(): string[] { return this.#problems; }

  /** Beim Wechsel zwischen Übung und echtem Betrieb: Erfundenes steht nie neben Echtem. */
  forget(): void {
    this.#steps = [];
    this.#lastNote = undefined;
    this.#frame = undefined;
    this.#changed();
  }

  /** Eine Mitteilung ohne Dauer. */
  note(channel: Step['channel'], text: string, state: 'done' | 'failed' = 'done'): void {
    this.#lastNote = { id: this.#nextId++, at: this.#now().toISOString(), channel, text, state };
    if (state === 'failed') this.#problems.push(text);
    this.#steps = [...this.#steps, this.#lastNote].slice(-keptSteps);
    this.#changed();
  }
}

const readings: [RegExp, string][] = [
  [/^\/profile/, 'Ich sehe nach, welcher Betrieb das ist.'],
  [/^\/posting-categories/, 'Ich lese die Kategorien.'],
  [/^\/voucherlist/, 'Ich lese die Liste der Belege.'],
  [/^\/vouchers\//, 'Ich sehe mir einen Beleg an.'],
  [/^\/invoices\//, 'Ich sehe mir eine Rechnung an.'],
  [/^\/payments\//, 'Ich sehe nach, ob ein Beleg bezahlt ist.'],
  [/^\/contacts/, 'Ich sehe in den Kontakten nach.'],
];

/** Dieselbe Schnittstelle, aber jeder Aufruf erscheint als Schritt. */
export function watchedApi(api: Pick<PublicApi, 'get' | 'put' | 'post' | 'download' | 'upload' | 'attach'>, live: Live): Pick<PublicApi, 'get' | 'put' | 'post' | 'download' | 'upload' | 'attach'> {
  return {
    async get<T>(path: string): Promise<T> {
      // Rechnungen und erfasste Belege liegen in Lexware an verschiedenen Stellen. An der falschen nachzusehen ist kein Fehler, den der Nutzer sehen müsste.
      const found = await live.step('api', readings.find(([p]) => p.test(path))?.[1] ?? 'Ich lese in Lexware.', () => api.get<T>(path).then((value) => ({ value }), (error: unknown) => {
        if (error instanceof LexwareError && error.status === 404) return { error };
        throw error;
      }));
      if ('error' in found) throw found.error;
      return found.value;
    },
    put: (path, body) => live.step('api', 'Ich trage einen Beleg in Lexware ein.', () => api.put(path, body)),
    post: (path, body) => live.step('api', path === '/vouchers' ? 'Ich lege in Lexware einen Beleg an.' : 'Ich lege in Lexware einen Entwurf an.', () => api.post(path, body)),
    upload: (file, name, type) => live.step('api', `Ich lade ${name} zu Lexware hoch.`, () => api.upload(file, name, type)),
    attach: (voucherId, file, name, type) => live.step('api', `Ich hänge ${name} an den Beleg.`, () => api.attach(voucherId, file, name, type)),
    download: (id, resource, accept) => live.step('api', 'Ich lade einen Beleg herunter.', () => api.download(id, resource, accept)),
  };
}
