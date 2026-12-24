import { DOCUMENT, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import type { Setup } from '@protocol';
import { UiToast } from '../ui/toast/ui-toast';
import { Api, errorMessage } from './api';
import { Live } from './live';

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

  /** `null`, solange der Stand noch nicht bekannt ist. */
  readonly setup = signal<Setup | null>(null);
  readonly pending = signal(false);
  private readonly problem = signal('');
  readonly error = computed(() => this.problem() || (this.setup()?.message ?? ''));
  readonly ready = computed(() => this.setup()?.state === 'ready');

  load(): Promise<void> {
    return this.run(this.api.setup());
  }

  /** Verbindet mit einem neuen Schlüssel; ohne einen beginnt ein neuer Versuch mit dem gespeicherten. */
  open(key?: string): Promise<void> {
    return this.run(this.api.connect(key));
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
    this.pending.set(true);
    this.problem.set('');
    try {
      const setup = await firstValueFrom(call);
      if (setup.state === 'ready') {
        this.live.connect();
        if (setup.message) this.toast.warning(setup.message);
      }
      this.setup.set(setup);
    } catch (error) {
      this.problem.set(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }
}
