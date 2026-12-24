import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Live } from '../data/live';

/** Der Stopp-Knopf. Nach dem Tippen sagt er, dass der laufende Schritt noch zu Ende geht. */
@Component({
  selector: 'app-stop-button',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <button
      type="button"
      matButton="filled"
      class="ui-danger"
      data-testid="stop"
      [disabled]="live.stopping()"
      (click)="live.stop()"
    >
      <mat-icon svgIcon="stop" aria-hidden="true" />
      {{ live.stopping() ? 'Hält an …' : 'Stopp' }}
    </button>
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
}
