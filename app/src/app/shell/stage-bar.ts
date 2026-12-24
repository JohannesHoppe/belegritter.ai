import { Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { Stage } from '@protocol';
import { Books } from '../data/books';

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
  imports: [MatIconModule],
  template: `
    @if (info(); as i) {
      <mat-icon class="icon-18" [svgIcon]="i.icon" aria-hidden="true" />
      <strong>{{ i.name }}</strong>
      <span class="stage-text">{{ i.text }}</span>
    }
  `,
  styleUrl: './stage-bar.scss',
  host: { role: 'status', 'data-testid': 'stage', '[attr.data-stage]': 'stage()' },
})
export class StageBar {
  readonly stage = inject(Books).stage;
  readonly info = computed(() => {
    const stage = this.stage();
    return stage ? STAGES[stage] : null;
  });
}
