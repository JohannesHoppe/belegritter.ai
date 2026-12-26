import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import type { Job } from '@protocol';
import { Books } from '../../data/books';
import { JOBS } from '../../data/jobs';
import { Live } from '../../data/live';
import { plural } from '../../shared/plural';
import { UiPage } from '../../ui/page/ui-page';
import { AssistantCard } from '../assistant/assistant-card';
import { ChatInput } from '../shared/chat-input';
import { JobButton } from '../shared/job-button';
import { LoadError } from '../shared/load-error';
import { Dragon, dragonMood } from './dragon';

/** Startseite: wie groß der Berg ist, was auf den Nutzer wartet und was er anstoßen kann. */
@Component({
  selector: 'app-overview',
  imports: [
    AssistantCard,
    ChatInput,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    UiPage,
    JobButton,
    LoadError,
    Dragon,
  ],
  templateUrl: './overview.html',
  styleUrl: './overview.scss',
})
export class OverviewPage {
  readonly books = inject(Books);
  readonly live = inject(Live);
  readonly jobs = JOBS;
  private readonly router = inject(Router);

  readonly overview = this.books.overview.value;
  readonly count = this.books.openCount;
  readonly mood = computed(() => dragonMood(this.count()));
  readonly headline = computed(() =>
    this.count() === 0
      ? this.overview()?.transactionsRead === false
        ? 'Kein Zettel wartet. Deine Umsätze habe ich noch nicht gesehen.'
        : 'Alles erledigt. Gut gekämpft!'
      : `${plural(this.count(), 'Zettel wartet', 'Zettel warten')}`,
  );

  /** Die Antwort steht im Gespräch, also geht es dort weiter. */
  openChat(): void {
    void this.router.navigate(['/']);
  }

  readonly waiting = computed(() => {
    const o = this.overview();
    if (!o) return [];
    return [
      {
        link: '/rueckfragen',
        icon: 'question',
        count: o.open.questions,
        label: o.open.questions === 1 ? 'Rückfrage' : 'Rückfragen',
        note: o.open.questions ? 'Der Belegritter braucht deine Antwort.' : 'Keine Frage offen.',
      },
      {
        link: '/belege',
        icon: 'receipt',
        count: o.open.receipts,
        label: o.open.receipts === 1 ? 'offener Beleg' : 'offene Belege',
        note: `${o.done.receipts} erledigt`,
      },
      {
        link: '/umsaetze',
        icon: 'card',
        count: o.open.transactions,
        label: o.open.transactions === 1 ? 'offener Umsatz' : 'offene Umsätze',
        note: o.transactionsRead ? `${o.done.transactions} erledigt` : 'Noch nicht geholt.',
      },
    ];
  });

  /** Im Übungsbetrieb gibt es kein Lexware-Konto, an dem man sich anmelden könnte. */
  readonly needsSignIn = computed(() => {
    const o = this.overview();
    return !!o && o.stage !== 'practice' && o.signedIn !== true;
  });
  readonly needsReading = computed(() => this.overview()?.canRead === false);
  /** Was zuerst fehlt, steht zuerst und ist die Primäraktion. */
  readonly startable = computed<Job[]>(() => [
    ...(this.needsReading() ? (['loadReading'] as const) : []),
    ...(this.needsSignIn() ? (['signIn'] as const) : []),
    'previewReceipts',
    'bookReceipts',
    'readTransactions',
    'linkTransactions',
  ]);
}
