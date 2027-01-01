import { AsyncLocalStorage } from 'node:async_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { explain } from '../core/words.ts';
import { isStop, LexwareError, NotSent, Stopped, troubleIn, type PublicApi, type Trouble } from '../lexware/publicApi.ts';
import type { Activity, LiveEvent, Step, Task, Work } from './protocol.ts';

/** Etwas läuft schon. Zwei Dinge zur selben Zeit könnten sich in Lexware in die Quere kommen. */
export class Busy extends Error { constructor(paused = false) { super(paused ? 'Du hast angehalten. Drück auf Weiter, dann geht es wieder.' : 'Gerade läuft schon etwas. Warte, bis es fertig ist, oder halte es an.'); } }
const keptSteps = 200;

const troubles: Record<Trouble, { gone: string; back: string; waits: string }> = {
  offline: { gone: 'Das Internet ist gerade weg.', back: 'Das Internet ist wieder da.', waits: 'Kein Internet. Ich versuche es weiter.' },
  lexware: { gone: 'Lexware antwortet gerade nicht.', back: 'Lexware antwortet wieder.', waits: 'Lexware antwortet nicht. Ich versuche es weiter.' },
  cloud: { gone: 'Mein KI-Anbieter ist gerade überlastet oder nicht erreichbar.', back: 'Mein KI-Anbieter antwortet wieder.', waits: 'Der KI-Anbieter antwortet nicht. Ich versuche es weiter.' },
};
/** So oft und so lange versucht er es, wenn die Gegenseite nicht antwortet. */
export interface Pace { firstMs: number; mostMs: number; tellMs: number; /** Die Pause vor dem zweiten Versuch, wenn die Zahl der Versuche begrenzt ist. Danach verdoppelt sie sich. */ tryMs: number; patienceMs: Record<Trouble, number> }
const usualPace: Pace = { firstMs: 1000, mostMs: 30_000, tellMs: 4000, tryMs: 4000, patienceMs: { offline: 60 * 60_000, lexware: 15 * 60_000, cloud: 15 * 60_000 } };

