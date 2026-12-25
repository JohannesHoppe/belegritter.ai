import { Component, inject, input } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import type { Viewable } from '@protocol';
import { Viewer } from './viewer';

/** Das Auge am Ende einer Zeile. Ein eigener Knopf, weil in der Zeile auch andere Knöpfe stehen. */
@Component({
  selector: 'app-show-button',
  imports: [MatIconButton, MatIcon],
  template: `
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
  `,
})
export class ShowButton {
  readonly viewer = inject(Viewer);
  readonly what = input.required<Viewable>();
}
