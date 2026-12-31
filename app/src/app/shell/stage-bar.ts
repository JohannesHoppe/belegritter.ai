import { Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { Stage } from '@protocol';
import { Books } from '../data/books';
import { Connection } from '../data/connection';
import { Live } from '../data/live';
import { ON_PHONE } from '../phone/on-phone';
import { StageSwitch } from './stage-switch';

const STAGES: Record<Exclude<Stage, 'work'>, { name: string; text: string; icon: string }> = {
  practice: {
    name: 'Übungsbetrieb',
    text: 'Alles hier ist erfunden. Probier aus, was du magst.',
    icon: 'info',
  },
  read: {
    name: 'Nur ansehen',
    text: 'Der Belegritter schlägt vor und ändert nichts in Lexware.',
    icon: 'lock',
  },
};

/** Das Band über der ganzen Anwendung im Übungsbetrieb und bei *Nur ansehen*. Beim Arbeiten fehlt es, denn das ist der Alltag. */
@Component({
  selector: 'app-stage-bar',
  imports: [MatButton, MatIconModule, StageSwitch],
  template: `
    @if (info(); as i) {
      <mat-icon class="icon-18" [svgIcon]="i.icon" aria-hidden="true" />
      <strong data-testid="stage-name">{{ i.name }}</strong>
      <span class="stage-text">{{ i.text }}</span>
      @if (onPhone) {
        <!-- Umschalten geht nur am Rechner. -->
      } @else if (stage() === 'practice') {
        <button
          type="button"
          matButton
          data-testid="practice-leave"
          [title]="live.blockedFor(false)"
          [disabled]="!!live.blockedFor(false) || connection.pending()"
          (click)="connection.leavePractice()"
        >
          Übung beenden
        </button>
      } @else {
        <app-stage-switch />
      }
    }
  `,
  styleUrl: './stage-bar.scss',
  host: {
    role: 'status',
    'data-testid': 'stage',
    '[attr.data-stage]': 'stage()',
    '[hidden]': '!info()',
  },
})
export class StageBar {
  readonly live = inject(Live);
  readonly connection = inject(Connection);
  private readonly books = inject(Books);
  readonly onPhone = inject(ON_PHONE);
  readonly stage = this.books.stage;
  readonly info = computed(() => {
    const stage = this.stage();
    return stage && stage !== 'work' ? STAGES[stage] : null;
  });
}
