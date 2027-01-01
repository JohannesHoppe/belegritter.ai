import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { Books } from '../data/books';
import { Live } from '../data/live';
import { Viewer } from '../features/viewer/viewer';
import { ON_PHONE } from '../phone/on-phone';
import { readStored, writeStored } from '../shared/device-storage';
import { UiBreakpoints } from '../ui/breakpoints';
import { LiveAnnouncer } from './live-announcer';
import { LivePanel } from './live-panel';
import { NewVersion } from './new-version';
import { RecordingBar } from './recording-bar';
import { ShellState } from './shell-state';
import { StageBar } from './stage-bar';
import { StageSwitch } from './stage-switch';
import { StopButton } from './stop-button';
import { SubscriptionBar } from './subscription-bar';
import { TariffBar } from './tariff-bar';

interface NavSection {
  title?: string;
  items: { label: string; icon: string; link: string; badge?: number }[];
}

/** Die Hülle: oben das Band, solange er nicht arbeitet, links die Navigation (am Desktop einklappbar, darunter eine Schublade), in der Mitte die Seite, rechts die Live-Spalte. */
@Component({
  selector: 'app-shell',
  imports: [
    RouterLink,
    RouterLinkActive,
    MatSidenavModule,
    MatToolbarModule,
    MatListModule,
    MatButtonModule,
    MatIconModule,
    LiveAnnouncer,
    LivePanel,
    NewVersion,
    RecordingBar,
    StageBar,
    StageSwitch,
    StopButton,
    SubscriptionBar,
    TariffBar,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  readonly bp = inject(UiBreakpoints);
  readonly state = inject(ShellState);
  readonly live = inject(Live);
  private readonly books = inject(Books);
  /** Umschalten geht nur am Rechner. */
  readonly onPhone = inject(ON_PHONE);
  readonly working = computed(() => this.books.stage() === 'work');
  readonly subscription = computed(() => this.books.overview.value()?.subscription);
  readonly tariff = computed(() => this.books.overview.value()?.tariff);
  /** Installieren geht nur am Rechner. */
  readonly newVersion = computed(() =>
    this.onPhone ? undefined : this.books.overview.value()?.newVersion,
  );
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  readonly navOpen = signal(false);
  readonly navCollapsed = signal(readStored('navCollapsed') === '1');
  /** Die Navigation steht als schmale Icon-Leiste (nur am Desktop). */
  readonly rail = computed(() => this.bp.desktop() && this.navCollapsed());
  readonly company = computed(() => this.books.overview.value()?.companyName ?? '');

  /** Fragen im Gespräch, die auf ein Ja oder Nein warten. */
  readonly waiting = computed(() => this.books.chat.waiting().length);

  readonly sections = computed<NavSection[]>(() => [
    {
      items: [
        { label: 'Gespräch', icon: 'chat', link: '/', badge: this.waiting() },
        { label: 'Übersicht', icon: 'home', link: '/uebersicht' },
        {
          label: 'Rückfragen',
          icon: 'question',
          link: '/rueckfragen',
          badge: this.books.overview.value()?.open.questions,
        },
      ],
    },
    {
      title: 'Buchhaltung',
      items: [
        { label: 'Belege', icon: 'receipt', link: '/belege' },
        { label: 'Umsätze', icon: 'card', link: '/umsaetze' },
        { label: 'Berichte', icon: 'chart', link: '/berichte' },
      ],
    },
    {
      title: 'belegritter.ai',
      items: [
        { label: 'Regeln', icon: 'checklist', link: '/regeln' },
        { label: 'Logbuch', icon: 'history', link: '/logbuch' },
      ],
    },
  ]);

  constructor() {
    const viewer = inject(Viewer);
    effect(() => {
      const what = this.live.show();
      if (what) untracked(() => viewer.open(what));
    });
    // Der Inhalt scrollt für sich; eine neue Seite beginnt oben.
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((e) => {
        if (e instanceof NavigationEnd) this.scroller()?.nativeElement.scrollTo({ top: 0 });
      });
  }

  toggleNavCollapsed(): void {
    this.navCollapsed.update((v) => !v);
    writeStored('navCollapsed', this.navCollapsed() ? '1' : '0');
  }
}
