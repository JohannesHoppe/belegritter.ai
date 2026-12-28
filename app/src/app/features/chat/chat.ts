import {
  DestroyRef,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Clipboard } from '@angular/cdk/clipboard';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import type { ChatMessage, ChatTarget } from '@protocol';
import { Books } from '../../data/books';
import { Live } from '../../data/live';
import { scrollToView } from '../../shared/scroll';
import { day, glued, moment } from '../../shared/format';
import { UiPage } from '../../ui/page/ui-page';
import { UiSheet } from '../../ui/sheet/ui-sheet';
import { UiToast } from '../../ui/toast/ui-toast';
import { AnswerButtons } from '../shared/answer-buttons';
import { AssistantSheet } from '../assistant/assistant-sheet';
import { ChatInput } from '../shared/chat-input';
import { LoadError } from '../shared/load-error';
import { SalesPreviewView } from '../shared/sales-preview';
import { MailCard } from '../receipts/mail-card';
import { ReadAloud } from './read-aloud';
import { ShowButtons } from '../viewer/show-buttons';

const TARGETS: Record<
  Exclude<ChatTarget, 'assistant' | 'mail'>,
  { link: string; fragment?: string; label: string }
> = {
  overview: { link: '/uebersicht', label: 'Zur Übersicht' },
  limit: { link: '/uebersicht', fragment: 'assistent', label: 'Zum Assistenten' },
  questions: { link: '/rueckfragen', label: 'Zu den Rückfragen' },
  receipts: { link: '/belege', label: 'Zu den Belegen' },
  transactions: { link: '/umsaetze', label: 'Zu den Umsätzen' },
  reports: { link: '/berichte', label: 'Zu den Berichten' },
  rules: { link: '/regeln', label: 'Zu den Regeln' },
  notes: { link: '/regeln', fragment: 'merkzettel', label: 'Zum Merkzettel' },
  log: { link: '/logbuch', label: 'Zum Logbuch' },
};

/** Die eine, fortlaufende Unterhaltung. Aufgaben stehen darin in den Worten des Nutzers. */
@Component({
  selector: 'app-chat',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    AnswerButtons,
    ChatInput,
    LoadError,
    MailCard,
    SalesPreviewView,
    ShowButtons,
    UiPage,
  ],
  providers: [ReadAloud],
  templateUrl: './chat.html',
  styleUrl: './chat.scss',
})
export class ChatPageView {
  readonly talk = inject(Books).chat;
  readonly live = inject(Live);
  private readonly sheet = inject(UiSheet);
  private readonly injector = inject(Injector);
  private readonly end = viewChild<ElementRef<HTMLElement>>('end');

  readonly targets = TARGETS;
  readonly moment = moment;
  readonly day = day;
  /** Mehr Quellen auf einmal erschlagen den Leser, die übrigen klappt er auf. */
  readonly shownSources = 2;
  /** Wo der Nutzer etwas gleich beantragt, steht als Knopf über den Quellen. */
  readonly formsOf = (m: ChatMessage) => (m.sources ?? []).filter((s) => s.form);
  readonly sourcesOf = (m: ChatMessage) => {
    const list = (m.sources ?? []).filter((s) => !s.form);
    return list.length > 0 ? list : undefined;
  };
  /** In einer Vorlage kennt Angular den Typ der übergebenen Liste nicht. */
  readonly asSources = (list: NonNullable<ChatMessage['sources']>) => list;
  readonly glued = glued;
  readonly searching = signal(false);
  /** Verbinden lässt sich das Postfach nur an der letzten Stelle, die danach fragt. */
  readonly mailAt = computed(
    () =>
      this.talk
        .messages()
        .filter((m) => m.page === 'mail')
        .at(-1)?.id,
  );
  /** Eine Erklärung steht über der Frage, zu der sie gehört, damit man sie vor dem Knopf liest. */
  readonly messages = computed(() => {
    const all = this.talk.messages();
    const ids = new Set(all.map((m) => m.id));
    const isAhead = (m: ChatMessage) => m.ahead !== undefined && ids.has(m.ahead);
    return all
      .filter((m) => !isAhead(m))
      .flatMap((m) => [...all.filter((a) => a.ahead === m.id), m]);
  });
  /** Jedes Nachladen bringt neue Objekte. Bewegen soll sich nur etwas, wenn auch etwas anderes dasteht. */
  private readonly newest = computed(() => this.talk.messages().at(-1), {
    equal: (a, b) => a?.id === b?.id && a?.state === b?.state && a?.text === b?.text,
  });

  readonly aloud = inject(ReadAloud);
  private readonly clipboard = inject(Clipboard);
  private readonly toast = inject(UiToast);
  /** Ein Haken am Knopf zeigt, dass es geklappt hat. */
  readonly copied = signal<number | undefined>(undefined);
  readonly whole = (m: ChatMessage) => [m.text, ...(m.items ?? [])].join('\n');

  copy(m: ChatMessage): void {
    if (this.clipboard.copy(this.whole(m))) this.copied.set(m.id);
    else this.toast.error('Das ließ sich nicht kopieren.');
  }

  setUpAssistant(): void {
    this.sheet.open(AssistantSheet, null);
  }

  constructor() {
    // Eine vergessene Suche versteckte sonst beim nächsten Öffnen alles Neue.
    inject(DestroyRef).onDestroy(() => {
      if (this.talk.search()) void this.talk.find('');
    });
    // Was neu dazukommt oder sich am Ende ändert, soll zu sehen sein. Ältere Seiten bewegen nichts.
    effect(() => {
      this.newest();
      this.talk.thinking();
      if (untracked(this.talk.search)) return;
      afterNextRender(() => scrollToView(this.end()?.nativeElement, 'end'), {
        injector: this.injector,
      });
    });
  }

  /** Während der Suche stehen nur Treffer da, der eigene Satz und die Antwort fehlten. */
  showNewest(): void {
    if (this.searching()) this.toggleSearch();
  }

  toggleSearch(): void {
    this.searching.update((on) => !on);
    if (!this.searching()) void this.talk.find('');
  }
}
