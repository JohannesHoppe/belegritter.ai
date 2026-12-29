import { Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import type { Stage } from '@protocol';
import { Api, errorMessage } from '../data/api';
import { Books } from '../data/books';
import { Connection } from '../data/connection';
import { Live } from '../data/live';
import { ON_PHONE } from '../phone/on-phone';
import { UiConfirm } from '../ui/confirm/ui-confirm';
import { UiToast } from '../ui/toast/ui-toast';

const STAGES: Record<Stage, { name: string; text: string; icon: string }> = {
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
  work: {
    name: 'Arbeiten',
    text: 'Der Belegritter bucht und verknüpft in deinem Lexware-Konto.',
    icon: 'warning',
  },
};

/** Das Band über der ganzen Anwendung: ob Belegritter nur ansieht oder arbeitet, und der Schalter dafür. */
@Component({
  selector: 'app-stage-bar',
  imports: [MatButton, MatIconModule],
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
        <button
          type="button"
          matButton="outlined"
          data-testid="mode-switch"
          [title]="live.blockedFor(false)"
          [disabled]="!!live.blockedFor(false) || pending()"
          (click)="switch()"
        >
          {{ stage() === 'read' ? 'Arbeiten lassen' : 'Nur ansehen' }}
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
  private readonly books = inject(Books);
  private readonly api = inject(Api);
  private readonly ask = inject(UiConfirm);
  private readonly toast = inject(UiToast);
  readonly onPhone = inject(ON_PHONE);
  readonly stage = this.books.stage;
  readonly pending = signal(false);
  readonly info = computed(() => {
    const stage = this.stage();
    return stage ? STAGES[stage] : null;
  });

  /** Nur die Freigabe fragt nach. Zurück zu *Nur ansehen* kann nichts schaden. */
  async switch(): Promise<void> {
    const mode = this.stage() === 'read' ? 'work' : 'read';
    if (
      mode === 'work' &&
      !(await this.ask.confirm({
        title: `In „${this.books.overview.value()?.companyName}“ arbeiten?`,
        message:
          'Der Belegritter lädt dann Belege hoch, bucht und verknüpft in diesem Lexware-Konto. Selbstständig erledigt er nur, was du ihm erlaubt hast, sonst fragt er dich. Festgeschriebene Buchungen lassen sich nicht zurücknehmen.',
        confirmText: 'Arbeiten lassen',
        type: 'warning',
      }))
    )
      return;
    this.pending.set(true);
    try {
      await firstValueFrom(this.api.setMode(mode));
      this.books.overview.patch({ stage: mode });
      this.books.reload(['overview', 'reports']);
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }
}
