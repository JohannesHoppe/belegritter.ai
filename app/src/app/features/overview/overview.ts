import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import type { FollowUpRow, Job } from '@protocol';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { JOBS } from '../../data/jobs';
import { Live } from '../../data/live';
import { ON_PHONE } from '../../phone/on-phone';
import { Push } from '../../phone/push';
import { day, euro } from '../../shared/format';
import { plural } from '../../shared/plural';
import { UiPage } from '../../ui/page/ui-page';
import { UiToast } from '../../ui/toast/ui-toast';
import { AssistantCard } from '../assistant/assistant-card';
import { PhoneCard } from '../phone/phone-card';
import { PushCard } from '../phone/push-card';
import { ChatInput } from '../shared/chat-input';
import { JobButton } from '../shared/job-button';
import { LoadError } from '../shared/load-error';
import { Monster, monsterMood } from './monster';

/** Startseite: wie groß der Berg ist, was auf den Nutzer wartet und was er anstoßen kann. */
@Component({
  selector: 'app-overview',
  imports: [
    AssistantCard,
    PhoneCard,
    PushCard,
    ChatInput,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    UiPage,
    JobButton,
    LoadError,
    Monster,
  ],
  templateUrl: './overview.html',
  styleUrl: './overview.scss',
})
export class OverviewPage {
  readonly books = inject(Books);
  readonly live = inject(Live);
  readonly jobs = JOBS;
  readonly onPhone = inject(ON_PHONE);
  readonly push = inject(Push);
  readonly day = day;
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);
  private readonly router = inject(Router);

  readonly overview = this.books.overview.value;
  readonly count = this.books.openCount;
  readonly mood = computed(() => monsterMood(this.count()));
  /** Um diese Belege kümmert sich der Nutzer selbst. */
  private readonly left = computed(() => this.overview()?.open.left ?? 0);
  readonly headline = computed(() =>
    this.count() === 0
      ? this.overview()?.transactionsRead === false
        ? 'Alle Belege sind erledigt. Deine Umsätze habe ich noch nicht gesehen.'
        : this.left()
          ? `Bei mir ist alles erledigt. ${plural(this.left(), 'Beleg liegt', 'Belege liegen')} noch bei dir.`
          : 'Alles gebucht und zugeordnet. Gut gekämpft!'
      : `Noch offen: ${this.openThings()}`,
  );
  /** Dieselben Zahlen wie auf den Kacheln darunter, damit niemand rätselt, was gezählt wurde. */
  private openThings(): string {
    const { questions = 0, receipts = 0, transactions = 0 } = this.overview()?.open ?? {};
    const things = [
      ...(questions ? [plural(questions, 'Rückfrage', 'Rückfragen')] : []),
      ...(receipts ? [plural(receipts, 'neuer Beleg', 'neue Belege')] : []),
      ...(transactions ? [plural(transactions, 'Umsatz', 'Umsätze')] : []),
    ];
    return new Intl.ListFormat('de').format(things);
  }

  /** Was schon vorbei ist, steht rot ganz oben, was bald fällig ist, weiter unten. */
  /** Am Handy lassen sich die Termine nicht ändern. */
  readonly lateRate = computed(
    () => !this.onPhone && !!this.overview()?.late.rows.some((r) => r.id.startsWith('rate:')),
  );
  readonly overdue = computed(() => this.overview()?.missing.filter((m) => m.overdue) ?? []);
  readonly soon = computed(() => this.overview()?.missing.filter((m) => !m.overdue) ?? []);

  readonly moreLate = computed(() => {
    const more = this.overview()?.late.more;
    return more
      ? `Dazu ${more.count === 1 ? 'kommt' : 'kommen'} ${plural(more.count, 'weitere Rechnung', 'weitere Rechnungen')} über ${more.count === 1 ? '' : 'zusammen '}${euro(more.cents)}.`
      : undefined;
  });

  readonly toPay = computed(() => {
    const pay = this.overview()?.toPay;
    if (!pay?.count) return undefined;
    const names = pay.names.length <= 3 ? ` (${pay.names.join('; ')})` : '';
    return `${plural(pay.count, 'Rechnung ist', 'Rechnungen sind')} noch zu bezahlen${pay.count === 1 && names ? '' : `, zusammen ${euro(pay.cents)}`}${names}`;
  });
  /** Ein Rest ist oft Skonto oder ein Guthaben. Wer ihn überweist, zahlt dann zu viel. */
  readonly rests = computed(() => this.overview()?.toPay.rests.join('; '));

  constructor() {
    // Ohne Antwort des Browsers fehlt nur die Karte.
    if (this.onPhone) this.push.load().catch(() => undefined);
  }

  /** Die Antwort steht im Gespräch, also geht es dort weiter. */
  openChat(): void {
    void this.router.navigate(['/']);
  }

  async strike(followUp: FollowUpRow): Promise<void> {
    try {
      await firstValueFrom(this.api.deleteFollowUp(followUp.id));
      this.toast.success('Entfernt.');
    } catch (error) {
      this.toast.error(errorMessage(error));
    }
    this.books.reload(['followUps']);
  }

  readonly waiting = computed(() => {
    const o = this.overview();
    if (!o) return [];
    return [
      {
        link: '/rueckfragen',
        icon: 'question',
        count: o.open.questions,
        /** Orange heißt: Hier bist du dran. */
        turn: o.open.questions > 0,
        label: o.open.questions === 1 ? 'Rückfrage' : 'Rückfragen',
        note: o.open.fraud
          ? `Vorsicht, möglicher Betrug bei ${o.open.fraud === 1 ? 'einem Beleg' : `${o.open.fraud} Belegen`}.`
          : o.open.questions
            ? 'Der Belegritter braucht deine Antwort.'
            : 'Keine Frage offen.',
      },
      {
        link: '/belege',
        icon: 'receipt',
        count: o.open.receipts,
        turn: false,
        label: o.open.receipts === 1 ? 'neuer Beleg' : 'neue Belege',
        note: `${o.done.receipts} gebucht${o.open.questions ? `, ${o.open.questions} mit Rückfrage` : ''}${o.open.left ? `, ${o.open.left} bei dir` : ''}`,
      },
      {
        link: '/umsaetze',
        icon: 'card',
        count: o.transactionsRead ? o.open.transactions : undefined,
        turn: false,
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