/** Wer Geduld hat, stellt sich an, statt abgewiesen zu werden. `holding`: Er ist gerade dran und darf sich nicht noch einmal anstellen, sonst wartete er auf sich selbst. */
interface Patience { onWait: (job: Task | undefined) => void; onStart: () => void; title?: string | undefined; holding: boolean }
const patience = new AsyncLocalStorage<Patience | undefined>();
/** Zu welcher Aufgabe ein Schritt gehört. */
const doing = new AsyncLocalStorage<Step['work']>();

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
  /** Die Aufgabe hinter `#running`. */
  #current: number | undefined;
  #works: Work[] = [];
  #paused = false;
  /** Die laufende Aufgabe ist nur unterbrochen und soll danach von vorn beginnen. */
  #again = false;
  /** Die unterbrochene Aufgabe wartet hier auf Weiter oder Verwerfen. */
  #goOn: ((again: boolean) => void) | undefined;
  #nextWork = 1;
  #line: { id: number; start: () => void; refuse: (error: Error) => void }[] = [];
  readonly #agents = new Map<number, AbortController>();
  #frame: LiveEvent | undefined;
  /** Bricht ab, was die laufende Aufgabe gerade tut. */
  #control = new AbortController();
  #cut = false;
  #troubled = false;
  /** Die laufende Aufgabe arbeitet in der Seite, die der Nutzer vor sich hat. */
  #inLexware = false;
  #yours = false;
  #finishing = false;
  readonly #pace: Pace;
  readonly #awaited = new Map<Trouble, { count: number; told: boolean }>();
  /** Lässt das Lexware-Fenster los, damit ein angefangener Klick nicht weiterläuft. */
  readonly #onCut: (() => void)[] = [];
  whenCut(act: () => void): void { this.#onCut.push(act); }
  /** Sagt dem Nutzer im Gespräch, was los ist. */
  tell: (text: string) => void = () => {};

  constructor(now: () => Date = () => new Date(), { recording = false, pace = usualPace }: { recording?: boolean; pace?: Pace } = {}) { this.#now = now; this.#recording = recording; this.#pace = pace; }

  get activity(): Activity {
    return { works: this.#works, ...(this.#paused ? { paused: true as const } : {}), ...(this.#running ? { running: { ...this.#running, stopping: this.#stopping } } : {}), steps: this.#steps, browserOpen: this.#frame !== undefined, ...(this.#inLexware && this.#busy && !this.#paused ? { lexware: this.#yours ? 'yours' as const : 'works' as const } : {}), ...(this.#recording ? { recording: true } : {}) };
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

  /** Ab jetzt geht ein Klick des Nutzers in Lexware nicht mehr dazwischen, er hält an. Gilt bis zum Ende der Aufgabe. */
  usesLexware(): void {
    if (this.#inLexware || !this.#busy) return;
    this.#inLexware = true;
    this.#changed();
  }
  /** Der Nutzer muss selbst etwas in Lexware tun, und Belegritter wartet darauf. */
  yourTurn(yours: boolean): void {
    if (this.#yours === yours) return;
    this.#yours = yours;
    this.#changed();
  }

  windowClosed(): void {
    this.#frame = undefined;
    this.#changed();
  }

  /** Was darin läuft, stellt sich an, solange etwas anderes dran ist. `onWait` sagt, dass es so weit ist, `onStart`, dass etwas davon wirklich anfängt. */
  patiently<T>(work: () => Promise<T>, onWait: Patience['onWait'] = () => {}, title?: string, onStart: Patience['onStart'] = () => {}): Promise<T> { return patience.run({ onWait, onStart, title, holding: false }, work); }
  /** Fängt unabhängig von dem an, was gerade drumherum läuft. */
  apart<T>(work: () => T): T { return patience.run(undefined, work); }
  get #mayWait(): boolean { const mine = patience.getStore(); return mine !== undefined && !mine.holding; }
  /** Ob eine Aufgabe jetzt beginnen oder sich wenigstens anstellen kann. */
  get accepts(): boolean { return !this.busy || this.#mayWait; }

  #put(work: Omit<Work, 'id' | 'since'>): number {
    const id = this.#nextWork++;
    this.#works = [...this.#works, { id, since: this.#now().toISOString(), ...work }];
    return id;
  }
  #update(id: number, change: Partial<Work>): void { this.#works = this.#works.map((w) => (w.id === id ? { ...w, ...change } : w)); }
  #drop(id: number): void { this.#works = this.#works.filter((w) => w.id !== id); }

  /** Ein Agent denkt neben allem anderen. Was er in Lexware braucht, stellt sich an wie jede Aufgabe. */
  async agent<T>(title: string, model: string | undefined, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const id = this.#put({ by: 'agent', title, ...(model ? { model } : {}), state: 'running' }), control = new AbortController();
    this.#agents.set(id, control);
    this.#changed();
    try { return await doing.run({ id, by: 'agent', title }, () => work(control.signal)); } finally {
      this.#agents.delete(id);
      this.#drop(id);
      this.#changed();
    }
  }

  /** Immer nur eines zur selben Zeit, in der Reihenfolge, in der es kam. */
  async exclusive<T>(job: Task | undefined, work: () => Promise<T>): Promise<T> {
    if (!this.accepts) throw new Busy(this.#paused);
    const mine = patience.getStore(), what = { by: 'code' as const, ...(mine?.title ? { title: mine.title } : {}) };
    let id: number | undefined;
    if (this.busy) {
      const waits = id = this.#put({ ...what, job: job ?? 'answer', state: 'queued' });
      // Wer fertig ist, gibt unmittelbar an den Nächsten weiter. So drängelt sich niemand dazwischen.
      const turn = new Promise<void>((start, refuse) => { this.#line.push({ id: waits, start, refuse }); });
      this.#changed();
      mine?.onWait(job);
      await turn;
      this.#update(waits, { state: 'running', since: this.#now().toISOString() });
    } else if (job) id = this.#put({ ...what, job, state: 'running' });
    this.#busy = true;
    mine?.onStart();
    this.begin();
    this.#current = id;
    this.#running = job ? { job, startedAt: this.#now().toISOString() } : undefined;
    this.#changed();
    try {
      const known = id === undefined ? undefined : { id, ...what, job: job ?? 'answer' as const };
      return await doing.run(known, () => (mine ? patience.run({ ...mine, holding: true }, work) : work()));
    } finally {
      if (id !== undefined) this.#drop(id);
      this.#running = this.#current = undefined;
      this.#busy = this.#inLexware = this.#yours = false;
      this.#startNext();
      this.#changed();
    }
  }

  /** Vor jedem Anlauf einer Aufgabe. Was den vorigen unterbrach, zählt nicht mehr. */
  begin(): void {
    this.#stopping = this.#again = this.#cut = this.#troubled = false;
    this.#problems = [];
    this.#control = new AbortController();
  }
  /** Der Nutzer hat diesen Anlauf mittendrin abgebrochen. */
  get wasCut(): boolean { return this.#cut; }
  /** In diesem Anlauf blieb eine Antwort aus. */
  get troubled(): boolean { return this.#troubled; }
  /** Auf eine Änderung kam keine brauchbare Antwort. Wiederholen darf sie niemand, aber wer den Ausgang klärt, muss davon wissen. */
  unanswered(): void { if (this.signal) this.#troubled = true; }
  /** Belegritter wird gerade beendet. Neues fängt nicht mehr an. */
  get finishing(): boolean { return this.#finishing; }

  /** Bricht ab, was die Aufgabe gerade tut, zu der dieser Aufruf gehört. */
  get signal(): AbortSignal | undefined {
    const mine = doing.getStore();
    return mine?.by === 'agent' ? this.#agents.get(mine.id)?.signal : mine && mine.id === this.#current ? this.#control.signal : undefined;
  }

  /** Fragt noch einmal, bis eine Antwort kommt. Nur für das, was sich gefahrlos wiederholen lässt. Außerhalb einer Aufgabe bleibt es bei einem Versuch, denn dort könnte es niemand anhalten. */
  async steadily<T>(ask: () => Promise<T>, troubleOf: (error: unknown) => Trouble | undefined, waitOf: (error: unknown) => number | undefined = () => undefined, tries?: number): Promise<T> {
    let first: unknown;
    try { return await ask(); } catch (error) { first = error; }
    const kind = troubleOf(first), { signal } = this;
    const { patienceMs } = this.#pace;
    // Manche bitten um Tage. So lange wartet niemand, dann lieber gleich Bescheid geben.
    const tooLate = (error: unknown, trouble: Trouble) => (waitOf(error) ?? 0) > patienceMs[trouble];
    if (!kind || !signal || signal.aborted || tooLate(first, kind)) throw first;
    this.#troubled = true;
    if (tries && kind === 'cloud') {
      let error = first;
      for (let attempt = 2; attempt <= tries; attempt++) {
        const pause = Math.max(this.#pace.tryMs * 2 ** (attempt - 2), waitOf(error) ?? 0);
        try {
          return await this.step('cloud', `Die KI antwortet gerade nicht. Ich probiere es noch einmal, Versuch ${attempt} von ${tries}.`, async () => {
            await sleep(pause, undefined, { signal }).catch(() => { throw new Stopped(); });
            return ask();
          }, true);
        } catch (again) {
          error = again;
          const still = troubleOf(again);
          // Ohne Internet kommt keine Anfrage an, also zählt auch keine.
          if (still === 'offline') return this.steadily(ask, troubleOf, waitOf, tries);
          if (!still || tooLate(again, still)) throw again;
        }
      }
      throw error;
    }
    const { firstMs, mostMs } = this.#pace, since = Date.now();
    return this.step('local', troubles[kind].waits, () => this.#awaiting(kind, async () => {
      let asked = waitOf(first);
      for (let wait = firstMs; ; wait = Math.min(wait * 2, mostMs)) {
        // Bittet die Gegenseite um eine längere Pause, bringt früheres Fragen nichts.
        await sleep(Math.max(wait, asked ?? 0), undefined, { signal }).catch(() => { throw new Stopped(); });
        try { return await ask(); } catch (error) {
          const still = troubleOf(error);
          asked = waitOf(error);
          if (!still || tooLate(error, still) || Date.now() - since > patienceMs[still]) throw error;
        }
      }
    }), true);
  }

  /** Ein kurzer Aussetzer ist keine Nachricht wert. Dauert es länger, erfährt es der Nutzer einmal, und auch, wenn es vorbei ist. */
  async #awaiting<T>(kind: Trouble, work: () => Promise<T>): Promise<T> {
    const now = this.#awaited.get(kind) ?? { count: 0, told: false }, { gone, back } = troubles[kind];
    now.count++;
    this.#awaited.set(kind, now);
    const timer = setTimeout(() => { if (!now.told) { now.told = true; this.tell(`${gone} Ich versuche es weiter und mache von selbst weiter, sobald es wieder geht.`); } }, this.#pace.tellMs);
    try {
      const result = await work();
      if (now.told) { now.told = false; this.tell(`${back} Ich mache weiter.`); }
      return result;
    } finally {
      clearTimeout(timer);
      if (--now.count === 0) this.#awaited.delete(kind);
    }
  }

  #startNext(): void {
    if (this.busy) return;
    const next = this.#line.shift();
    if (!next) return;
    this.#busy = true;
    next.start();
  }

  /** Hält alles an, mitten im Schritt. Was dabei unklar blieb, sieht die Aufgabe nach Weiter zuerst nach. Was ansteht, bleibt stehen, bis der Nutzer weitermachen lässt oder es verwirft. */
  pause(): void {
    if (this.#paused) return;
    this.#paused = true;
    for (const [id, control] of this.#agents) { this.#update(id, { stopping: true }); control.abort(new Stopped()); }
    // Wer einzeln abgebrochen ist, beginnt auch nach Weiter nicht noch einmal.
    this.#again = this.#busy && !this.#stopping;
    this.#halt(true);
    this.#changed();
  }
  resume(): void {
    if (!this.#paused) return;
    this.#paused = false;
    // Die Aufgabe kann noch dabei sein, abzubrechen. Das bringt sie zu Ende und fragt dann, ob sie von vorn beginnen soll.
    if (this.#again) this.#goOn?.(true);
    this.#goOn = undefined;
    this.#startNext();
    this.#changed();
  }
  /** Für eine unterbrochene Aufgabe: ob sie noch einmal von vorn beginnen soll. Kommt erst zurück, wenn der Nutzer sich entschieden hat. */
  async continued(): Promise<boolean> {
    if (this.#paused && this.#again && !await new Promise<boolean>((resolve) => { this.#goOn = resolve; })) return false;
    if (!this.#again) return false;
    // Zum Nachsehen darf sie Lexware wieder benutzen.
    if (this.#stopping) {
      this.#control = new AbortController();
      this.#stopping = false;
      this.#problems = [];
      if (this.#current !== undefined) this.#works = this.#works.map((w) => { if (w.id !== this.#current) return w; const { stopping: _, ...rest } = w; return rest; });
      this.#changed();
    }
    return true;
  }

  /** Bricht ab und verwirft, was läuft und ansteht. Mit Nummer nur diese eine Aufgabe. `spareAgents`: Der Agent, der das veranlasst, muss dem Nutzer noch antworten. */
  stop(work?: number, { spareAgents = false } = {}): void {
    if (work === undefined) this.#paused = false;
    const meant = (id: number | undefined) => work === undefined || id === work;
    for (const { refuse } of this.#line.filter((w) => meant(w.id))) refuse(new Stopped());
    this.#works = this.#works.filter((w) => w.state !== 'queued' || !meant(w.id));
    this.#line = this.#line.filter((w) => !meant(w.id));
    for (const [id, control] of this.#agents) if (meant(id) && !spareAgents) { this.#update(id, { stopping: true }); control.abort(new Stopped()); }
    if (meant(this.#current)) {
      this.#again = false;
      this.#halt(true);
      // Eine unterbrochene Aufgabe wartet auf Weiter. Wer sie jetzt anhält, will sie nicht mehr.
      this.#goOn?.(false);
      this.#goOn = undefined;
    }
    this.#changed();
  }
  /** Vor dem Beenden: Der angefangene Schritt darf noch zu Ende gehen. Wartet er nur auf eine Antwort, die nicht kommt, bricht er ab. */
  finish(): void {
    this.#finishing = true;
    for (const { refuse } of this.#line) refuse(new Stopped());
    this.#line = [];
    this.#paused = this.#again = false;
    for (const control of this.#agents.values()) control.abort(new Stopped());
    this.#halt(this.#awaited.size > 0);
    this.#goOn?.(false);
    this.#goOn = undefined;
  }
  /** Nur was gerade in Lexware dran ist. */
  stopRunning(): void {
    // Schließt der Nutzer das Fenster, während angehalten ist, will er danach trotzdem weitermachen können.
    if (!this.#paused) this.#again = false;
    // Wer nur auf eine Antwort wartet, merkt sonst nichts davon.
    this.#halt(this.#awaited.size > 0);
  }
  #halt(hard = false): void {
    if (!this.#busy) return;
    this.#stopping = true;
    // Nach Weiter gilt ein neues Signal. Auch ein zweiter Stopp im selben Anlauf muss es abbrechen.
    if (hard && !this.#control.signal.aborted) {
      this.#cut = true;
      this.#control.abort(new Stopped());
      for (const act of this.#onCut) act();
    }
    if (this.#current !== undefined) this.#update(this.#current, { stopping: true });
    this.#changed();
  }

  /** Ob gerade nichts Neues beginnen darf. */
  get busy(): boolean { return this.#busy || this.#paused; }
  get paused(): boolean { return this.#paused; }
  /** Ob gerade eine Antwort aus dem Netz ausbleibt. */
  get awaiting(): boolean { return this.#awaited.size > 0; }
  get stopping(): boolean { return this.#stopping; }
  /** Vor jedem Schritt, der etwas Neues anfängt. */
  mayContinue(): void { if (this.#stopping) throw new Stopped(); }

  async step<T>(channel: Step['channel'], text: string, work: () => Promise<T>, waits = false): Promise<T> {
    const task = doing.getStore(), step: Step = { id: this.#nextId++, at: this.#now().toISOString(), ...(task ? { work: task } : {}), channel, text, ...(waits ? { waits: true as const } : {}), state: 'running' };
    this.#steps = [...this.#steps, step].slice(-keptSteps);
    this.#changed();
    const finish = (state: Step['state']) => {
      // Dass er gewartet hat, ist danach uninteressant. Ein vergeblicher Versuch sähe sonst wie ein Fehler aus, obwohl er noch dabei ist.
      this.#steps = waits ? this.#steps.filter((s) => s.id !== step.id) : this.#steps.map((s) => s.id === step.id ? { ...s, state } : s);
      this.#changed();
    };
    try {
      if (this.signal?.aborted) throw new Stopped();
      const result = await work();
      finish('done');
      return result;
    } catch (error) {
      // Ein Stopp ist kein Problem. Sonst zählt der Grund und nicht der Name des Schritts.
      const stopped = isStop(error) || this.signal?.aborted === true;
      if (!stopped && !waits) this.#problems.push(explain(error));
      finish(stopped ? 'done' : 'failed');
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
  note(channel: Step['channel'], text: string, state: Exclude<Step['state'], 'running'> = 'done'): void {
    const work = doing.getStore();
    this.#lastNote = { id: this.#nextId++, at: this.#now().toISOString(), ...(work ? { work } : {}), channel, text, state };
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
/** Zeigt jede Anfrage und hält Aussetzer aus. Lesen lässt sich immer wiederholen, Schreibendes nur, wenn es diesen Rechner nie verlassen hat. */
export function watchedApi(api: Pick<PublicApi, 'get' | 'put' | 'post' | 'download' | 'upload' | 'attach'>, live: Live): Pick<PublicApi, 'get' | 'put' | 'post' | 'download' | 'upload' | 'attach'> {
  const read = <T>(ask: () => Promise<T>) => live.steadily(ask, troubleIn);
  const write = <T>(ask: () => Promise<T>) => live.steadily(ask, (error) => {
    const trouble = troubleIn(error);
    if (error instanceof NotSent) return trouble;
    if (trouble) live.unanswered();
    return undefined;
  });
  return {
    async get<T>(path: string): Promise<T> {
      // Rechnungen und erfasste Belege liegen in Lexware an verschiedenen Stellen. An der falschen nachzusehen ist kein Fehler, den der Nutzer sehen müsste.
      const found = await live.step('api', readings.find(([p]) => p.test(path))?.[1] ?? 'Ich lese in Lexware.', () => read(() => api.get<T>(path)).then((value) => ({ value }), (error: unknown) => {
        if (error instanceof LexwareError && error.status === 404) return { error };
        throw error;
      }));
      if ('error' in found) throw found.error;
      return found.value;
    },
    put: (path, body) => live.step('api', 'Ich trage einen Beleg in Lexware ein.', () => write(() => api.put(path, body))),
    post: (path, body) => live.step('api', path === '/vouchers' ? 'Ich lege in Lexware einen Beleg an.' : path === '/contacts' ? 'Ich lege in Lexware einen Kontakt an.' : 'Ich lege in Lexware einen Entwurf an.', () => write(() => api.post(path, body))),
    upload: (file, name, type) => live.step('api', `Ich lade ${name} zu Lexware hoch.`, () => write(() => api.upload(file, name, type))),
    attach: (voucherId, file, name, type) => live.step('api', `Ich hänge ${name} an den Beleg.`, () => write(() => api.attach(voucherId, file, name, type))),
    download: (id, resource, accept) => live.step('api', 'Ich lade einen Beleg herunter.', () => read(() => api.download(id, resource, accept))),
  };
}
