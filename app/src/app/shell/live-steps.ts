import { Component, Injectable, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import type { Step } from '@protocol';
import { Live, workTitle } from '../data/live';
import { clock } from '../shared/format';

const CHANNELS: Record<Step['channel'], { name: string; icon: string }> = {
  browser: { name: 'In Lexware', icon: 'browser' },
  api: { name: 'Lexware-Schnittstelle', icon: 'swap' },
  local: { name: 'Dieser Rechner', icon: 'computer' },
  cloud: { name: 'KI im Netz', icon: 'swap' },
};

/** Ein Schritt samt der Zahl, wie oft er in derselben Aufgabe vorkam. */
type Row = Step & { count: number };

/** Fasst Erledigtes, das sich in einer Aufgabe wiederholt, in der Zeile des neuesten zusammen. */
function together(steps: readonly Step[]): Row[] {
  const rows: Row[] = [];
  let start = 0;
  for (const step of steps) {
    if (rows.at(-1)?.work?.id !== step.work?.id) start = rows.length;
    const same = rows.findIndex(
      (r, i) =>
        i >= start &&
        r.state === 'done' &&
        step.state === 'done' &&
        r.text === step.text &&
        r.channel === step.channel,
    );
    const row = rows[same];
    if (row) rows[same] = { ...row, count: row.count + 1 + (step.more ?? 0) };
    else rows.push({ ...step, count: 1 + (step.more ?? 0) });
  }
  return rows;
}

/** Die Schritte, wie sie in der Live-Spalte und unter Lexware stehen. */
@Injectable({ providedIn: 'root' })
export class Steps {
  private readonly live = inject(Live);
  /** Der neueste Schritt steht oben, damit er ohne Scrollen zu sehen ist. */
  readonly rows = computed(() => together([...this.live.activity().steps].reverse()));
}

@Component({
  selector: 'app-live-steps',
  imports: [MatIconModule, MatProgressSpinnerModule],
  templateUrl: './live-steps.html',
  styleUrl: './live-steps.scss',
})
export class LiveSteps {
  readonly steps = inject(Steps).rows;
  readonly channels = CHANNELS;
  readonly clock = clock;
  readonly workTitle = workTitle;
}
