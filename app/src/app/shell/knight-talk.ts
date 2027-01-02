import { DOCUMENT, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { Books } from '../data/books';
import { Live } from '../data/live';
import { ON_PHONE } from '../phone/on-phone';
import { readStored, writeStored } from '../shared/device-storage';
import { UiToast } from '../ui/toast/ui-toast';
import { ShellState } from './shell-state';

/** Bereiche mit einem Film unter `public/clips/`. Sie heißen wie ihre Adresse, die Startseite heißt `gespraech`. */
const CLIPS = new Set(['gespraech']);

/** Wann der Belegritter einen Bereich erklärt: beim ersten Öffnen von selbst, danach nur auf Wunsch. Er meldet sich nie, während etwas läuft oder ein Fehler zu lesen ist. */
@Injectable({ providedIn: 'root' })
export class KnightTalk {
  private readonly router = inject(Router);
  private readonly live = inject(Live);
  private readonly books = inject(Books);
  private readonly toast = inject(UiToast);
  private readonly shell = inject(ShellState);
  private readonly document = inject(DOCUMENT);
  private readonly onPhone = inject(ON_PHONE);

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
    return area && !this.onPhone && CLIPS.has(area) ? area : null;
  });
  private readonly calm = computed(
    () =>
      !!this.books.stage() &&
      this.live.connection() === 'open' &&
      !this.live.active() &&
      !this.live.busy() &&
      !this.toast.failing() &&
      !this.shell.alone(),
  );

  private readonly shown = signal<string | null>(null);
  readonly clip = this.shown.asReadonly();
  /** Von selbst beginnt er stumm. Hat der Nutzer den Ton einmal eingeschaltet, bleibt er an. */
  readonly sound = signal(readStored('knightSound') === '1');
  /** Ob er sich von selbst meldet. */
  readonly byItself = signal(readStored('knightQuiet') !== '1');

  constructor() {
    effect(() => {
      const area = this.area();
      const calm = this.calm();
      untracked(() => {
        if (!calm || this.shown() !== area) this.shown.set(null);
        if (area && calm && this.mayBegin(area)) this.begin(area);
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

  private begin(area: string): void {
    writeStored(`knightSeen.${area}`, '1');
    this.shown.set(area);
  }

  private mayBegin(area: string): boolean {
    return (
      this.byItself() &&
      readStored(`knightSeen.${area}`) === null &&
      !this.document.querySelector('[role="alert"]') &&
      !this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );
  }
}
