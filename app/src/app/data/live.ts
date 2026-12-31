import { DestroyRef, DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, map, type Observable } from 'rxjs';
import type {
  Activity,
  Answer,
  ReadAgain,
  Job,
  LiveEvent,
  NewJob,
  Task,
  TransactionRow,
  Viewable,
  Work,
} from '@protocol';
import { Backoff, steadyMs } from '../shared/backoff';
import { UiToast } from '../ui/toast/ui-toast';
import { Api, EVENTS_URL, EVENT_SOURCE, type EventStream, errorMessage } from './api';
import { ON_PHONE } from '../phone/on-phone';
import { Books } from './books';
import { JOBS } from './jobs';

export interface Frame {
  src: string;
  width: number;
  height: number;
}

const RETRY_AFTER = 2000;
const ANSWERING = 'Deine Antwort wird erledigt';
const ROUND = 'Ich sehe nach neuen Belegen';
const NOTHING: Activity = { works: [], steps: [], browserOpen: false };

const jobTitle = (job: Task) =>
  job === 'round' ? ROUND : job === 'answer' ? ANSWERING : JOBS[job].running;
/** Worum es bei einer Aufgabe geht, in den Worten des Nutzers, soweit sie von ihm kommt. */
export const workTitle = ({ title, job }: Pick<Work, 'title' | 'job'>) =>
  title || (job ? jobTitle(job) : 'Aufgabe');

/** Was die Automatisierung gerade tut, und die Knöpfe dazu. Es läuft höchstens eine Aufgabe; solange eine läuft, startet oder eine Antwort gebucht wird, ist alles andere gesperrt. */
@Injectable({ providedIn: 'root' })
export class Live {
  private readonly api = inject(Api);
  private readonly books = inject(Books);
  private readonly toast = inject(UiToast);
  private readonly open = inject(EVENT_SOURCE);
  private readonly router = inject(Router);
  private readonly onPhone = inject(ON_PHONE);

  private source: EventStream | null = null;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private readonly document = inject(DOCUMENT);
  /** Nur am Handy, denn dort geht jeder Versuch über den Vermittler. */
  private readonly backoff = new Backoff(RETRY_AFTER, 30_000);
  private openedAt: number | undefined;

  readonly connection = signal<'connecting' | 'open' | 'lost'>('connecting');
  readonly activity = signal<Activity>(NOTHING);
  readonly frame = signal<Frame | null>(null);
  /** Was der Nutzer im Gespräch sehen wollte. Jeder Wunsch ist ein neues Objekt, auch derselbe noch einmal. */
  readonly show = signal<Viewable | null>(null);
  readonly starting = signal<Job | null>(null);
  readonly answering = signal(false);
  /** Fragen aus dem Gespräch, deren Antwort noch unterwegs ist. */
  private readonly answered = new Set<number>();
  /** Der Nutzer hat gerade auf Stopp gedrückt, und der Server hat es noch nicht bestätigt. */
  private readonly stopRequested = signal(false);

  readonly running = computed(() => this.activity().running ?? null);
  /** Was gerade läuft, auch neben Lexware, und was danach kommt. */
  readonly now = computed(() => this.activity().works.filter((w) => w.state === 'running'));
  readonly next = computed(() => this.activity().works.filter((w) => w.state === 'queued'));
  /** Antwortet die KI gerade nicht, steht hier, dass er es weiter versucht. */
  readonly waits = computed(
    () =>
      this.activity()
        .steps.filter((s) => s.waits && s.state === 'running' && s.work?.by === 'agent')
        .at(-1)?.text,
  );
  readonly paused = computed(() => !!this.activity().paused);
  /** Ob es etwas anzuhalten oder fortzusetzen gibt. */
  readonly active = computed(
    () => this.paused() || !!this.running() || this.activity().works.length > 0,
  );
  readonly stopping = computed(() => this.stopRequested() || !!this.running()?.stopping);
  readonly busy = computed(
    () => !!this.running() || !!this.starting() || this.answering() || this.paused(),
  );
  /** Was läuft, als kurzer Titel; leer, solange nichts läuft. */
  readonly title = computed(() => {
    const running = this.running();
    if (running) {
      const work = this.now().find((w) => w.by === 'code');
      return work ? workTitle(work) : jobTitle(running.job);
    }
    const starting = this.starting();
    if (starting) return JOBS[starting].running;
    return this.answering() ? ANSWERING : '';
  });

  /** Ein Druck auf einen Knopf ist auf dem Weg ins Gespräch. */
  readonly asking = signal(false);

