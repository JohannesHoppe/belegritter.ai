import { Component, booleanAttribute, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Live } from '../data/live';

/** Der große Stopp-Knopf für alles. Ist angehalten, wird aus ihm Weiter. */
@Component({
  selector: 'app-stop-button',
  imports: [MatButtonModule, MatIconModule],
  template: `
    @if (live.paused()) {
      <button type="button" matButton="filled" data-testid="resume" (click)="live.resume()">
        <mat-icon svgIcon="play" aria-hidden="true" />
        Weiter
      </button>
    } @else {
      <button
        type="button"
        matButton="filled"
        [class.ui-danger]="!calm()"
        data-testid="stop"
        [disabled]="live.stopping()"
        (click)="live.stop()"
      >
        <mat-icon svgIcon="stop" aria-hidden="true" />
        {{ live.stopping() ? 'Hält an …' : calm() ? 'Anhalten' : 'Stopp' }}
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    :host(.large) button {
      width: 100%;
      height: 56px;
      font: var(--mat-sys-title-medium);
    }
  `,
})
export class StopButton {
  readonly live = inject(Live);
  /** Neben Lexware, wo er immer zu sehen ist, braucht er kein Rot. */
  readonly calm = input(false, { transform: booleanAttribute });
}
