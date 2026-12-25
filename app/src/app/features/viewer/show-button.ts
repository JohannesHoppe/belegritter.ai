import { Component, inject, input } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import type { Viewable } from '@protocol';
import { DocumentThumb } from './document-thumb';
import { Viewer } from './viewer';

/** Öffnet einen Beleg oder Umsatz im Großen. Ein Beleg zeigt sich als kleines Bild, ein Umsatz hat keines und bekommt das Auge. */
@Component({
  selector: 'app-show-button',
  imports: [DocumentThumb, MatIconButton, MatIcon],
  template: `
    @if (what().kind === 'document') {
      <button
        type="button"
        class="picture"
        data-testid="show"
        title="Größer ansehen"
        [attr.aria-label]="'Ansehen: ' + what().label"
        (click)="viewer.open(what())"
      >
        <app-document-thumb [id]="what().id" [large]="large()" />
      </button>
    } @else {
      <button
        type="button"
        matIconButton
        data-testid="show"
        title="Ansehen"
        [attr.aria-label]="'Ansehen: ' + what().label"
        (click)="viewer.open(what())"
      >
        <mat-icon svgIcon="visibility" aria-hidden="true" />
      </button>
    }
  `,
  styles: `
    .picture {
      display: block;
      padding: 0;
      background: none;
      border: 0;
      border-radius: var(--mat-sys-corner-extra-small);
      cursor: zoom-in;
    }

    .picture:hover {
      box-shadow: var(--mat-sys-level2);
    }
  `,
})
export class ShowButton {
  readonly viewer = inject(Viewer);
  readonly what = input.required<Viewable>();
  readonly large = input(false);
}
