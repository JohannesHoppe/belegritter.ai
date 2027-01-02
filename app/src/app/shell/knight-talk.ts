import {
  DOCUMENT,
  Injectable,
  InjectionToken,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { NavigationEnd, Router } from '@angular/router';
import { EMPTY, filter, fromEvent, map, merge } from 'rxjs';
import { Books } from '../data/books';
import { Live } from '../data/live';
import { ON_PHONE } from '../phone/on-phone';
import { readStored, writeStored } from '../shared/device-storage';
import { UiToast } from '../ui/toast/ui-toast';
import { ShellState } from './shell-state';

/** Filme unter `public/clips/`. Die zu einem Bereich heißen wie seine Adresse, der zur Startseite heißt `gespraech`. Ein Film zu einem Glücksmoment heißt `erster-beleg` oder `alles-erledigt`; fehlt er, geschieht dann nichts. */
export const CLIPS = new InjectionToken<ReadonlySet<string>>('Filme des Belegritters', {
  providedIn: 'root',
  factory: () =>
    new Set([
      'gespraech',
      'uebersicht',
      'rueckfragen',
      'belege',
      'regeln',
      'umsaetze',
      'berichte',
      'logbuch',
      'erster-beleg',
      'alles-erledigt',
    ]),
});
type Moment = 'erster-beleg' | 'alles-erledigt';

/** Wann der Belegritter einen Bereich erklärt: beim ersten Öffnen von selbst, danach nur auf Wunsch. Dazu freut er sich je einmal über den ersten gebuchten Beleg und darüber, dass nichts mehr offen ist. Er meldet sich nie, während etwas läuft oder ein Fehler zu lesen ist. */
@Injectable({ providedIn: 'root' })
export class KnightTalk {
  private readonly router = inject(Router);
  private readonly live = inject(Live);
  private readonly books = inject(Books);
  private readonly toast = inject(UiToast);
  private readonly shell = inject(ShellState);
  private readonly document = inject(DOCUMENT);
  private readonly onPhone = inject(ON_PHONE);
  private readonly clips = inject(CLIPS);
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e): string | null => e.urlAfterRedirects),
    ),
    { initialValue: this.router.navigated ? this.router.url : null },
  );
  /** Der offene Bereich, wenn es zu ihm einen Film gibt. */
  readonly area = computed(() => {
    const name = this.url()?.split(/[?#]/)[0]?.slice(1);
    const area = name === '' ? 'gespraech' : name;
    return area && !this.onPhone && this.clips.has(area) ? area : null;
  });
  private readonly asked = computed(() => !!this.books.overview.value()?.open.questions);
  private readonly calm = computed(
    () =>
      !!this.books.stage() &&
      this.live.connection() === 'open' &&
      !this.live.active() &&
      !this.live.busy() &&
      !this.toast.failing() &&
      !this.books.failing() &&
      !this.shell.alone(),
  );

  /** Ein Dialog läge über dem Film, und die Erklärung wäre ungesehen vorbei. */
  private readonly covered = toSignal(
    merge(
      this.dialog.afterOpened.pipe(map(() => true)),
      this.dialog.afterAllClosed.pipe(map(() => false)),
    ),
    { initialValue: false },
  );

  /** Ob der Nutzer das Fenster vor sich hat. Läuft Belegritter nur im Hintergrund, spielte ein Film sonst ungesehen ab. */
  private readonly inFront = toSignal(
    merge(
      ...['focus', 'pointerdown'].map((name) =>
        this.document.defaultView ? fromEvent(this.document.defaultView, name) : EMPTY,
      ),
    ).pipe(map(() => true)),
    { initialValue: this.document.hasFocus() },
  );

  private readonly shown = signal<string | null>(null);
  readonly clip = this.shown.asReadonly();
  /** Von selbst beginnt er stumm. Hat der Nutzer den Ton einmal eingeschaltet, bleibt er an. */
  readonly sound = signal(readStored('knightSound') === '1');
  /** Ob er sich von selbst meldet. */
  readonly byItself = signal(readStored('knightQuiet') !== '1');

  /** Ein Glücksmoment, der auf Ruhe wartet: Beim Buchen läuft meist noch etwas. */
  private readonly moment = signal<Moment | null>(null);
  private before: { stage: string; booked: number; open: number } | undefined;

  constructor() {
    effect(() => {
      const now = this.books.overview.value();
      if (!now) return;
      const before = this.before;
      const open = this.books.openCount();
      this.before = { stage: now.stage, booked: now.done.receipts, open };
      // Beim Wechsel zwischen Übungsbetrieb und eigener Buchhaltung ist nichts geschehen.
      if (before?.stage !== now.stage) {
        this.moment.set(null);
        return;
      }
      if (open > 0 && untracked(this.moment) === 'alles-erledigt') this.moment.set(null);
      if (before.booked === 0 && now.done.receipts > 0) this.moment.set('erster-beleg');
      // Bevor er die Umsätze gelesen hat, sagt eine 0 nichts.
      else if (before.open > 0 && open === 0 && now.transactionsRead)
        this.moment.set('alles-erledigt');
    });
    effect(() => {
      const area = this.area();
      const calm = this.calm();
      const moment = this.moment();
      // Er erklärt dort den Beleg, der gerade fraglich ist.
      const nothingToExplain = area === 'rueckfragen' && !this.asked();
      const free =
        this.inFront() && !this.covered() && (this.shell.liveBeside() || !this.shell.liveOpen());
      untracked(() => {
        const shown = this.shown();
        if (!calm || (shown !== area && !this.isMoment(shown))) this.shown.set(null);
        if (!calm || !free) return;
        if (moment) {
          // Steht gerade eine Warnung da, wartet der Glücksmoment. Sonst fiele er für immer aus.
          if (this.warned()) return;
          this.moment.set(null);
          if (!this.onPhone && this.clips.has(moment) && this.mayBegin(moment))
            this.beginByItself(moment);
        } else if (area && !nothingToExplain && !this.shown() && this.mayBegin(area))
          this.beginByItself(area);
      });
    });
  }

  /** Der Nutzer will den Film sehen, also auch hören. */
  play(): void {
    this.setSound(true);
    const area = this.area();
    if (area) this.begin(area);
  }

  close(): void {
    this.shown.set(null);
  }

  /** Danach erklärt er nur noch auf Wunsch. */
  quiet(): void {
    this.byItself.set(false);
    writeStored('knightQuiet', '1');
    this.close();
  }

  setSound(on: boolean): void {
    this.sound.set(on);
    writeStored('knightSound', on ? '1' : null);
  }

  private isMoment(clip: string | null): boolean {
    return clip === 'erster-beleg' || clip === 'alles-erledigt';
  }

  private begin(clip: string): void {
    writeStored(`knightSeen.${clip}`, '1');
    this.shown.set(clip);
  }

  /** Kommt mit demselben Abruf auch eine Warnung, steht sie erst nach dem Zeichnen da. Dann hat ihn noch niemand gesehen. */
  private beginByItself(clip: string): void {
    this.begin(clip);
    afterNextRender(
      () => {
        if (this.shown() !== clip || !this.warned()) return;
        writeStored(`knightSeen.${clip}`, null);
        this.shown.set(null);
      },
      { injector: this.injector },
    );
  }

  private warned(): boolean {
    return this.document.querySelector('[role="alert"]') !== null;
  }

  private mayBegin(clip: string): boolean {
    return (
      this.byItself() &&
      readStored(`knightSeen.${clip}`) === null &&
      !this.warned() &&
      !this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );
  }
}
