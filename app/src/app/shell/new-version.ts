import { Component, computed, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { Overview } from '@protocol';

/** Führt zur Seite mit der neuen Version. Ein Sicherheitsupdate steht als Band über jeder Seite, alles andere als Knopf unter der Navigation. */
@Component({
  selector: 'app-new-version',
  imports: [MatButtonModule, MatIconModule],
  template: `
    @if (bar()) {
      <mat-icon class="icon-18" svgIcon="warning" aria-hidden="true" />
      <span>Es gibt ein Sicherheitsupdate. Lade und installiere es bitte bald.</span>
    }
    @if (small()) {
      <a
        matIconButton
        [href]="page"
        target="_blank"
        rel="noopener noreferrer"
        [attr.aria-label]="title()"
        [title]="title()"
        data-testid="new-version-link"
        ><mat-icon svgIcon="download" aria-hidden="true"
      /></a>
    } @else {
      <a
        [matButton]="bar() ? 'filled' : 'tonal'"
        [href]="page"
        target="_blank"
        rel="noopener noreferrer"
        [title]="title()"
        data-testid="new-version-link"
        >{{ label }}<mat-icon iconPositionEnd svgIcon="open_in_new" aria-hidden="true"
      /></a>
    }
  `,
  styleUrl: './new-version.scss',
  host: {
    'data-testid': 'new-version',
    '[class.notice-bar]': 'bar()',
    '[class.notice-bar-error]': 'bar()',
    '[attr.role]': "bar() ? 'alert' : null",
  },
})
export class NewVersion {
  readonly info = input.required<NonNullable<Overview['newVersion']>>();
  readonly bar = input(false);
  /** Nur das Symbol, in der eingeklappten Navigation. */
  readonly small = input(false);
  readonly page = 'https://belegritter.ai/download.html';
  readonly label = 'Neue Version laden';
  readonly title = computed(() => `${this.label}: ${this.info().version}`);
}
