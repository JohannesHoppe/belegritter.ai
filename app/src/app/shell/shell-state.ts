import { Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BreakpointObserver } from '@angular/cdk/layout';
import { map } from 'rxjs';
import { readStored, writeStored } from '../shared/device-storage';

/** Ab dieser Fensterbreite passt die Live-Spalte neben Navigation und Inhalt. */
const LIVE_BESIDE = '(min-width: 1280px)';

/**
 * Ob die Live-Spalte offen ist. Neben dem Inhalt steht sie von Haus aus, und die Wahl des Nutzers
 * bleibt gespeichert. Als Schublade ist sie anfangs zu, sonst verdeckte sie beim Öffnen den Inhalt.
 */
@Injectable({ providedIn: 'root' })
export class ShellState {
  private readonly observer = inject(BreakpointObserver);
  readonly liveBeside = toSignal(this.observer.observe(LIVE_BESIDE).pipe(map((r) => r.matches)), {
    initialValue: this.observer.isMatched(LIVE_BESIDE),
  });
  private readonly pinned = signal(readStored('liveOpen') !== '0');
  private readonly drawer = signal(false);

  readonly liveOpen = computed(() => (this.liveBeside() ? this.pinned() : this.drawer()));

  setLive(open: boolean): void {
    if (!this.liveBeside()) {
      this.drawer.set(open);
      return;
    }
    this.pinned.set(open);
    writeStored('liveOpen', open ? '1' : '0');
  }
}
