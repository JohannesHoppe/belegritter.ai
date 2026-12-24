import { Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { Stage } from '@protocol';
import { Books } from '../data/books';
import { Connection } from '../data/connection';
import { Live } from '../data/live';

const STAGES: Record<Stage, { name: string; text: string; icon: string }> = {
  practice: {
    name: 'Übungsbetrieb',
    text: 'Alles hier ist erfunden. Probier aus, was du magst.',
    icon: 'info',
  },
  test: {
    name: 'Testkonto',
    text: 'Belegritter arbeitet in deinem Testkonto, nicht in deiner echten Buchhaltung.',
    icon: 'info',
  },
  read: {
    name: 'Deine Daten, nur lesen',
    text: 'Belegritter schaut nur zu und ändert nichts in Lexware.',
    icon: 'lock',
  },
  work: {
    name: 'Deine echte Buchhaltung',
    text: 'Belegritter bucht und verknüpft in deinem Lexware-Konto.',
    icon: 'warning',
  },
};

/** Das Band über der ganzen Anwendung: in wessen Daten Belegritter gerade arbeitet. */
@Component({
  selector: 'app-stage-bar',
  imports: [MatButton, MatIconModule],
  template: `
    @if (info(); as i) {
      <mat-icon class="icon-18" [svgIcon]="i.icon" aria-hidden="true" />
      <strong>{{ i.name }}</strong>
      <span class="stage-text">{{ i.text }}</span>
      @if (stage() === 'practice') {
        <button
          type="button"
          matButton
          data-testid="practice-leave"
          [title]="live.busy() ? 'Warte, bis die Aufgabe fertig ist, oder halte sie an.' : ''"
          [disabled]="live.busy() || connection.pending()"
          (click)="connection.leavePractice()"
        >
          Übung beenden
        </button>
      }
    }
  `,
  styleUrl: './stage-bar.scss',
  host: { role: 'status', 'data-testid': 'stage', '[attr.data-stage]': 'stage()' },
})
export class StageBar {
  readonly live = inject(Live);
  readonly connection = inject(Connection);
  readonly stage = inject(Books).stage;
  readonly info = computed(() => {
    const stage = this.stage();
    return stage ? STAGES[stage] : null;
  });
}
