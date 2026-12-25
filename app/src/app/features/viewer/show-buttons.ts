import { Component, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { Viewable } from '@protocol';
import { Viewer } from './viewer';

/** Je Beleg oder Umsatz ein Knopf, der ihn im Großen zeigt. */
@Component({
  selector: 'app-show-buttons',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <div class="list">
      @for (item of items(); track item.id) {
        <button
          type="button"
          matButton="outlined"
          data-testid="show"
          [attr.aria-label]="'Ansehen: ' + item.label"
          (click)="viewer.open(item)"
        >
          <mat-icon svgIcon="visibility" aria-hidden="true" />
          {{ item.label }}
        </button>
      }
    </div>
  `,
  styles: `
    .list {
      display: grid;
      gap: 8px;
      justify-items: start;
      margin: 8px 0;
    }

    button {
      max-width: 100%;
      height: auto;
      min-height: 40px;
      padding-block: 8px;
      text-align: start;
    }
  `,
})
export class ShowButtons {
  readonly viewer = inject(Viewer);
  readonly items = input.required<readonly Viewable[]>();
}
