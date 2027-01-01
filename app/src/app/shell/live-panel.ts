import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Live, workTitle } from '../data/live';
import { Waiting } from '../features/shared/waiting';
import { UiEmptyState } from '../ui/empty-state/ui-empty-state';
import { LiveFrameDialog } from './live-frame-dialog';
import { LiveSteps, Steps } from './live-steps';
import { ShellState } from './shell-state';
import { Works } from './works';

/** Die Live-Spalte: was gerade läuft, der Stopp-Knopf, das Lexware-Fenster und die Schritte. */
@Component({
  selector: 'app-live-panel',
  imports: [LiveSteps, MatButtonModule, MatIconModule, UiEmptyState, Waiting, Works],
  templateUrl: './live-panel.html',
  styleUrl: './live-panel.scss',
})
export class LivePanel {
  readonly live = inject(Live);
  readonly shell = inject(ShellState);
  private readonly dialog = inject(MatDialog);

  readonly steps = inject(Steps).rows;
  /**
   * Das Bild steht, solange das Fenster offen ist, und danach als letzter Stand. Arbeitet eine
   * Aufgabe ohne Fenster, zeigt sie kein altes Bild.
   */
  readonly frame = computed(() =>
    this.live.activity().browserOpen || !this.live.title() ? this.live.frame() : null,
  );
  readonly waitingForFrame = computed(
    () => this.live.activity().browserOpen && !this.live.frame() && !!this.live.title(),
  );
  /** Wofür das Lexware-Fenster zuletzt gebraucht wurde. */
  readonly frameTask = computed(() => {
    const work = this.steps().find((s) => s.channel === 'browser')?.work;
    return work ? workTitle(work) : '';
  });
  readonly quiet = computed(
    () => !this.live.active() && !this.live.title() && !this.frame() && this.steps().length === 0,
  );

  enlarge(): void {
    this.dialog.open(LiveFrameDialog, { maxWidth: '96vw', maxHeight: '96dvh' });
  }
}
