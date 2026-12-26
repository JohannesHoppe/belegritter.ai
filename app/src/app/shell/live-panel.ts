import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import type { Step } from '@protocol';
import { Live, workTitle } from '../data/live';
import { Waiting } from '../features/shared/waiting';
import { clock } from '../shared/format';
import { UiEmptyState } from '../ui/empty-state/ui-empty-state';
import { LiveFrameDialog } from './live-frame-dialog';
import { ShellState } from './shell-state';
import { Works } from './works';

export const CHANNELS: Record<Step['channel'], { name: string; icon: string }> = {
  browser: { name: 'Lexware-Fenster', icon: 'browser' },
  api: { name: 'Lexware-Schnittstelle', icon: 'swap' },
  local: { name: 'Dieser Rechner', icon: 'computer' },
  cloud: { name: 'KI im Netz', icon: 'swap' },
};

/** Die Live-Spalte: was gerade läuft, der Stopp-Knopf, das Lexware-Fenster und die Schritte. */
@Component({
  selector: 'app-live-panel',
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, UiEmptyState, Waiting, Works],
  templateUrl: './live-panel.html',
  styleUrl: './live-panel.scss',
})
export class LivePanel {
  readonly live = inject(Live);
  readonly shell = inject(ShellState);
  private readonly dialog = inject(MatDialog);

  readonly channels = CHANNELS;
  readonly clock = clock;
  readonly workTitle = workTitle;

  /** Der neueste Schritt steht oben, damit er ohne Scrollen zu sehen ist. */
  readonly steps = computed(() => [...this.live.activity().steps].reverse());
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
