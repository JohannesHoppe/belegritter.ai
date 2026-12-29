import { Injectable, computed, inject, signal } from '@angular/core';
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
  /** Noch nie angekommen, und es ist auch nichts schiefgegangen. */
  readonly loading = computed(() => this.data() === undefined && !this.failed());

  constructor(private readonly fetch: () => Observable<T>) {}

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
    if (!this.again) return;
    this.again = false;
    this.reload();
  }
}

type Topic = Extract<LiveEvent, { type: 'changed' }>['what'][number];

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

  reload(
    topics: readonly Topic[] = [
      'overview',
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
      'chat',
      'notes',
      'followUps',
    ],
  ): void {
    for (const topic of topics) this[topic].reload();
  }
}
