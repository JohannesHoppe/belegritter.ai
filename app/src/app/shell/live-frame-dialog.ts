import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { Live } from '../data/live';
import { StopButton } from './stop-button';

/** Das Lexware-Fenster in groß. Das Bild läuft weiter mit, der Stopp-Knopf ist dabei. */
@Component({
  selector: 'app-live-frame-dialog',
  imports: [MatButtonModule, MatDialogModule, StopButton],
  template: `
    <h2 mat-dialog-title>Lexware-Fenster</h2>
    <mat-dialog-content>
      @if (live.frame(); as f) {
        <img
          [src]="f.src"
          [width]="f.width"
          [height]="f.height"
          alt="Das Lexware-Fenster, wie es gerade aussieht"
        />
      } @else {
        <p>Gerade gibt es kein Bild.</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button type="button" matButton mat-dialog-close>Schließen</button>
      @if (live.running()) {
        <app-stop-button />
      }
    </mat-dialog-actions>
  `,
  styles: `
    img {
      display: block;
      width: auto;
      max-width: 100%;
      height: auto;
      max-height: calc(96dvh - 160px);
    }
  `,
})
export class LiveFrameDialog {
  readonly live = inject(Live);
}
