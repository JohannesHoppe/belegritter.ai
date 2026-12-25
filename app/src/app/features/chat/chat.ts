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
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import type { ChatMessage, ChatTarget } from '@protocol';
import { Books } from '../../data/books';
import { Live } from '../../data/live';
import { moment } from '../../shared/format';
import { UiPage } from '../../ui/page/ui-page';
import { ChatInput } from '../shared/chat-input';
import { LoadError } from '../shared/load-error';
import { SalesPreviewView } from '../shared/sales-preview';
import { ShowButtons } from '../viewer/show-buttons';

const TARGETS: Record<ChatTarget, { link: string; fragment?: string; label: string }> = {
  overview: { link: '/', label: 'Zur Übersicht' },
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
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    ChatInput,
    LoadError,
    SalesPreviewView,
    ShowButtons,
    UiPage,
  ],
  templateUrl: './chat.html',
  styleUrl: './chat.scss',
})
export class ChatPageView {
  readonly talk = inject(Books).chat;
  readonly live = inject(Live);
  private readonly injector = inject(Injector);
  private readonly end = viewChild<ElementRef<HTMLElement>>('end');

  readonly targets = TARGETS;
  readonly moment = moment;
  readonly searching = signal(false);
  readonly answering = signal<number | null>(null);
  private readonly newest = computed(() => this.talk.messages().at(-1));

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
      afterNextRender(() => this.end()?.nativeElement.scrollIntoView({ block: 'end' }), {
        injector: this.injector,
      });
    });
  }

  toggleSearch(): void {
    this.searching.update((on) => !on);
    if (!this.searching()) void this.talk.find('');
  }

  blocked(message: ChatMessage): string {
    return this.answering() === message.id ? '' : this.live.blockedFor(false);
  }

  async answer(id: number, yes: boolean): Promise<void> {
    // Ein Nein geht auch, während ein anderes Ja noch läuft.
    if (!yes && this.answering() !== null) return this.live.answerChat(id, false);
    if (this.answering() !== null) return;
    this.answering.set(id);
    await this.live.answerChat(id, yes);
    this.answering.set(null);
  }
}