  constructor() {
    // Im Hintergrund verbindet sich das Handy nicht neu. Kommt der Nutzer zurück, wartet es nicht.
    const seen = () => {
      clearTimeout(this.retry);
      if (this.document.visibilityState === 'visible' && this.source?.readyState === 2)
        this.connect();
    };
    if (this.onPhone) this.document.addEventListener('visibilitychange', seen);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('visibilitychange', seen);
      clearTimeout(this.retry);
      this.source?.close();
    });
  }

  /** Bringt etwas ins Gespräch. Dort steht vor dem Ja, was dann geschieht. */
  async askInChat(press: Parameters<Api['press']>[0]): Promise<void> {
    if (this.asking()) return;
    this.asking.set(true);
    try {
      await firstValueFrom(this.api.press(press));
      await this.router.navigateByUrl('/');
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.asking.set(false);
    }
  }

  connect(): void {
    this.source?.close();
    const source = this.open(EVENTS_URL);
    this.source = source;
    // Was während einer Unterbrechung geschah, hat niemand gemeldet: nach jedem Verbinden neu laden.
    source.onopen = () => {
      this.connection.set('open');
      this.openedAt = Date.now();
      this.books.reload();
    };
    source.onmessage = (message: MessageEvent<string>) =>
      this.receive(JSON.parse(message.data) as LiveEvent);
    source.onerror = () => {
      if (this.connection() === 'connecting') this.books.reload();
      this.connection.set('lost');
      // Der Browser verbindet sich nach einem Abbruch selbst neu, nach einer Absage nicht.
      if (source.readyState !== 2) return;
      clearTimeout(this.retry);
      if (!this.onPhone) this.retry = setTimeout(() => this.connect(), RETRY_AFTER);
      else this.retryFromPhone();
    };
  }

  private retryFromPhone(): void {
    if (this.openedAt !== undefined && Date.now() - this.openedAt >= steadyMs) this.backoff.reset();
    this.openedAt = undefined;
    if (this.document.visibilityState === 'visible')
      this.retry = setTimeout(() => this.connect(), this.backoff.next());
  }

  /** Warum eine Aufgabe gerade nicht startet; leer, wenn sie startet. */
  blocked(job: Job): string {
    return this.blockedFor(JOBS[job].writes);
  }

  /** Ist das Fenster zu, bleibt sein letztes Bild stehen. */
  readonly frameTitle = computed(() =>
    this.activity().browserOpen ? 'Lexware-Fenster' : 'Letztes Bild aus dem Lexware-Fenster',
  );

  /** Warum im Gespräch gerade kein Ja möglich ist. */
  blockedToAsk(): string {
    if (!this.books.stage()) return 'Einen Moment noch, deine Daten werden geladen.';
    return this.connection() === 'lost' ? 'Der Belegritter antwortet gerade nicht.' : '';
  }

  /** Dasselbe für jede andere Handlung; `writes` heißt, sie ändert etwas in Lexware. */
  blockedFor(writes: boolean): string {
    const stage = this.books.stage();
    if (!stage) return 'Einen Moment noch, deine Daten werden geladen.';
    if (writes && stage === 'read') {
      return (
        'Gesperrt, solange der Belegritter nur ansieht. ' +
        (this.onPhone ? 'Umschalten kannst du am Rechner.' : 'Umschalten kannst du oben im Band.')
      );
    }
    if (this.connection() === 'lost') return 'Der Belegritter antwortet gerade nicht.';
    if (this.paused()) return 'Du hast angehalten. Drück auf Weiter, dann geht es wieder.';
    if (this.busy()) return 'Es läuft schon etwas. Warte, bis es fertig ist, oder halte es an.';
    return '';
  }

  async start(job: Job, only: Omit<NewJob, 'job'> = {}): Promise<void> {
    const blocked = this.blocked(job);
    if (blocked) return this.toast.error(blocked);
    this.starting.set(job);
    try {
      await firstValueFrom(this.api.startJob({ job, ...only }));
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.starting.set(null);
    }
  }

  /** Hält alles an. Danach geht es mit `resume` weiter, oder `discard` räumt es ab. */
  async stop(): Promise<void> {
    if (!this.active() || this.paused() || this.stopping()) return;
    this.stopRequested.set(true);
    try {
      await firstValueFrom(this.api.pause());
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.stopRequested.set(false);
    }
  }

  readonly resume = () => this.tell(this.api.resume());
  readonly discard = () => this.tell(this.api.stop());
  readonly cancel = (work: number) => this.tell(this.api.stop(work));

  private async tell(request: Observable<void>): Promise<void> {
    try {
      await firstValueFrom(request);
    } catch (error) {
      this.toast.error(errorMessage(error));
    }
  }

  /** Beantwortet eine Rückfrage. Kommt erst zurück, wenn gebucht und nachgesehen ist. */
  answer(id: number, answer: Answer): Promise<boolean> {
    return this.settle(answer.answer === 'book', this.api.answer(id, answer), [
      'overview',
      'questions',
      'receipts',
      'log',
    ]);
  }

  /** Schickt genau diesen Beleg an den KI-Anbieter. Liefert die Rückfrage, die daraus wurde. */
  async readAgain(id: number): Promise<ReadAgain | undefined> {
    let answer: ReadAgain | undefined;
    await this.settle(true, this.api.readAgain(id).pipe(map((a) => void (answer = a))), [
      'overview',
      'questions',
      'receipts',
    ]);
    return answer;
  }

  /** Sagt Ja zu dem, was Belegritter zu einem Umsatz meint, so wie es gerade da steht. */
  confirmTransaction({ id, match }: Pick<TransactionRow, 'id' | 'match'>): Promise<boolean> {
    return this.settle(true, this.api.confirmTransaction(id, match?.message ?? ''), [
      'overview',
      'transactions',
      'log',
    ]);
  }

  /** Erklärt eine Abbuchung für privat, zu der Belegritter nichts weiß. */
  bookPrivate({ id, match }: Pick<TransactionRow, 'id' | 'match'>): Promise<boolean> {
    return this.settle(true, this.api.bookPrivate(id, match?.message ?? ''), [
      'overview',
      'transactions',
      'log',
    ]);
  }

  /** Sagt, wie eine unklare Änderung ausging. In Lexware ändert das nichts. */
  settleEntry(id: number, happened: boolean): Promise<boolean> {
    return this.settle(false, this.api.settleEntry(id, happened), ['overview', 'log']);
  }

  remind(id: string): Promise<boolean> {
    return this.settle(true, this.api.remind(id), ['reports', 'log']);
  }

  /** Ja oder Nein im Gespräch. Läuft gerade etwas, stellt sich das Freigegebene an. */
  async answerChat(id: number, yes: boolean, also = false): Promise<void> {
    const blocked = yes && this.blockedToAsk();
    if (blocked) return this.toast.error(blocked);
    // Der Server bestätigt sofort und schreibt ins Gespräch, wie es ausging. Die Knöpfe verschwinden schon vorher.
    if (this.answered.has(id)) return;
    this.answered.add(id);
    const undo = this.books.chat.answered(id, yes);
    try {
      await firstValueFrom(this.api.answerChat(id, yes, also));
    } catch (error) {
      undo();
      this.books.chat.refetch(id);
      this.toast.error(errorMessage(error));
    } finally {
      this.answered.delete(id);
      this.books.reload(['chat']);
    }
  }

  private async settle(
    writes: boolean,
    request: Observable<void>,
    changes: Parameters<Books['reload']>[0],
  ): Promise<boolean> {
    const blocked = this.blockedFor(writes);
    if (blocked) {
      this.toast.error(blocked);
      return false;
    }
    this.answering.set(true);
    try {
      await firstValueFrom(request);
      return true;
    } catch (error) {
      this.toast.error(errorMessage(error));
      return false;
    } finally {
      this.answering.set(false);
      this.books.reload(changes);
    }
  }

  private receive(event: LiveEvent): void {
    if (event.type === 'frame') {
      const { jpeg, width, height } = event;
      this.frame.set({ src: `data:image/jpeg;base64,${jpeg}`, width, height });
    } else if (event.type === 'show') {
      this.show.set(event.what);
    } else if (event.type === 'changed') {
      this.books.reload(event.what);
    } else {
      const next = event.activity.running?.startedAt;
      // Eine neue Aufgabe beginnt ohne das Bild der vorigen.
      if (next && next !== this.running()?.startedAt) this.frame.set(null);
      if (next) this.starting.set(null);
      // Ist die Live-Spalte zu, erführe sonst niemand, dass eine Aufgabe scheiterte. Runden berichten im Gespräch, Antworten an Ort und Stelle.
      const before = this.running();
      const last = event.activity.steps.at(-1);
      if (before && !next && !['round', 'answer'].includes(before.job) && last?.state === 'failed')
        this.toast.error(last.text);
      this.activity.set(event.activity);
    }
  }
}
