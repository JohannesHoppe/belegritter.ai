import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import type { Activity, Answer, Job, LiveEvent, NewJob, TransactionRow, Viewable } from '@protocol';
import { UiToast } from '../ui/toast/ui-toast';
import { Api, EVENT_SOURCE, errorMessage } from './api';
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
const NOTHING: Activity = { steps: [], browserOpen: false };

/** Was die Automatisierung gerade tut, und die Knöpfe dazu. Es läuft höchstens eine Aufgabe; solange eine läuft, startet oder eine Antwort gebucht wird, ist alles andere gesperrt. */
@Injectable({ providedIn: 'root' })
export class Live {
  private readonly api = inject(Api);
  private readonly books = inject(Books);
  private readonly toast = inject(UiToast);
  private readonly open = inject(EVENT_SOURCE);

  private source: EventSource | null = null;
  private retry: ReturnType<typeof setTimeout> | undefined;

  readonly connection = signal<'connecting' | 'open' | 'lost'>('connecting');
  readonly activity = signal<Activity>(NOTHING);
  readonly frame = signal<Frame | null>(null);
  /** Was der Nutzer im Gespräch sehen wollte. Jeder Wunsch ist ein neues Objekt, auch derselbe noch einmal. */
  readonly show = signal<Viewable | null>(null);
  readonly starting = signal<Job | null>(null);
  readonly answering = signal(false);
  /** Startzeit der Aufgabe, für die der Nutzer den Stopp gedrückt hat. */
  private readonly stopRequested = signal<string | null>(null);

  readonly running = computed(() => this.activity().running ?? null);
  readonly stopping = computed(() => {
    const running = this.running();
    return !!running && (running.stopping || this.stopRequested() === running.startedAt);
  });
  readonly busy = computed(() => !!this.running() || !!this.starting() || this.answering());
  /** Was läuft, als kurzer Titel; leer, solange nichts läuft. */
  readonly title = computed(() => {
    const running = this.running();
    if (running?.job === 'round') return ROUND;
    if (running) return running.job === 'answer' ? ANSWERING : JOBS[running.job].running;
    const starting = this.starting();
    if (starting) return JOBS[starting].running;
    return this.answering() ? ANSWERING : '';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.retry);
      this.source?.close();
    });
  }

  connect(): void {
    this.source?.close();
    const source = this.open('/api/events');
    this.source = source;
    // Was während einer Unterbrechung geschah, hat niemand gemeldet: nach jedem Verbinden neu laden.
    source.onopen = () => {
      this.connection.set('open');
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
      this.retry = setTimeout(() => this.connect(), RETRY_AFTER);
    };
  }

  /** Warum eine Aufgabe gerade nicht startet; leer, wenn sie startet. */
  blocked(job: Job): string {
    return this.blockedFor(JOBS[job].writes);
  }

  /** Ist das Fenster zu, bleibt sein letztes Bild stehen. */
  readonly frameTitle = computed(() =>
    this.activity().browserOpen ? 'Lexware-Fenster' : 'Letztes Bild aus dem Lexware-Fenster',
  );

  /** Dasselbe für jede andere Handlung; `writes` heißt, sie ändert etwas in Lexware. */
  blockedFor(writes: boolean): string {
    const stage = this.books.stage();
    if (!stage) return 'Einen Moment noch, deine Daten werden geladen.';
    if (writes && stage === 'read') {
      return 'Gesperrt, solange Belegritter nur ansieht. Umschalten kannst du oben im Band.';
    }
    if (this.connection() === 'lost') return 'Belegritter antwortet gerade nicht.';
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

  async stop(): Promise<void> {
    const running = this.running();
    if (!running || this.stopping()) return;
    this.stopRequested.set(running.startedAt);
    try {
      await firstValueFrom(this.api.stop());
    } catch (error) {
      this.stopRequested.set(null);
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

  /** Sagt Ja zu dem, was Belegritter zu einem Umsatz meint, so wie es gerade da steht. */
  confirmTransaction({ id, match }: Pick<TransactionRow, 'id' | 'match'>): Promise<boolean> {
    return this.settle(true, this.api.confirmTransaction(id, match?.message ?? ''), [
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

  /** Ja oder Nein im Gespräch. Ein Nein geht immer, auch während etwas läuft. */
  async answerChat(id: number, yes: boolean): Promise<void> {
    const blocked = yes && this.blockedFor(false);
    if (blocked) return this.toast.error(blocked);
    try {
      await firstValueFrom(this.api.answerChat(id, yes));
      this.books.chat.answered(id, yes);
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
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
