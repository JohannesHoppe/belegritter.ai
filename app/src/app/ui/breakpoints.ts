import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BreakpointObserver } from '@angular/cdk/layout';
import { map } from 'rxjs';

/**
 * Die zwei Schwellen des Kits, für alle Bausteine identisch:
 * - `phone`   (< 768 px): Tabellen werden zu Listen, Sheets füllen den Bildschirm.
 * - `desktop` (≥ 1024 px): Navigation steht fest links, Liste und Unterseite stehen nebeneinander.
 */
@Injectable({ providedIn: 'root' })
export class UiBreakpoints {
  private readonly observer = inject(BreakpointObserver);

  readonly phone = toSignal(
    this.observer.observe('(max-width: 767.98px)').pipe(map((r) => r.matches)),
    { initialValue: this.observer.isMatched('(max-width: 767.98px)') },
  );

  readonly desktop = toSignal(
    this.observer.observe('(min-width: 1024px)').pipe(map((r) => r.matches)),
    { initialValue: this.observer.isMatched('(min-width: 1024px)') },
  );
}
