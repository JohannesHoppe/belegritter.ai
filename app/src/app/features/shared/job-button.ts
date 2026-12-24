import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { Job } from '@protocol';
import { JOBS } from '../../data/jobs';
import { Live } from '../../data/live';

/** Startet eine Aufgabe. Gesperrt nennt der Knopf den Grund als Tooltip und für Screenreader. */
@Component({
  selector: 'app-job-button',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <button
      type="button"
      [matButton]="primary() ? 'filled' : 'tonal'"
      [disabled]="!!blocked()"
      [attr.title]="blocked() || null"
      [attr.aria-description]="blocked() || null"
      [attr.data-testid]="'job-' + job()"
      (click)="start()"
    >
      <mat-icon [svgIcon]="info().icon" aria-hidden="true" />
      {{ info().name }}
    </button>
  `,
})
export class JobButton {
  readonly live = inject(Live);
  readonly job = input.required<Job>();
  /** Nur für den Monatsüberblick: JJJJ-MM. */
  readonly month = input<string>();
  readonly primary = input(false);
  readonly info = computed(() => JOBS[this.job()]);
  readonly blocked = computed(() => this.live.blocked(this.job()));

  start(): void {
    const month = this.month();
    void this.live.start(this.job(), month ? { month } : {});
  }
}
