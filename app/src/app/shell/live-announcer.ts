import { Component, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { asyncScheduler, distinctUntilChanged, map, throttleTime } from 'rxjs';
import { Live } from '../data/live';

/** Höchstens so oft hört ein Screenreader einen neuen Schritt. */
const ANNOUNCE_EVERY = 4000;

/**
 * Sagt Screenreadern höflich an, was geschieht: je Zeitspanne nur den neuesten Schritt, statt das
 * ganze Protokoll mitzulesen. Steht in der Hülle, damit es auch bei geschlossener Spalte wirkt.
 */
@Component({
  selector: 'app-live-announcer',
  template: `{{ text() }}`,
  host: { class: 'ui-sr-only', 'aria-live': 'polite', 'data-testid': 'announcer' },
})
export class LiveAnnouncer {
  private readonly live = inject(Live);

  readonly text = toSignal(
    toObservable(this.live.activity).pipe(
      map(({ running, steps }) => {
        const step = steps.at(-1);
        if (!step) return '';
        const failed = step.state === 'failed' ? 'Fehlgeschlagen: ' : '';
        return `${running ? '' : 'Fertig. '}${failed}${step.text}`;
      }),
      distinctUntilChanged(),
      throttleTime(ANNOUNCE_EVERY, asyncScheduler, { leading: true, trailing: true }),
    ),
    { initialValue: '' },
  );
}
