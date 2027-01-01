import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { LexwareView } from '../data/lexware-view';
import { Live } from '../data/live';
import { Waiting } from '../features/shared/waiting';
import { LiveSteps, Steps } from './live-steps';
import { ShellState } from './shell-state';
import { StopButton } from './stop-button';

/** Lexware selbst, rechts im Fenster. Darüber steht, wer gerade dran ist, darunter, was zuletzt geschah. */
@Component({
  selector: 'app-lexware-panel',
  imports: [LiveSteps, MatButtonModule, MatIconModule, StopButton, Waiting],
  templateUrl: './lexware-panel.html',
  styleUrl: './lexware-panel.scss',
})
export class LexwarePanel {
  readonly live = inject(Live);
  readonly state = inject(ShellState);
  readonly view = inject(LexwareView);
  /** Bei der Einrichtung gibt es nur Lexware, keine Schritte und keine andere Aufteilung. */
  readonly plain = input(false, { transform: booleanAttribute });
  readonly steps = inject(Steps).rows;
  readonly showSteps = signal(false);
  private readonly place = viewChild.required<ElementRef<HTMLElement>>('place');

  /** Wer gerade dran ist. Ist alles ruhig, steht hier nichts, und Lexware gehört ohnehin dem Nutzer. */
  readonly turn = computed<'works' | 'yours' | 'paused' | null>(() => {
    if (this.live.paused()) return 'paused';
    if (!this.live.active()) return null;
    return this.live.activity().lexware === 'yours' ? 'yours' : 'works';
  });
  readonly doing = computed(
    () =>
      this.live
        .activity()
        .steps.filter((s) => s.state === 'running')
        .at(-1)?.text ||
      this.live.title() ||
      'Ich arbeite gerade.',
  );
  readonly last = computed(() => this.steps().find((s) => s.state !== 'running')?.text ?? '');

  constructor() {
    const destroyed = inject(DestroyRef);
    afterNextRender(() => {
      const { nativeElement } = this.place();
      let frame = 0;
      let still = 0;
      let before = '';
      // Fährt die Spalte herein, stimmt der Platz erst, wenn sie steht.
      const settle = () => {
        const { x, y, width, height } = nativeElement.getBoundingClientRect();
        const now = [x, y, width, height].join();
        still = now === before ? still + 1 : 0;
        before = now;
        this.view.hold(width > 0 && height > 0 ? { x, y, width, height } : null);
        frame = still < 20 ? requestAnimationFrame(settle) : 0;
      };
      const moved = () => {
        still = 0;
        if (!frame) frame = requestAnimationFrame(settle);
      };
      const sizes = new ResizeObserver(moved);
      sizes.observe(nativeElement);
      window.addEventListener('resize', moved);
      destroyed.onDestroy(() => {
        sizes.disconnect();
        window.removeEventListener('resize', moved);
        cancelAnimationFrame(frame);
        this.view.hold(null);
      });
    });
  }
}
