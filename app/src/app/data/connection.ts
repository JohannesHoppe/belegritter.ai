import { DOCUMENT, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
import type { Setup } from '@protocol';
import { UiToast } from '../ui/toast/ui-toast';
import { Api, errorMessage } from './api';
import { Live } from './live';

/** So oft fragt die Einrichtung nach, wie weit der Nutzer im Lexware-Fenster ist. */
export const LOOK_AGAIN_MS = new InjectionToken<number>('LOOK_AGAIN_MS', {
  providedIn: 'root',
  factory: () => 1000,
});

/** Lädt die Oberfläche neu; Tests setzen hier eine Attrappe ein. */
export const RESTART = new InjectionToken<() => void>('RESTART', {
  providedIn: 'root',
  factory: () => {
    const { location } = inject(DOCUMENT);
    return () => location.assign('/');
  },
});

/** Ob Belegritter mit Lexware verbunden ist. Erst danach gibt es etwas zu laden. */
@Injectable({ providedIn: 'root' })
export class Connection {
  private readonly api = inject(Api);
  private readonly live = inject(Live);
  private readonly toast = inject(UiToast);
  private readonly restart = inject(RESTART);
  private readonly lookAgainMs = inject(LOOK_AGAIN_MS);

  /** `null`, solange der Stand noch nicht bekannt ist. */
  readonly setup = signal<Setup | null>(null);
  readonly pending = signal(false);
  private readonly problem = signal('');
  /** Die letzte Anfrage kam gar nicht an. Eine Absage des Rechners zählt nicht dazu. */
  readonly lost = signal(false);
  private again: ReturnType<typeof setTimeout> | undefined;
  /** Zählt, was der Nutzer angestoßen hat. Eine Antwort auf eine ältere Nachfrage gilt dann nicht mehr. */
  private turn = 0;
  readonly error = computed(() => this.problem() || (this.setup()?.message ?? ''));
  readonly ready = computed(() => this.setup()?.state === 'ready');

  load(): Promise<void> {
    return this.run(this.api.setup());
  }

  /** Verbindet mit einem neuen Schlüssel; ohne einen beginnt ein neuer Versuch mit dem gespeicherten. */
  open(key?: string): Promise<void> {
    return this.run(this.api.connect(key));
  }

  /** Öffnet Lexware zum Anmelden. Ab dann sagt `setup().waiting`, worauf es ankommt, bis alles verbunden ist. */
  signIn(): Promise<void> {
    return this.run(this.api.signIn(true));
  }

  /** Das Ja zu den Bedingungen, die gerade zu lesen sind. */
  agree(url: string): Promise<void> {
    return this.run(this.api.agree(url));
  }

  cancelSignIn(): Promise<void> {
    return this.run(this.api.signIn(false));
  }

  /** Der Übungsbetrieb: erfundene Daten, ohne Schlüssel und ohne Lexware. */
  practise(): Promise<void> {
    return this.run(this.api.practise(true));
  }

  /** Danach fängt die Oberfläche neu an, damit nichts Erfundenes neben echten Daten steht. */
  async leavePractice(): Promise<void> {
    if (this.pending()) return;
    this.pending.set(true);
    try {
      await firstValueFrom(this.api.practise(false));
      this.restart();
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }

  private async run(call: Observable<Setup>): Promise<void> {
    if (this.pending()) return;
    this.turn++;
    this.pending.set(true);
    this.problem.set('');
    this.lost.set(false);
    try {
      this.take(await firstValueFrom(call));
    } catch (error) {
      this.lost.set(error instanceof HttpErrorResponse && error.status === 0);
      this.problem.set(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }

  private take(setup: Setup): void {
    if (setup.state === 'ready' && !this.ready()) {
      this.live.connect();
      if (setup.message) this.toast.warning(setup.message);
    }
    this.setup.set(setup);
    clearTimeout(this.again);
    if (setup.waiting) this.again = setTimeout(() => void this.lookAgain(), this.lookAgainMs);
  }

  private async lookAgain(): Promise<void> {
    // Hat der Nutzer inzwischen etwas anderes angestoßen, kommt der neue Stand von dort.
    if (this.pending() || !this.setup()?.waiting) return;
    const { turn } = this;
    try {
      const setup = await firstValueFrom(this.api.setup());
      if (turn === this.turn) this.take(setup);
    } catch (error) {
      if (turn !== this.turn) return;
      this.problem.set(errorMessage(error));
      this.setup.set({ state: 'missing' });
    }
  }
}
