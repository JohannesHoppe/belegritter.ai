import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import type {
  AssistantSetup,
  Inbox,
  MailSetup,
  PhoneSetup,
  LiveEvent,
  LogRow,
  FollowUpRow,
  NoteRow,
  QuestionRow,
  ReceiptRow,
  Reports,
  RuleRow,
  SuggestionRow,
  TransactionRow,
} from '@protocol';
import { ON_PHONE } from '../phone/on-phone';
import { Api } from './api';
import { Talk } from './talk';

/** Geladene Daten, die beim Nachladen und nach einem Fehler stehen bleiben: Während einer Aufgabe lädt die Oberfläche oft nach, und eine Liste, die dabei kurz verschwindet, nähme die Übersicht. */
export class Loaded<T> {
  private readonly data = signal<T | undefined>(undefined);
  private running = false;
  private again = false;

  readonly value = this.data.asReadonly();
  readonly failed = signal(false);
  /** Was da ist, gilt nicht mehr, und das Neue ist noch unterwegs. */
  private readonly outdated = signal(false);
  /** Noch nie angekommen oder überholt, und es ist auch nichts schiefgegangen. */
  readonly loading = computed(
    () => (this.data() === undefined || this.outdated()) && !this.failed(),
  );

  constructor(private readonly fetch: () => Observable<T>) {}

  /** Lädt neu, was sich geändert hat, während niemand hinsah. Bis es da ist, darf niemand „Alles gebucht.“ lesen. */
  renew(): void {
    this.outdated.set(true);
    // Was beim letzten Mal scheiterte, sagt über diesen Abruf nichts.
    this.failed.set(false);
    this.reload();
  }

  /** Lädt neu. Kommt währenddessen ein weiterer Wunsch, folgt danach genau ein weiterer Abruf. */
  reload(): void {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    this.fetch().subscribe({
      next: (value) => {
        this.data.set(value);
        this.failed.set(false);
        this.finish();
      },
      error: () => {
        this.failed.set(true);
        this.finish();
      },
    });
  }

  /** Übernimmt, was schon feststeht, auch wenn das Nachladen danach scheitert. */
  patch(part: Partial<T>): void {
    this.data.update((data) => (data === undefined ? data : { ...data, ...part }));
  }

  private finish(): void {
    this.running = false;
    if (!this.again) {
      this.outdated.set(false);
      return;
    }
    this.again = false;
    this.reload();
  }
}

type Topic = Extract<LiveEvent, { type: 'changed' }>['what'][number];

/** Lange Listen, die nur eine einzige Seite oder die Ansicht eines Belegs braucht. */
const LISTS = [
  'receipts',
  'transactions',
  'rules',
  'suggestions',
  'notes',
  'reports',
  'log',
] as const satisfies readonly Topic[];
type List = (typeof LISTS)[number];
const isList = (topic: Topic): topic is List => (LISTS as readonly Topic[]).includes(topic);

/** Alles, was die Seiten anzeigen. Der Dienst `Live` stößt das Laden an. */
@Injectable({ providedIn: 'root' })
export class Books {
  private readonly api = inject(Api);
  /** Die gekoppelten Handys verwaltet nur der Rechner. */
  private readonly onPhone = inject(ON_PHONE);

  readonly overview = new Loaded(this.api.overview);
  readonly receipts = new Loaded<ReceiptRow[]>(this.api.receipts);
  readonly inbox = new Loaded<Inbox>(this.api.inbox);
  readonly mail = new Loaded<MailSetup>(this.api.mail);
  readonly phones = new Loaded<PhoneSetup>(this.api.phones);
  readonly assistant = new Loaded<AssistantSetup>(this.api.assistant);
  readonly questions = new Loaded<QuestionRow[]>(this.api.questions);
  readonly transactions = new Loaded<TransactionRow[]>(this.api.transactions);
  readonly rules = new Loaded<RuleRow[]>(this.api.rules);
  readonly suggestions = new Loaded<SuggestionRow[]>(this.api.suggestions);
  readonly reports = new Loaded<Reports>(this.api.reports);
  readonly chat = inject(Talk);
  readonly followUps = new Loaded<FollowUpRow[]>(this.api.followUps);
  readonly notes = new Loaded<NoteRow[]>(this.api.notes);
  readonly log = new Loaded<LogRow[]>(this.api.log);

  readonly stage = computed(() => this.overview.value()?.stage);
  /** Alles Unerledigte zusammen; danach richtet sich das Bürokratiemonster. */
  readonly openCount = computed(() => {
    const open = this.overview.value()?.open;
    return open ? open.receipts + open.questions + open.transactions : 0;
  });

  /** Etwas, das auf einer Seite steht, konnte nicht geladen werden. */
  readonly failing = computed(() =>
    [...LISTS, 'overview' as const, 'inbox' as const, 'questions' as const].some((topic) =>
      this[topic].failed(),
    ),
  );

  /** So viele offene Flächen zeigen diese Liste gerade. */
  private readonly shown = new Map<List, number>();
  /** Hat sich geändert, seit das Handy sie geladen hat. */
  private readonly stale = new Set<List>();

  /** Gehört in den Aufbau jeder Fläche, die solche Listen zeigt. Am Handy geht jeder Abruf über den Vermittler, deshalb lädt es sie nur, solange jemand sie sieht. */
  needs(...lists: List[]): void {
    for (const list of lists) {
      this.shown.set(list, (this.shown.get(list) ?? 0) + 1);
      const failed = this.onPhone && this[list].failed();
      if (this.stale.delete(list) || failed) this[list].renew();
    }
    inject(DestroyRef).onDestroy(() => {
      for (const list of lists) this.shown.set(list, (this.shown.get(list) ?? 1) - 1);
    });
  }

  reload(
    topics: readonly Topic[] = [
      'overview',
      'chat',
      'inbox',
      'mail',
      ...(this.onPhone ? [] : ['phones' as const]),
      'assistant',
      'receipts',
      'questions',
      'transactions',
      'rules',
      'suggestions',
      'reports',
      'log',
      'notes',
      'followUps',
    ],
  ): void {
    for (const topic of topics) {
      if (this.onPhone && isList(topic) && !this.shown.get(topic)) this.stale.add(topic);
      else this[topic].reload();
    }
  }
}
